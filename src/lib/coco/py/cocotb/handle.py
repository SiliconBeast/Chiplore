"""cocotb.handle: dut and its signals."""
from .types import LogicArray, _coerce


class SignalHandle:
    def __init__(self, k, name, width):
        self._k = k
        self._name = name
        self._path = f"{k.top}.{name}"
        self._width = width

    def __len__(self):
        return self._width

    @property
    def value(self):
        return LogicArray._from_int(self._k._get(self._name), self._width)

    @value.setter
    def value(self, v):
        self._k.write(self._name, _coerce(v, self._width, f"dut.{self._name}"))

    def set(self, v):
        self.value = v

    def __repr__(self):
        return f"LogicArrayObject({self._path})"

    def __bool__(self):
        raise TypeError(f"Use dut.{self._name}.value to read the signal, not dut.{self._name} itself.")

    def __eq__(self, other):
        raise TypeError(
            f"You compared dut.{self._name} itself. Compare its value instead: dut.{self._name}.value == ..."
        )

    __hash__ = object.__hash__


class HierarchyObject:
    def __init__(self, k, name):
        object.__setattr__(self, "_k", k)
        object.__setattr__(self, "_name", name)
        object.__setattr__(self, "_sigs", {n: SignalHandle(k, n, w) for n, w in k.widths.items()})
        from . import _Logger
        object.__setattr__(self, "_log", _Logger(k, name))

    def __getattr__(self, name):
        sigs = object.__getattribute__(self, "_sigs")
        if name in sigs:
            return sigs[name]
        raise AttributeError(
            f"The design has no signal called '{name}'. It has: {', '.join(sigs)}."
        )

    def __setattr__(self, name, value):
        if name in self._sigs:
            raise AttributeError(f"Write dut.{name}.value = {value!r}, with .value on the end.")
        object.__setattr__(self, name, value)

    def __iter__(self):
        return iter(self._sigs.values())

    def __repr__(self):
        return f"HierarchyObject({self._name})"
