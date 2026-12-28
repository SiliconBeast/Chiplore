// Four-valued vectors. A value is { a, b }, two BigInts, one bit of each per wire:
//   a b = 0 0 → 0     1 0 → 1     0 1 → z     1 1 → x
// (the same encoding the standard's C interface uses). The width isn't stored: it's a
// property of the expression, worked out before anything runs. Reals are plain JS numbers.

export const Z0 = { a: 0n, b: 0n };
export const ONE = { a: 1n, b: 0n };
export const X1 = { a: 1n, b: 1n };

const masks = [];
/** w ones. */
export function mask(w) {
  return masks[w] ??= (1n << BigInt(w)) - 1n;
}

export const allX = (w) => (w === 1 ? X1 : { a: mask(w), b: mask(w) });
export const allZ = (w) => ({ a: 0n, b: mask(w) });
export const same = (p, q) => p.a === q.a && p.b === q.b;
export const fromBool = (t) => (t ? ONE : Z0);

/** A BigInt or a JS integer, cut to w bits (two's complement for negatives). */
export const fromInt = (n, w) => ({ a: BigInt.asUintN(w, BigInt(n)), b: 0n });

/** The number a value stands for, or null if any bit is x or z. */
export function toBig(v, w, signed) {
  if (v.b) return null;
  return signed ? BigInt.asIntN(w, v.a) : v.a;
}
export function toNum(v, w, signed) {
  const n = toBig(v, w, signed);
  return n === null ? null : Number(n);
}
/** For reals: x and z bits count as 0. */
export const toReal = (v, w, signed) => { const a = v.a & ~v.b; return Number(signed ? BigInt.asIntN(w, a) : a); };
export function fromReal(r, w) {
  if (!Number.isFinite(r)) return allX(w);
  const n = r < 0 ? -Math.floor(-r + 0.5) : Math.floor(r + 0.5); // round half away from zero
  return fromInt(BigInt(n), w);
}

export const bitAt = (v, i) => ({ a: (v.a >> BigInt(i)) & 1n, b: (v.b >> BigInt(i)) & 1n });
export const cut = (v, w) => { const m = mask(w); return (v.a > m || v.b > m) ? { a: v.a & m, b: v.b & m } : v; };

/** Widen from w to W bits: copy the top bit if signed, else zeros. Narrowing drops the top bits. */
export function resize(v, w, W, signed) {
  if (W === w) return v;
  if (W < w) return cut(v, W);
  if (!signed) return v;
  const top = 1n << BigInt(w - 1), fill = mask(W) ^ mask(w);
  const a = v.a & top ? v.a | fill : v.a, b = v.b & top ? v.b | fill : v.b;
  return { a, b };
}

/** 1, 0 or null (can't tell): how if, while and ?: see a value. */
export function truth(v) {
  if (typeof v === 'number') return v !== 0 ? 1 : 0;
  if (v.a & ~v.b) return 1;
  return v.b ? null : 0;
}
export const tri = (t) => (t === null ? X1 : t ? ONE : Z0);

// ---- bit by bit. z on an input counts as x.
export function not(v, w) { const m = mask(w); return { a: (~v.a & m) | v.b, b: v.b }; }
export function and(p, q, w) {
  const m = mask(w), one = p.a & ~p.b & q.a & ~q.b, zero = (~p.a & ~p.b) | (~q.a & ~q.b), x = m & ~(one | zero);
  return { a: one | x, b: x };
}
export function or(p, q, w) {
  const m = mask(w), one = (p.a & ~p.b) | (q.a & ~q.b), zero = ~p.a & ~p.b & ~q.a & ~q.b, x = m & ~(one | zero);
  return { a: (one & m) | x, b: x };
}
export function xor(p, q) { const x = p.b | q.b; return { a: (p.a ^ q.a) | x, b: x }; }
export const xnor = (p, q, w) => not(xor(p, q), w);

// ---- all the bits into one
export function redAnd(v, w) { const m = mask(w); if (~v.a & ~v.b & m) return Z0; return v.b ? X1 : ONE; }
export function redOr(v) { if (v.a & ~v.b) return ONE; return v.b ? X1 : Z0; }
export function redXor(v) {
  if (v.b) return X1;
  let n = v.a, p = 0n;
  while (n) { p ^= n & 1n; n >>= 1n; }
  return p ? ONE : Z0;
}

// ---- arithmetic: one unknown bit anywhere makes the whole answer unknown
export function arith(op, p, q, w, signed) {
  if (p.b || q.b) return allX(w);
  if (op === '+') return { a: BigInt.asUintN(w, p.a + q.a), b: 0n };
  if (op === '-') return { a: BigInt.asUintN(w, p.a - q.a), b: 0n };
  if (op === '*') return { a: BigInt.asUintN(w, p.a * q.a), b: 0n };
  if (!q.a) return allX(w); // divide by zero
  const x = signed ? BigInt.asIntN(w, p.a) : p.a, y = signed ? BigInt.asIntN(w, q.a) : q.a;
  return { a: BigInt.asUintN(w, op === '/' ? x / y : x % y), b: 0n };
}
export function power(p, q, w, signed, qw, qSigned) {
  if (p.b || q.b) return allX(w);
  const x = signed ? BigInt.asIntN(w, p.a) : p.a, y = qSigned ? BigInt.asIntN(qw, q.a) : q.a;
  if (y < 0n) {
    if (x === 0n) return allX(w);
    if (x === 1n) return fromInt(1, w);
    if (x === -1n) return fromInt(y & 1n ? -1 : 1, w);
    return Z0;
  }
  let r = 1n, base = BigInt.asUintN(w, x), n = y;
  while (n) { if (n & 1n) r = BigInt.asUintN(w, r * base); base = BigInt.asUintN(w, base * base); n >>= 1n; }
  return { a: BigInt.asUintN(w, r), b: 0n };
}

