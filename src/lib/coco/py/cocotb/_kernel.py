"""A small event-driven scheduler that speaks cocotb.

This is a teaching kernel, written for Chiplore. It keeps the shape of real
cocotb 2.x (async tests, triggers, handles, `.value`) so that what you learn
here works unchanged in a real simulator. It is not cocotb's code: real cocotb
talks to a simulator through the GPI (VPI/VHPI/FLI) in C++, which doesn't exist
in the browser yet. Here the design is a JavaScript model that answers five
calls: signals(), reset(), set(), commit(), update(), get().

Timing model, per time step, mirroring what a Verilog simulator does:
  1. Writes queued by the testbench are applied to the design's inputs.
  2. Tasks waiting on an edge of those inputs wake up and run. They still see
     the old register values, because the flops haven't clocked yet.
  3. The design updates: flops take their new values on a clock edge, then
     combinational logic settles.
  4. Tasks waiting on those changes wake up. Repeat until nothing changes.
  5. ReadOnly() waiters run, then time moves on.
"""

import heapq
import json
import sys
import traceback
from collections import deque

UNITS = {"fs": 1e-3, "ps": 1, "ns": 1e3, "us": 1e6, "ms": 1e9, "sec": 1e12, "s": 1e12}
MAX_DELTAS = 1000


class SimFailure(Exception):
    """A problem the kernel spotted on the learner's behalf, with a friendly message."""


def to_ps(t, unit):
    if unit == "step":
        unit = "ps"
    if unit not in UNITS:
        raise ValueError(
            f'"{unit}" isn\'t a time unit cocotb knows. Use one of: fs, ps, ns, us, ms, sec.'
        )
    ps = t * UNITS[unit]
    if abs(ps - round(ps)) > 1e-6:
        raise ValueError(f"{t} {unit} can't be represented exactly in steps of 1 ps.")
    return int(round(ps))


def fmt_time(ps):
    if ps >= 1e6:
        return f"{ps / 1e6:.2f}us"
    return f"{ps / 1e3:.2f}ns"


class _Cb:
    """A pending wake-up. Killing it lets First() cancel the losers."""

    __slots__ = ("fn", "dead")

    def __init__(self, fn):
        self.fn = fn
        self.dead = False

    def __call__(self, *a):
        if not self.dead:
            self.dead = True
            self.fn(*a)


class Task:
    def __init__(self, k, coro, name=None):
        if not hasattr(coro, "send"):
            raise TypeError(
                "start_soon() needs a coroutine, like start_soon(driver(dut)). "
                "Did you pass the function without calling it?"
            )
        self._k = k
        self._coro = coro
        self._name = name or getattr(coro, "__name__", "task")
        self._done = False
        self._result = None
        self._exc = None
        self._joiners = []
        self._pending = None

    def done(self):
        return self._done

    def result(self):
        if self._exc:
            raise self._exc
        return self._result

    def cancel(self):
        if self._done:
            return
        if self._pending:
            self._pending.dead = True
        self._coro.close()
        self._finish(None, None)

    def _finish(self, result, exc):
        self._done = True
        self._result = result
        self._exc = exc
        for cb in self._joiners:
            cb(self)
        self._joiners = []

    def __await__(self):
        if not self._done:
            yield _Join(self)
        return self.result()

    def __repr__(self):
        return f"<Task {self._name}>"


