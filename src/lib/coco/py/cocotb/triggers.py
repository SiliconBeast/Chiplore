"""cocotb.triggers: the things a coroutine can await."""
from ._kernel import (  # noqa: F401
    Trigger, Timer, RisingEdge, FallingEdge, ValueChange, Edge, ClockCycles,
    ReadOnly, ReadWrite, NextTimeStep, First, Combine, Task,
)


async def with_timeout(trigger, timeout_time, timeout_unit="step"):
    """Await `trigger`, but give up with SimTimeoutError after the given time."""
    t = Timer(timeout_time, timeout_unit)
    got = await First(trigger, t)
    if got is t:
        raise SimTimeoutError(f"Nothing happened within {timeout_time} {timeout_unit}.")
    return got


class SimTimeoutError(TimeoutError):
    pass
