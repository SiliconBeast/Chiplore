"""A pure-Python stand-in for cocotb's compiled `cocotb.simulator` module.

Upstream cocotb is pure Python except for this one module, which binds the GPI
(VPI/VHPI/FLI) in C++. Replace it with this file and unmodified cocotb runs
inside Pyodide, with the design simulated by any backend that answers:

    signals() reset() set(name, v) commit() update() get(name)

(see src/lib/coco/models.js and src/lib/coco/sim-backend.js). Here the
"simulator" main loop lives in Python too: `run()` plays the role that the HDL
simulator's scheduler plays in a real cocotb run, firing GPI callbacks in the
same region order as VPI: timed -> value change -> ReadWrite -> ReadOnly ->
next time step.

Prototype for the Chiplore GSoC 2027 proposal. Covers what cocotb's regression
manager, triggers, clocks and logic handles need, nothing more.
"""

import heapq

# GPI object types (values are ours; cocotb only compares them)
(UNKNOWN, MEMORY, MODULE, NETARRAY, ENUM, STRUCTURE, PACKED_STRUCTURE, REAL, INTEGER,
 STRING, GENARRAY, PACKAGE, LOGIC, LOGIC_ARRAY) = range(14)
OBJECTS, DRIVERS, LOADS = 1, 2, 3
RISING, FALLING, VALUE_CHANGE = 1, 2, 3
RANGE_UP, RANGE_DOWN, RANGE_NO_DIR = 1, -1, 0

_backend = None
_top = None
_now = 0
_seq = 0
_timers = []
_vc = {}
_rw = []
_ro = []
_ns = []
_dirty = False
_running = False
_stopped = False
_sim_event = None
_widths = {}
_in_readonly = False


class gpi_cb_hdl:
    def __init__(self, func, args):
        self.func = func
        self.args = args
        self.live = True

    def deregister(self):
        self.live = False

    def _fire(self):
        if self.live:
            self.live = False
            self.func(*self.args)


class gpi_iterator_hdl:
    def __init__(self, items):
        self._it = iter(items)

    def __iter__(self):
        return self

    def __next__(self):
        return next(self._it)


def _bits(v, w):
    return "x" * w if v is None else format(v, f"0{w}b")


class gpi_sim_hdl:
    def __init__(self, name, kind, width=0):
        self.name = name
        self.kind = kind
        self.width = width

    # identity
    def get_name_string(self):
        return self.name

    def get_type(self):
        return self.kind

    def get_type_string(self):
        return {MODULE: "GPI_MODULE", LOGIC: "GPI_LOGIC", LOGIC_ARRAY: "GPI_LOGIC_ARRAY"}[self.kind]

    def get_definition_name(self):
        return self.name

    def get_definition_file(self):
        return ""

    def get_const(self):
        return False

    def get_indexable(self):
        return self.kind == LOGIC_ARRAY

    def get_num_elems(self):
        return self.width

    def get_range(self):
        return (self.width - 1, 0, RANGE_DOWN) if self.kind == LOGIC_ARRAY else (0, 0, RANGE_NO_DIR)

    # hierarchy
    def get_handle_by_name(self, name, discovery_method=None):
        if self.kind != MODULE or name not in _widths:
            return None
        w = _widths[name]
        return gpi_sim_hdl(name, LOGIC if w == 1 else LOGIC_ARRAY, w)

    def get_handle_by_index(self, index):
        return None

    def iterate(self, mode):
        if self.kind != MODULE:
            return gpi_iterator_hdl([])
        return gpi_iterator_hdl([self.get_handle_by_name(n) for n in _widths])

    # values
    def _get(self):
        v = _backend.get(self.name)
        return int(v) if isinstance(v, (int, float)) else None

    def get_signal_val_binstr(self):
        return _bits(self._get(), self.width)

    def get_signal_val_long(self):
        v = self._get()
        if v is None:
            raise ValueError(f"{self.name} has X bits")
        return v

    def get_signal_val_real(self):
        return float(self.get_signal_val_long())

    def get_signal_val_str(self):
        return self.get_signal_val_binstr().encode()

    def _put(self, v):
        global _dirty
        if _in_readonly:
            raise RuntimeError("Write during ReadOnly phase")
        _backend.set(self.name, v)
        _dirty = True

    def set_signal_val_int(self, action, value):
        self._put(value & ((1 << self.width) - 1))

    def set_signal_val_binstr(self, action, value):
        v = value.lower()
        self._put(int(v, 2) if set(v) <= set("01") else None)

    def set_signal_val_real(self, action, value):
        self._put(int(value))

    def set_signal_val_str(self, action, value):
        self.set_signal_val_binstr(action, value.decode())

    def __eq__(self, other):
        return isinstance(other, gpi_sim_hdl) and other.name == self.name

    def __hash__(self):
        return hash(self.name)