class Kernel:
    def __init__(self, sim, top):
        self.sim = sim
        self.top = top
        self.now = 0
        self.seq = 0
        self.timers = []
        self.edges = {}
        self.readonly = []
        self.readwrite = []
        self.ready = deque()
        self.writes = {}
        self.in_readonly = False
        self.logs = []
        self.trace = {}
        self.widths = {}
        self.tasks = []
        self.current = None
        self.main = None
        for s in sim.signals().to_py():
            self.widths[s["name"]] = s["width"]
            self.trace[s["name"]] = []
        self.sim.reset()
        self._sample_all()

    # ---- tracing ------------------------------------------------------
    def _get(self, name):
        v = self.sim.get(name)
        return int(v) if isinstance(v, (int, float)) else None

    def _record(self, name, v):
        tr = self.trace[name]
        if tr and tr[-1][1] == v:
            return
        if tr and tr[-1][0] == self.now:
            tr[-1] = [self.now, v]
            if len(tr) > 1 and tr[-2][1] == v:
                tr.pop()
        else:
            tr.append([self.now, v])

    def _sample_all(self):
        for n in self.widths:
            self._record(n, self._get(n))

    # ---- logging ------------------------------------------------------
    def log(self, level, name, msg):
        self.logs.append({"t": self.now, "level": level, "name": name, "msg": str(msg)})

    # ---- tasks --------------------------------------------------------
    def start_soon(self, coro, name=None):
        if isinstance(coro, Task):
            return coro
        t = Task(self, coro, name)
        self.tasks.append(t)
        self.ready.append((t, None))
        return t

    def _step(self, task, value):
        if task._done:
            return
        task._pending = None
        prev, self.current = self.current, task
        try:
            trig = task._coro.send(value)
        except StopIteration as e:
            task._finish(e.value, None)
            return
        except BaseException as e:  # the test raised: remember it on the task
            task._finish(None, e)
            if task is not self.main:
                raise  # like cocotb: a failing background task fails the test
            return
        finally:
            self.current = prev
        if not isinstance(trig, Trigger):
            task._coro.close()
            task._finish(
                None,
                TypeError(
                    f"A coroutine awaited {trig!r}, which isn't a cocotb trigger. "
                    "Await things like Timer(10, unit='ns') or RisingEdge(dut.clk)."
                ),
            )
            return
        cb = _Cb(lambda v=None, t=task: self.ready.append((t, v)))
        task._pending = cb
        trig._prime(self, cb)

    def _run_ready(self):
        while self.ready:
            t, v = self.ready.popleft()
            self._step(t, v)

    # ---- writes -------------------------------------------------------
    def write(self, name, v):
        if self.in_readonly:
            raise SimFailure(
                f"You wrote dut.{name} during ReadOnly(). ReadOnly is for looking, not touching: "
                "await a Timer or an edge first, then write."
            )
        self.writes[name] = v

    def _wake_edges(self, changes):
        for name, old, new in changes:
            self._record(name, new)
            for kind, cb in self.edges.pop(name, []):
                if cb.dead:
                    continue
                rising = new == 1 and old != 1
                falling = new == 0 and old != 0
                if kind == "any" or (kind == "rise" and rising) or (kind == "fall" and falling):
                    cb(None)
                else:
                    self.edges.setdefault(name, []).append((kind, cb))

    def _settle(self):
        deltas = 0
        while True:
            self._run_ready()
            if not self.writes and not self.readwrite:
                break
            if not self.writes:
                rw, self.readwrite = self.readwrite, []
                for cb in rw:
                    cb(None)
                continue
            deltas += 1
            if deltas > MAX_DELTAS:
                raise SimFailure(
                    "The simulation went round more than 1000 times without time moving. "
                    "Something keeps writing a signal on every change of another. "
                    "Put an await Timer(...) or an edge in that loop."
                )
            w, self.writes = self.writes, {}
            for name, v in w.items():
                self.sim.set(name, v)
            ins = self.sim.commit().to_py()
            self._wake_edges(ins)
            self._run_ready()  # edge waiters see pre-clock values here
            outs = self.sim.update(ins).to_py()
            self._wake_edges(outs)
        ro, self.readonly = self.readonly, []
        if ro:
            self.in_readonly = True
            for cb in ro:
                cb(None)
            self._run_ready()
            self.in_readonly = False
            if self.writes:
                raise SimFailure("A write happened during ReadOnly().")

    def schedule(self, at, cb):
        self.seq += 1
        heapq.heappush(self.timers, (at, self.seq, cb))

    def run(self, main, max_ps):
        self.main = main
        self._settle()
        while not main._done:
            while self.timers and self.timers[0][2].dead:
                heapq.heappop(self.timers)
            if not self.timers:
                break
            at = self.timers[0][0]
            if at > max_ps:
                raise SimFailure(
                    f"The test was still running at {fmt_time(max_ps)}, the limit here. "
                    "Is it waiting for something that never comes, like a loop with no end?"
                )
            self.now = at
            while self.timers and self.timers[0][0] == at:
                _, _, cb = heapq.heappop(self.timers)
                cb(None)
            self._settle()
        return main._done


