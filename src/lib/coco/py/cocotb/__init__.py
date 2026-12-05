"""A teaching build of cocotb's public API, for running tests in the browser.

Write tests exactly as you would for cocotb 2.x. The supported subset is listed
in docs/cocotb-in-the-browser.md in the Chiplore repository.
"""

__version__ = "2.0-chiplore"

_tests = []
_kernel = None
top = None


def test(_func=None, *, timeout_time=None, timeout_unit="step", expect_fail=False, expect_error=(), skip=False):
    """Mark an async function as a test: @cocotb.test() or @cocotb.test."""

    def wrap(f):
        import inspect

        if not inspect.iscoroutinefunction(f):
            raise TypeError(
                f"{f.__name__} needs to be 'async def'. cocotb tests are coroutines, "
                "so they can await clock edges and timers."
            )
        _tests.append({"fn": f, "skip": skip, "expect_fail": expect_fail, "expect_error": expect_error})
        return f

    if callable(_func):
        return wrap(_func)
    return wrap


def start_soon(coro, *, name=None):
    """Start a coroutine running alongside the current one. Returns a Task."""
    return _kernel.start_soon(coro, name)


async def start(coro, *, name=None):
    _warn("cocotb.start() is deprecated in cocotb 2.0. Use cocotb.start_soon().")
    return _kernel.start_soon(coro, name)


def create_task(coro, *, name=None):
    from ._kernel import Task

    t = Task(_kernel, coro, name)
    _kernel.tasks.append(t)
    return t


def pass_test(msg="Passed early"):
    raise _PassTest(msg)


class _PassTest(Exception):
    pass


class _Logger:
    def __init__(self, k, name):
        self._k = k
        self.name = name

    def _emit(self, level, msg, *args):
        if args:
            msg = msg % args
        (self._k or _kernel).log(level, self.name, msg)

    def debug(self, msg, *a):
        self._emit("DEBUG", msg, *a)

    def info(self, msg, *a):
        self._emit("INFO", msg, *a)

    def warning(self, msg, *a):
        self._emit("WARNING", msg, *a)

    warn = warning

    def error(self, msg, *a):
        self._emit("ERROR", msg, *a)

    def critical(self, msg, *a):
        self._emit("CRITICAL", msg, *a)


class _LogProxy:
    def __getattr__(self, name):
        return getattr(_Logger(_kernel, "cocotb"), name)


log = _LogProxy()


def _warn(msg):
    if _kernel is not None:
        _kernel.log("WARNING", "cocotb", msg)


def is_simulation():
    return True
