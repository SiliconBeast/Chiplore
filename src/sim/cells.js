// Cell semantics for the Chiplore simulator. Values are 0, 1 or X (2), LSB first.
// Covers the word-level cells that `proc; opt; memory` leave behind and the
// single-bit $_*_ gates that `synth` produces. Anything with an X input to an
// arithmetic operator gives an all-X result, the same as Yosys' own `sim`.

export const X = 2;

const not1 = (a) => (a === X ? X : a ^ 1);
const and1 = (a, b) => (a === 0 || b === 0 ? 0 : a === 1 && b === 1 ? 1 : X);
const or1 = (a, b) => (a === 1 || b === 1 ? 1 : a === 0 && b === 0 ? 0 : X);
const xor1 = (a, b) => (a === X || b === X ? X : a ^ b);
const mux1 = (a, b, s) => (s === 0 ? a : s === 1 ? b : a === b && a !== X ? a : X);

export function ext(vec, w, signed) {
  const out = vec.slice(0, w);
  const fill = signed && vec.length ? vec[vec.length - 1] : 0;
  while (out.length < w) out.push(fill);
  return out;
}

const hasX = (vec) => vec.some((b) => b === X);

function toBig(vec, signed) {
  let n = 0n;
  for (let i = vec.length - 1; i >= 0; i--) n = (n << 1n) | BigInt(vec[i]);
  if (signed && vec.length && vec[vec.length - 1] === 1) n -= 1n << BigInt(vec.length);
  return n;
}

function fromBig(n, w) {
  const out = new Array(w);
  const mask = (1n << BigInt(w)) - 1n;
  let u = n & mask; // two's complement wrap
  for (let i = 0; i < w; i++) { out[i] = Number(u & 1n); u >>= 1n; }
  return out;
}

const allX = (w) => new Array(w).fill(X);
const bool = (v) => [v];

function reduceOr(vec) {
  let r = 0;
  for (const b of vec) { if (b === 1) return 1; if (b === X) r = X; }
  return r;
}
function reduceAnd(vec) {
  let r = 1;
  for (const b of vec) { if (b === 0) return 0; if (b === X) r = X; }
  return r;
}
function reduceXor(vec) {
  let r = 0;
  for (const b of vec) { if (b === X) return X; r ^= b; }
  return r;
}

