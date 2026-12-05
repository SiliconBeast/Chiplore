"""cocotb.clock: a free-running clock driven from Python."""
from ._kernel import Timer, to_ps


class Clock:
    def __init__(self, signal, period, unit="step", *, units=None):
        if units is not None:
            from . import _warn
            _warn("Clock(units=...) was renamed to Clock(unit=...) in cocotb 2.0.")
            unit = units
        self.signal = signal
        self.period = period
        self.unit = unit
        ps = to_ps(period, unit)
        if ps < 2 or ps % 2:
            raise ValueError("A clock period has to split evenly into a high half and a low half.")
        self._half = ps // 2
        self._task = None

    async def _run(self, start_high):
        from ._kernel import Timer
        v = 1 if start_high else 0
        while True:
            self.signal.value = v
            await Timer(self._half, "ps")
            v ^= 1

    def start(self, start_high=True):
        """Start toggling. Returns the running task."""
        from . import start_soon
        if self._task and not self._task.done():
            self._task.cancel()
        self._task = start_soon(self._run(start_high), name=f"Clock({self.signal._name})")
        return self._task

    def stop(self):
        if self._task:
            self._task.cancel()
            self._task = None

    def __repr__(self):
        return f"Clock(dut.{self.signal._name}, {self.period}, unit={self.unit!r})"
