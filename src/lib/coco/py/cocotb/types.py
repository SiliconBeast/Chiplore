"""cocotb.types: values with 0, 1 and X."""


class LogicArray:
    """A fixed-width value. Unknown bits (X) make the whole value unresolvable here."""

    def __init__(self, value, width=None):
        if isinstance(value, str):
            bits = value.replace("_", "")
            width = width or len(bits)
            if set(bits.lower()) <= set("01"):
                self._v = int(bits, 2)
            else:
                self._v = None
            self._w = width
        else:
            self._w = width or max(1, int(value).bit_length())
            self._v = int(value)

    @classmethod
    def _from_int(cls, v, width):
        o = cls.__new__(cls)
        o._v = v
        o._w = width
        return o

    @property
    def is_resolvable(self):
        return self._v is not None

    def __len__(self):
        return self._w

    def to_unsigned(self):
        if self._v is None:
            raise ValueError(
                f"This value is {str(self)}: some bits are X (unknown), so it has no number yet. "
                "Usually that means the design hasn't been reset."
            )
        return self._v

    def to_signed(self):
        v = self.to_unsigned()
        return v - (1 << self._w) if v >> (self._w - 1) else v

    def __int__(self):
        return self.to_unsigned()

    def __index__(self):
        return self.to_unsigned()

    def __eq__(self, other):
        if isinstance(other, LogicArray):
            return self._w == other._w and self._v == other._v
        if isinstance(other, bool):
            other = int(other)
        if isinstance(other, int):
            return self._v is not None and self._v == other
        if isinstance(other, str):
            return str(self).lower() == other.replace("_", "").lower()
        return NotImplemented

    __hash__ = None

    def __bool__(self):
        return bool(self.to_unsigned())

    def __str__(self):
        if self._v is None:
            return "X" * self._w
        return format(self._v, f"0{self._w}b")

    def __repr__(self):
        return f"LogicArray('{self}')"

    def __format__(self, spec):
        if not spec:
            return str(self)
        if self._v is None:
            return "X"
        return format(self._v, spec)

    def __lt__(self, o):
        return self.to_unsigned() < int(o)

    def __le__(self, o):
        return self.to_unsigned() <= int(o)

    def __gt__(self, o):
        return self.to_unsigned() > int(o)

    def __ge__(self, o):
        return self.to_unsigned() >= int(o)

    def __add__(self, o):
        return self.to_unsigned() + int(o)

    __radd__ = __add__

    def __sub__(self, o):
        return self.to_unsigned() - int(o)

    def __and__(self, o):
        return self.to_unsigned() & int(o)

    def __or__(self, o):
        return self.to_unsigned() | int(o)

    def __xor__(self, o):
        return self.to_unsigned() ^ int(o)

    def __getitem__(self, i):
        if self._v is None:
            return Logic("X")
        return Logic((self._v >> i) & 1)


class Logic(LogicArray):
    def __init__(self, value):
        if isinstance(value, str):
            v = value.strip().upper()
            self._v = None if v in ("X", "Z", "U", "W", "-") else int(v)
        else:
            self._v = int(bool(value))
        self._w = 1


Range = range


def _coerce(v, width, where):
    if isinstance(v, LogicArray):
        if v._v is None:
            return None
        v = v._v
    elif isinstance(v, bool):
        v = int(v)
    elif isinstance(v, str):
        bits = v.replace("_", "")
        if set(bits.lower()) <= set("01") and bits:
            v = int(bits, 2)
        else:
            return None
    elif not isinstance(v, int):
        raise TypeError(f"{where} takes a number, like {where}.value = 1, not {v!r}.")
    if v < 0:
        if v < -(1 << (width - 1)):
            raise OverflowError(f"{v} is too negative for {width}-bit {where}.")
        v &= (1 << width) - 1
    if v >= (1 << width):
        raise OverflowError(
            f"{v} doesn't fit in {where}, which is {width} bit{'s' if width > 1 else ''} wide "
            f"(0 to {(1 << width) - 1})."
        )
    return v