/** Word-level binary/unary operators. p = { A_SIGNED, B_SIGNED, A_WIDTH, B_WIDTH, Y_WIDTH }. */
export function wordOp(type, A, B, p) {
  const yw = p.Y_WIDTH;
  const as = !!p.A_SIGNED, bs = !!p.B_SIGNED;
  const sgn = as && bs;
  switch (type) {
    case '$not': return ext(A, yw, as).map(not1);
    case '$pos': return ext(A, yw, as);
    case '$and': { const a = ext(A, yw, as), b = ext(B, yw, bs); return a.map((x, i) => and1(x, b[i])); }
    case '$or': { const a = ext(A, yw, as), b = ext(B, yw, bs); return a.map((x, i) => or1(x, b[i])); }
    case '$xor': { const a = ext(A, yw, as), b = ext(B, yw, bs); return a.map((x, i) => xor1(x, b[i])); }
    case '$xnor': { const a = ext(A, yw, as), b = ext(B, yw, bs); return a.map((x, i) => not1(xor1(x, b[i]))); }
    case '$reduce_and': return ext(bool(reduceAnd(A)), yw, false);
    case '$reduce_or': case '$reduce_bool': return ext(bool(reduceOr(A)), yw, false);
    case '$reduce_xor': return ext(bool(reduceXor(A)), yw, false);
    case '$reduce_xnor': return ext(bool(not1(reduceXor(A))), yw, false);
    case '$logic_not': return ext(bool(not1(reduceOr(A))), yw, false);
    case '$logic_and': return ext(bool(and1(reduceOr(A), reduceOr(B))), yw, false);
    case '$logic_or': return ext(bool(or1(reduceOr(A), reduceOr(B))), yw, false);
    case '$eq': case '$ne': {
      const w = Math.max(A.length, B.length);
      const a = ext(A, w, sgn), b = ext(B, w, sgn);
      let r = 1;
      for (let i = 0; i < w; i++) {
        if (a[i] === X || b[i] === X) { if (r === 1) r = X; } else if (a[i] !== b[i]) { r = 0; break; }
      }
      return ext(bool(type === '$eq' ? r : not1(r)), yw, false);
    }
    case '$eqx': case '$nex': {
      const w = Math.max(A.length, B.length);
      const a = ext(A, w, sgn), b = ext(B, w, sgn);
      const same = a.every((x, i) => x === b[i]) ? 1 : 0;
      return ext(bool(type === '$eqx' ? same : same ^ 1), yw, false);
    }
    case '$lt': case '$le': case '$gt': case '$ge': {
      if (hasX(A) || hasX(B)) return ext([X], yw, false);
      const a = toBig(A, sgn), b = toBig(B, sgn);
      const r = type === '$lt' ? a < b : type === '$le' ? a <= b : type === '$gt' ? a > b : a >= b;
      return ext([r ? 1 : 0], yw, false);
    }
    case '$neg': if (hasX(A)) return allX(yw); return fromBig(-toBig(ext(A, yw, as), as), yw);
    case '$add': case '$sub': case '$mul': case '$div': case '$mod': case '$divfloor': case '$modfloor': case '$pow': {
      if (hasX(A) || hasX(B)) return allX(yw);
      const a = toBig(A, as), b = toBig(B, bs);
      let r;
      if (type === '$add') r = a + b;
      else if (type === '$sub') r = a - b;
      else if (type === '$mul') r = a * b;
      else if (type === '$pow') r = b < 0n ? 0n : a ** b;
      else {
        if (b === 0n) return allX(yw);
        if (type === '$div') r = a / b;
        else if (type === '$mod') r = a % b;
        else if (type === '$divfloor') { r = a / b; if ((a % b !== 0n) && ((a < 0n) !== (b < 0n))) r -= 1n; }
        else { r = a % b; if (r !== 0n && ((r < 0n) !== (b < 0n))) r += b; }
      }
      return fromBig(r, yw);
    }
    case '$shl': case '$sshl': case '$shr': case '$sshr': {
      if (hasX(B)) return allX(yw);
      const n = Number(toBig(B, false));
      const w = Math.max(A.length, yw);
      const a = ext(A, w, as);
      const out = new Array(yw);
      const left = type === '$shl' || type === '$sshl';
      const fill = type === '$sshr' && as ? a[w - 1] : 0;
      for (let i = 0; i < yw; i++) {
        const j = left ? i - n : i + n;
        out[i] = j < 0 ? 0 : j >= w ? (left ? 0 : fill) : a[j];
      }
      return out;
    }
    case '$shift': case '$shiftx': {
      if (hasX(B)) return allX(yw);
      const n = Number(toBig(B, bs));
      const out = new Array(yw);
      for (let i = 0; i < yw; i++) {
        const j = i + n;
        out[i] = j >= 0 && j < A.length ? A[j] : type === '$shiftx' ? X : (as && j >= A.length ? A[A.length - 1] : 0);
      }
      return out;
    }
    default: return null;
  }
}

export function muxWord(A, B, s) {
  return A.map((a, i) => mux1(a, B[i], s));
}

export function pmux(A, B, S, width) {
  // First set select bit wins. X on a select merges the candidates bit by bit.
  let out = A.slice();
  let undecided = false;
  for (let k = 0; k < S.length; k++) {
    const slice = B.slice(k * width, (k + 1) * width);
    if (S[k] === 1) {
      return undecided ? out.map((v, i) => (v === slice[i] ? v : X)) : slice;
    }
    if (S[k] === X) {
      out = out.map((v, i) => (v === slice[i] ? v : X));
      undecided = true;
    }
  }
  return out;
}