class Trigger:
    def _prime(self, k, cb):
        raise NotImplementedError

    def __await__(self):
        return (yield self)


class Timer(Trigger):
    def __init__(self, time, unit="step", *, units=None, round_mode=None):
        if units is not None:
            from . import _warn

            _warn("Timer(units=...) was renamed to Timer(unit=...) in cocotb 2.0.")
            unit = units
        self._ps = to_ps(time, unit)
        if self._ps <= 0:
            raise ValueError("Timer needs a time greater than zero. cocotb 2.0 no longer allows Timer(0).")
        self._desc = f"Timer({time}, unit={unit!r})"

    def _prime(self, k, cb):
        k.schedule(k.now + self._ps, cb)

    def __repr__(self):
        return self._desc


def _handle_name(sig):
    from .handle import SignalHandle

    if not isinstance(sig, SignalHandle):
        raise TypeError(f"Edge triggers need a signal like dut.clk, not {sig!r}.")
    return sig._name


class _Edge(Trigger):
    kind = "any"

    def __init__(self, signal):
        self.signal = signal
        self._name = _handle_name(signal)

    def _prime(self, k, cb):
        k.edges.setdefault(self._name, []).append((self.kind, cb))

    def __repr__(self):
        return f"{type(self).__name__}(dut.{self._name})"


class RisingEdge(_Edge):
    kind = "rise"


class FallingEdge(_Edge):
    kind = "fall"


class ValueChange(_Edge):
    kind = "any"


Edge = ValueChange


class ClockCycles(Trigger):
    def __init__(self, signal, num_cycles, rising=True):
        self.signal = signal
        self._name = _handle_name(signal)
        self.n = int(num_cycles)
        self.kind = "rise" if rising else "fall"

    def _prime(self, k, cb):
        left = [self.n]

        def tick(_=None):
            left[0] -= 1
            if left[0] <= 0:
                cb(None)
            else:
                k.edges.setdefault(self._name, []).append((self.kind, _Cb(tick)))

        if self.n <= 0:
            cb(None)
        else:
            k.edges.setdefault(self._name, []).append((self.kind, _Cb(tick)))

    def __repr__(self):
        return f"ClockCycles(dut.{self._name}, {self.n})"


class ReadOnly(Trigger):
    def _prime(self, k, cb):
        k.readonly.append(cb)

    def __repr__(self):
        return "ReadOnly()"


class ReadWrite(Trigger):
    def _prime(self, k, cb):
        k.readwrite.append(cb)

    def __repr__(self):
        return "ReadWrite()"


class NextTimeStep(Trigger):
    def _prime(self, k, cb):
        k.schedule(k.now + 1, cb)


class _Join(Trigger):
    def __init__(self, task):
        self.task = task

    def _prime(self, k, cb):
        self.task._joiners.append(lambda t: cb(None))


class First(Trigger):
    """Resume on whichever trigger fires first. Returns that trigger."""

    def __init__(self, *triggers):
        self.triggers = [t if isinstance(t, Trigger) else _JoinOf(t) for t in triggers]

    def _prime(self, k, cb):
        subs = []

        def fire(trig):
            for s in subs:
                s.dead = True
            cb(trig)

        for t in self.triggers:
            s = _Cb(lambda _=None, t=t: fire(t))
            subs.append(s)
            t._prime(k, s)


class Combine(Trigger):
    """Resume when every trigger has fired."""

    def __init__(self, *triggers):
        self.triggers = [t if isinstance(t, Trigger) else _JoinOf(t) for t in triggers]

    def _prime(self, k, cb):
        left = [len(self.triggers)]

        def one(_=None):
            left[0] -= 1
            if left[0] == 0:
                cb(self)

        for t in self.triggers:
            t._prime(k, _Cb(one))


def _JoinOf(task):
    if isinstance(task, Task):
        return _Join(task)
    raise TypeError(f"{task!r} isn't a trigger or a task.")