export function shift(op, v, by, w, signed) {
  if (by.b) return allX(w);
  const n = by.a > BigInt(w) ? BigInt(w) : by.a, m = mask(w);
  if (op === '<<' || op === '<<<') return { a: (v.a << n) & m, b: (v.b << n) & m };
  if (op === '>>>' && signed) {
    const wide = resize(v, w, w * 2, true);
    return { a: (wide.a >> n) & m, b: (wide.b >> n) & m };
  }
  return { a: v.a >> n, b: v.b >> n };
}

// ---- comparing
/** ==: x only when the bits you can see don't already settle it. */
export function eq(p, q) {
  if ((p.a ^ q.a) & ~(p.b | q.b)) return Z0;
  return p.b || q.b ? X1 : ONE;
}
export function less(p, q, w, signed) {
  if (p.b || q.b) return null;
  return signed ? BigInt.asIntN(w, p.a) < BigInt.asIntN(w, q.a) : p.a < q.a;
}
/** ?: with an unknown condition: bits both sides agree on survive. */
export function blend(p, q) {
  const x = (p.a ^ q.a) | p.b | q.b;
  return { a: p.a | x, b: x };
}
/** case matching. casez ignores z (and ?) on either side; casex ignores x as well. */
export function caseMatch(kind, p, q) {
  let skip = 0n;
  if (kind === 'casez') skip = (p.b & ~p.a) | (q.b & ~q.a);
  else if (kind === 'casex') skip = p.b | q.b;
  return ((p.a ^ q.a) & ~skip) === 0n && ((p.b ^ q.b) & ~skip) === 0n;
}

// ---- to text
export function toBin(v, w) {
  let s = '';
  for (let i = w - 1; i >= 0; i--) {
    const k = BigInt(i), a = (v.a >> k) & 1n, b = (v.b >> k) & 1n;
    s += b ? (a ? 'x' : 'z') : (a ? '1' : '0');
  }
  return s;
}
/** Hex or octal, k bits to a digit. A digit that's partly unknown is a capital X or Z. */
export function toRadix(v, w, k) {
  const bin = toBin(v, w).padStart(Math.ceil(w / k) * k, '0');
  const lead = bin.length - w;
  let s = '';
  for (let i = 0; i < bin.length; i += k) {
    const d = bin.slice(i === 0 ? lead : i, i + k);
    if (/^[01]+$/.test(d)) s += parseInt(d, 2).toString(1 << k);
    else if (/^x+$/.test(d)) s += 'x';
    else if (/^z+$/.test(d)) s += 'z';
    else s += d.includes('x') ? 'X' : 'Z';
  }
  return s;
}
/** Decimal. x: every bit is x. X: only some are. The same for z. */
export function toDec(v, w, signed) {
  if (!v.b) return String(signed ? BigInt.asIntN(w, v.a) : v.a);
  const m = mask(w), x = v.a & v.b, z = ~v.a & v.b & m;
  if (x === m) return 'x';
  if (z === m) return 'z';
  return x ? 'X' : 'Z';
}
/** Characters a decimal of this width can need: what %d pads to. */
export const decWidth = (w, signed) => (signed ? String(mask(w - 1) + 1n).length + 1 : String(mask(w)).length);

export function toStr(v, w) {
  let s = '';
  for (let i = Math.ceil(w / 8) - 1; i >= 0; i--) s += String.fromCharCode(Number((v.a >> BigInt(i * 8)) & 255n));
  return s;
}
export function fromStr(s) {
  let a = 0n;
  for (const c of s) a = (a << 8n) | BigInt(c.charCodeAt(0) & 255);
  return { a, b: 0n };
}

/** '10xz' → a value. */
export function fromBin(s) {
  let a = 0n, b = 0n;
  for (const c of s) {
    a <<= 1n; b <<= 1n;
    if (c === '1') a |= 1n; else if (c === 'x' || c === 'X') { a |= 1n; b |= 1n; } else if (c === 'z' || c === 'Z' || c === '?') b |= 1n;
  }
  return { a, b };
}

const LOG2 = { b: 1, o: 3, h: 4 };
/**
 * The digits of a literal, in base b, o, d or h, as a value of w bits (32 or more if the
 * literal gives no size). Returns { v, w, need }: need is how many bits the digits really use.
 */
export function literal(base, digits, size) {
  digits = digits.replace(/_/g, '').toLowerCase();
  let bin;
  if (base === 'd') {
    if (/^[xz?]$/.test(digits)) bin = digits === '?' ? 'z' : digits;
    else bin = BigInt(digits).toString(2);
  } else {
    const k = LOG2[base];
    bin = [...digits].map((d) => (/[xz?]/.test(d) ? (d === '?' ? 'z' : d).repeat(k) : parseInt(d, 1 << k).toString(2).padStart(k, '0'))).join('');
  }
  const top = bin[0], need = Math.max(1, /[xz]/.test(top) ? bin.replace(/^(x+(?=x)|z+(?=z))/, '').length : bin.replace(/^0+/, '').length);
  const w = size ?? Math.max(32, /[xz]/.test(top) ? bin.length : need);
  // An x or z at the front carries on to the left. Anything else is padded with 0.
  const full = bin.length >= w ? bin.slice(-w) : bin.padStart(w, /[xz]/.test(top) ? top : '0');
  return { v: fromBin(full), w, need, cut: bin.length > w ? bin.slice(0, bin.length - w) : '' };
}