/** Single-bit gates from synth/abc. Returns the Y value or undefined if not a gate. */
export function gate(type, p) {
  const { A, B, C, D, S } = p;
  switch (type) {
    case '$_BUF_': return A;
    case '$_NOT_': return not1(A);
    case '$_AND_': return and1(A, B);
    case '$_NAND_': return not1(and1(A, B));
    case '$_OR_': return or1(A, B);
    case '$_NOR_': return not1(or1(A, B));
    case '$_XOR_': return xor1(A, B);
    case '$_XNOR_': return not1(xor1(A, B));
    case '$_ANDNOT_': return and1(A, not1(B));
    case '$_ORNOT_': return or1(A, not1(B));
    case '$_MUX_': return mux1(A, B, S);
    case '$_NMUX_': return not1(mux1(A, B, S));
    case '$_AOI3_': return not1(or1(and1(A, B), C));
    case '$_OAI3_': return not1(and1(or1(A, B), C));
    case '$_AOI4_': return not1(or1(and1(A, B), and1(C, D)));
    case '$_OAI4_': return not1(and1(or1(A, B), or1(C, D)));
    default: return undefined;
  }
}

export { not1, and1, or1, xor1, mux1 };

/**
 * Describe any flip-flop or latch cell in one shape, or return null.
 * Word-level: $dff $adff $sdff $dffe $adffe $sdffe $sdffce $aldff $aldffe $dffsr $dffsre $dlatch $adlatch $dlatchsr $sr
 * Fine-grained: $_DFF_P_, $_DFF_PN0_, $_DFFE_PP_, $_SDFFE_PP0P_, $_DLATCH_P_, ... (polarities spelled in the name)
 */