# ---- module-level GPI API ------------------------------------------------
def get_root_handle(name):
    return _top


def get_sim_time():
    return (_now >> 32, _now & 0xFFFFFFFF)


def get_precision():
    return -12  # 1 ps


def get_simulator_product():
    return "Chiplore browser sim"


def get_simulator_version():
    return "0.1"


def is_running():
    return _running


def set_gpi_log_level(level):
    pass


def initialize_logger(log_func, get_logger):
    pass


def set_sim_event_callback(cb):
    global _sim_event
    _sim_event = cb


def package_iterate():
    return gpi_iterator_hdl([])


def stop_simulator():
    global _stopped
    _stopped = True


def register_timed_callback(time, func, *args):
    global _seq
    h = gpi_cb_hdl(func, args)
    _seq += 1
    heapq.heappush(_timers, (_now + int(time), _seq, h))
    return h


def register_value_change_callback(signal, func, edge, *args):
    h = gpi_cb_hdl(func, args)
    _vc.setdefault(signal.name, []).append((edge, h))
    return h


def register_rwsynch_callback(func, *args):
    h = gpi_cb_hdl(func, args)
    _rw.append(h)
    return h


def register_readonly_callback(func, *args):
    h = gpi_cb_hdl(func, args)
    _ro.append(h)
    return h


def register_nextstep_callback(func, *args):
    h = gpi_cb_hdl(func, args)
    _ns.append(h)
    return h


class cpp_clock:
    """cocotb.clock.Clock(impl="gpi") is not available; cocotb falls back to Python."""

    def __init__(self, signal):
        raise NotImplementedError("Use Clock(..., impl='py') in the browser")


def clock_create(hdl):
    return cpp_clock(hdl)


# ---- the simulator's own scheduler -----------------------------------------
def _fire_changes(changes):
    for name, old, new in changes:
        cbs = _vc.pop(name, [])
        keep = []
        for edge, h in cbs:
            if not h.live:
                continue
            if edge == VALUE_CHANGE or (edge == RISING and new == 1) or (edge == FALLING and new == 0):
                h._fire()
            else:
                keep.append((edge, h))
        if keep:
            _vc.setdefault(name, [])[:0] = keep


def _settle():
    global _dirty, _rw, _ro, _in_readonly
    for _ in range(10000):
        if _dirty:
            _dirty = False
            ins = _backend.commit().to_py()
            _fire_changes(ins)          # edge waiters see pre-clock values
            _fire_changes(_backend.update(ins).to_py())
        elif _rw:
            rw, _rw = _rw, []
            for h in rw:
                h._fire()
        else:
            break
    else:
        raise RuntimeError("delta cycle limit")
    ro, _ro = _ro, []
    _in_readonly = True
    for h in ro:
        h._fire()
    _in_readonly = False


def setup(backend, top_name):
    global _backend, _top, _widths, _now, _timers, _vc, _rw, _ro, _ns, _stopped, _running
    _backend = backend
    _backend.reset()
    _widths = {s["name"]: s["width"] for s in backend.signals().to_py()}
    _top = gpi_sim_hdl(top_name, MODULE)
    _now, _timers, _vc, _rw, _ro, _ns = 0, [], {}, [], [], []
    _stopped = False
    _running = True


def run(max_steps=10**9):
    """Run until cocotb stops the simulation or there's nothing left to do."""
    global _now, _ns, _running
    _settle()
    while not _stopped:
        _timers[:] = [t for t in _timers if t[2].live]
        heapq.heapify(_timers)
        if not _timers and not _ns:
            break
        nxt = _timers[0][0] if _timers else _now + 1
        if nxt > max_steps:
            break
        _now = nxt
        ns, _ns = _ns, []
        for h in ns:
            h._fire()
        while _timers and _timers[0][0] == _now:
            heapq.heappop(_timers)[2]._fire()
        _settle()
    _running = False
    if not _stopped and _sim_event:
        _sim_event("Simulation ended: nothing left to wait for")
    return _now