export function describeFF(type, cell, param, paramBits) {
  const pol = (c) => (c === 'P' ? 1 : 0);
  let m;
  const word = /^\$(dff|adff|sdff|dffe|adffe|sdffe|sdffce|aldff|aldffe|dffsr|dffsre|dlatch|adlatch|dlatchsr|sr)$/.exec(type);
  if (word) {
    const k = word[1];
    const w = param(cell, 'WIDTH', 1);
    const latch = k.includes('latch');
    const ff = { width: w, latch, sr: k === 'sr', ports: {} };
    ff.ports = { clk: 'CLK', d: 'D', q: 'Q', en: null, arst: null, srst: null, set: null, clr: null, aload: null, ad: null };
    if (!latch && k !== 'sr') ff.clkPol = param(cell, 'CLK_POLARITY', 1);
    else ff.ports.clk = null;
    if (latch) { ff.ports.en = 'EN'; ff.enPol = param(cell, 'EN_POLARITY', 1); }
    if (/e$/.test(k) && !latch) { ff.ports.en = 'EN'; ff.enPol = param(cell, 'EN_POLARITY', 1); }
    if (k === 'adff' || k === 'adffe' || k === 'adlatch') { ff.ports.arst = 'ARST'; ff.arstPol = param(cell, 'ARST_POLARITY', 1); ff.arstVal = paramBits(cell, 'ARST_VALUE', w); }
    if (k === 'sdff' || k === 'sdffe' || k === 'sdffce') { ff.ports.srst = 'SRST'; ff.srstPol = param(cell, 'SRST_POLARITY', 1); ff.srstVal = paramBits(cell, 'SRST_VALUE', w); ff.srstCE = k === 'sdffce'; }
    if (k === 'aldff' || k === 'aldffe') { ff.ports.aload = 'ALOAD'; ff.ports.ad = 'AD'; ff.aloadPol = param(cell, 'ALOAD_POLARITY', 1); }
    if (k === 'dffsr' || k === 'dffsre' || k === 'dlatchsr' || k === 'sr') { ff.ports.set = 'SET'; ff.ports.clr = 'CLR'; ff.setPol = param(cell, 'SET_POLARITY', 1); ff.clrPol = param(cell, 'CLR_POLARITY', 1); }
    if (k === 'sr') { ff.ports.d = null; }
    return ff;
  }
  const base = { width: 1, latch: false, sr: false, ports: { clk: 'C', d: 'D', q: 'Q', en: null, arst: null, srst: null, set: null, clr: null, aload: null, ad: null } };
  if ((m = /^\$_DFF_([NP])_$/.exec(type))) return { ...base, clkPol: pol(m[1]) };
  if ((m = /^\$_DFF_([NP])([NP])([01])_$/.exec(type))) return { ...base, clkPol: pol(m[1]), ports: { ...base.ports, arst: 'R' }, arstPol: pol(m[2]), arstVal: [+m[3]] };
  if ((m = /^\$_DFFE_([NP])([NP])_$/.exec(type))) return { ...base, clkPol: pol(m[1]), ports: { ...base.ports, en: 'E' }, enPol: pol(m[2]) };
  if ((m = /^\$_DFFE_([NP])([NP])([01])([NP])_$/.exec(type))) return { ...base, clkPol: pol(m[1]), ports: { ...base.ports, arst: 'R', en: 'E' }, arstPol: pol(m[2]), arstVal: [+m[3]], enPol: pol(m[4]) };
  if ((m = /^\$_SDFF_([NP])([NP])([01])_$/.exec(type))) return { ...base, clkPol: pol(m[1]), ports: { ...base.ports, srst: 'R' }, srstPol: pol(m[2]), srstVal: [+m[3]] };
  if ((m = /^\$_SDFF(C?)E_([NP])([NP])([01])([NP])_$/.exec(type))) return { ...base, clkPol: pol(m[2]), ports: { ...base.ports, srst: 'R', en: 'E' }, srstPol: pol(m[3]), srstVal: [+m[4]], enPol: pol(m[5]), srstCE: m[1] === 'C' };
  if ((m = /^\$_DFFSR_([NP])([NP])([NP])_$/.exec(type))) return { ...base, clkPol: pol(m[1]), ports: { ...base.ports, set: 'S', clr: 'R' }, setPol: pol(m[2]), clrPol: pol(m[3]) };
  if ((m = /^\$_DFFSRE_([NP])([NP])([NP])([NP])_$/.exec(type))) return { ...base, clkPol: pol(m[1]), ports: { ...base.ports, set: 'S', clr: 'R', en: 'E' }, setPol: pol(m[2]), clrPol: pol(m[3]), enPol: pol(m[4]) };
  if ((m = /^\$_ALDFF_([NP])([NP])_$/.exec(type))) return { ...base, clkPol: pol(m[1]), ports: { ...base.ports, aload: 'L', ad: 'AD' }, aloadPol: pol(m[2]) };
  if ((m = /^\$_ALDFFE_([NP])([NP])([NP])_$/.exec(type))) return { ...base, clkPol: pol(m[1]), ports: { ...base.ports, aload: 'L', ad: 'AD', en: 'E' }, aloadPol: pol(m[2]), enPol: pol(m[3]) };
  if ((m = /^\$_DLATCH_([NP])_$/.exec(type))) return { ...base, latch: true, ports: { ...base.ports, clk: null, en: 'E' }, enPol: pol(m[1]) };
  if ((m = /^\$_DLATCH_([NP])([NP])([01])_$/.exec(type))) return { ...base, latch: true, ports: { ...base.ports, clk: null, en: 'E', arst: 'R' }, enPol: pol(m[1]), arstPol: pol(m[2]), arstVal: [+m[3]] };
  if ((m = /^\$_DLATCHSR_([NP])([NP])([NP])_$/.exec(type))) return { ...base, latch: true, ports: { ...base.ports, clk: null, en: 'E', set: 'S', clr: 'R' }, enPol: pol(m[1]), setPol: pol(m[2]), clrPol: pol(m[3]) };
  if ((m = /^\$_SR_([NP])([NP])_$/.exec(type))) return { ...base, sr: true, ports: { ...base.ports, clk: null, d: null, set: 'S', clr: 'R' }, setPol: pol(m[1]), clrPol: pol(m[2]) };
  if (type === '$_FF_' || type === '$ff') return null;
  return null;
}
