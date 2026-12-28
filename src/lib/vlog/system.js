// The words that start with $: printing, time, random numbers, files and conversions
// (IEEE 1364 clause 17). Files are the ones the page provides, plus whatever the run writes.
import * as V from './value.js';
import { Finish, Sig, bitOf, rangeOf } from './kernel.js';
import { exprText } from './text.js';

// ---------------------------------------------------------------- $random
// The generator is spelled out in the standard, so every simulator gives the same numbers.
function uniform(seed, start, end) {
  let s = seed.v | 0;
  if (s === 0) s = 259341593;
  const [a, b] = start >= end ? [0, 2147483647] : [start, end];
  s = (Math.imul(69069, s) + 1) | 0;
  seed.v = s;
  const c = (s >>> 9) / 8388608; // 23 bits, as the fraction of a float between 1 and 2
  const one = Math.fround(1 + c), wide = one + one * 0.00000011920928955078125;
  return (b - a) * (wide - 1) + a;
}
export function distUniform(seed, start, end) {
  if (start >= end) return start;
  const cut = (r) => (r >= 0 ? Math.trunc(r) : Math.trunc(r - 1));
  if (end !== 2147483647) { end++; const i = cut(uniform(seed, start, end)); return Math.max(start, Math.min(end - 1, i)); }
  if (start !== -2147483648) { start--; const i = cut(uniform(seed, start, end) + 1); return Math.max(start + 1, Math.min(end, i)); }
  const r = ((uniform(seed, start, end) + 2147483648) / 4294967295) * 4294967296 - 2147483648;
  return cut(r) | 0;
}

// ---------------------------------------------------------------- formats
const pad = (s, n, left) => (left ? s.padEnd(n) : s.padStart(n));

/** Turns $display's arguments into a function that gives the text. */
export function formatter(C, args, sc, radix = 'd') {
  const items = args.map((e) => (e === null ? { empty: true } : e.k === 'str' ? { text: e.v, e } : { e, ...C.self(e, sc), clock: e.k === 'sys' && /^\$(time|stime|realtime)$/.test(e.name) }));
  return (f, only) => {
    let out = '';
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.empty) { out += ' '; continue; }
      if (it.text === undefined) { out += plain(C, it, only?.[i] ?? it.ev(f), radix, sc); continue; }
      const s = it.text;
      for (let p = 0; p < s.length; p++) {
        if (s[p] !== '%') { out += s[p]; continue; }
        const m = /^%(-?)(0?)(\d*)(?:\.(\d+))?([a-zA-Z%])/.exec(s.slice(p));
        if (!m) { out += '%'; continue; }
        p += m[0].length - 1;
        const [, left, zero, wide, digits] = m, c = m[5].toLowerCase(), big = /[EG]/.test(m[5]);
        if (c === '%') { out += '%'; continue; }
        if (c === 'm') { out += pad(sc.path, +wide, left); continue; }
        if (c === 'l') { out += pad(`work.${sc.module.type}`, +wide, left); continue; }
        const a = items[++i];
        if (!a || a.empty) { out += m[0]; i -= a ? 0 : 1; continue; }
        const v = a.text !== undefined ? V.fromStr(a.text) : only?.[i] ?? a.ev(f);
        out += one(C, c, a.text !== undefined ? { w: Math.max(8, a.text.length * 8), s: false, r: false, e: a.e } : a, v, { left: !!left, min: zero === '0' && !wide, n: +wide || 0, digits, zero: !!zero, big }, sc);
      }
    }
    return out;
  };
}
function plain(C, it, v, radix, sc) {
  if (it.e.k === 'sys' && it.e.name === '$realtime') { const { unit, prec } = sc.module?.ts ?? C.ts0; return v.toFixed(unit - prec); }
  if (it.e.k === 'ref' && C.find(it.e, sc).decl.str) return V.toStr(v, it.w);
  if (it.r) return shortReal(v);
  if (radix === 'd') return V.toDec(v, it.w, it.s).padStart(V.decWidth(it.w, it.s));
  return radix === 'b' ? V.toBin(v, it.w) : V.toRadix(v, it.w, radix === 'h' ? 4 : 3);
}
function shortReal(v) { return Number.isFinite(v) ? gFormat(v, 6, true) : v > 0 ? 'inf' : v < 0 ? '-inf' : 'nan'; }
/** C's %g, or with `full` its %#g, which keeps the zeros: 1.50000. */
function gFormat(v, digits, full = false) {
  if (!Number.isFinite(v)) return shortReal(v);
  if (v === 0) return (Object.is(v, -0) ? '-0' : '0') + (full ? `.${'0'.repeat(digits - 1)}` : '');
  const e = Math.floor(Math.log10(Math.abs(Number(v.toPrecision(digits)))));
  if (e < -4 || e >= digits) return full ? expo(v, digits - 1) : expo(v, digits - 1).replace(/(\.\d*?)0+e/, '$1e').replace('.e', 'e');
  const s = v.toFixed(Math.max(0, digits - 1 - e));
  if (full) return s.includes('.') ? s : `${s}.`;
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}
const expo = (v, d) => v.toExponential(d).replace(/e([+-])(\d)$/, 'e$10$2');

function one(C, c, a, v, o, sc) {
  const bits = () => (a.r ? V.fromReal(v, 64) : v), w = a.w;
  const fit = (s) => pad(s, o.n, o.left), up = (s) => (o.big ? s.toUpperCase() : s);
  const zeros = (s) => (o.min ? s.replace(/^0+(?=.)/, '') : o.zero ? s.padStart(o.n, '0') : fit(s));
  switch (c) {
    case 'd': case 'i': {
      const s = a.r ? (Number.isFinite(v) ? String(V.toBig(V.fromReal(v, 1100), 1100, true)) : shortReal(v)) : V.toDec(v, w, a.s);
      if (o.min) return s;
      if (o.n) return o.zero ? (s[0] === '-' ? `-${s.slice(1).padStart(o.n - 1, '0')}` : s.padStart(o.n, '0')) : fit(s);
      return o.left ? s.padEnd(a.r ? 0 : V.decWidth(w, a.s)) : s.padStart(a.r ? 0 : V.decWidth(w, a.s));
    }
    case 'h': case 'x': return zeros(V.toRadix(bits(), w, 4));
    case 'o': return zeros(V.toRadix(bits(), w, 3));
    case 'b': return zeros(V.toBin(bits(), w));
    case 'c': return V.toStr({ a: bits().a & 255n, b: 0n }, 8);
    case 's': {
      const s = V.toStr(bits(), w);
      const t = s.replace(/^\0+/, '');
      if (o.min) return t.replace(/\0/g, ' ');
      return (o.n ? pad(t, o.n, o.left) : t.padStart(s.length)).replace(/\0/g, ' ');
    }
    case 'e': { const x = a.r ? v : V.toReal(v, w, a.s); return fit(up(Number.isFinite(x) ? expo(x, o.digits === undefined ? 6 : +o.digits) : shortReal(x))); }
    case 'f': return fit(realText(a.r ? v : V.toReal(v, w, a.s), o.digits === undefined ? 6 : +o.digits));
    case 'g': return fit(up(gFormat(a.r ? v : V.toReal(v, w, a.s), o.digits === undefined ? 6 : +o.digits || 1)));
    case 't': {
      const tf = C.timeformat, { unit } = sc.module?.ts ?? C.ts0;
      const wide = o.min ? 0 : o.n || tf.width;
      if (!a.r && v.b) return pad(V.toDec(v, w, a.s) + tf.suffix, wide, o.left);
      let s;
      if (a.r || tf.unit > unit || tf.digits) s = ((a.r ? v : V.toReal(v, w, a.s)) * 10 ** (unit - tf.unit)).toFixed(tf.digits);
      else s = String(V.toBig(v, w, a.s) * 10n ** BigInt(unit - tf.unit));
      return pad(s + tf.suffix, wide, o.left);
    }
    case 'v': return strengthText(C, a.e, sc, v);
    default: C.fail(`%${c} isn't a format I know. The usual ones are %d, %b, %h, %s, %t and %0d.`, a.e); return '';
  }
}
const realText = (v, d) => (Number.isFinite(v) ? (Object.is(v, -0) ? '-' : '') + v.toFixed(d) : v > 0 ? 'inf' : v < 0 ? '-inf' : 'nan');
const LEVELS = ['Hi', 'Sm', 'Me', 'We', 'La', 'Pu', 'St', 'Su'];
function strengthText(C, e, sc, v) {
  const w = e ? C.size(e, sc).w : 1;
  if (w > 1) return Array.from({ length: w }, (_, i) => w - 1 - i).map((i) => bitStrength(C, e, sc, V.bitAt(v, i), i)).join('_');
  return bitStrength(C, e, sc, v, 0);
}
function bitStrength(C, e, sc, v, i) {
  let r = null;
  if (e?.k === 'ref') { const { decl, idx } = C.find(e, sc); if (decl.sig?.ranges && decl.net) r = decl.sig.ranges[C.views(e, sc, 'this')[0].off + i]; }
  const bit = V.toBin(v, 1);
  r ??= rangeOf(bit, 6, 6);
  const [lo, hi] = r, k = bitOf(r);
  if (k === 'z') return 'HiZ';
  if (k !== 'x') { const m = [Math.abs(lo), Math.abs(hi)]; return m[0] === m[1] ? LEVELS[m[0]] + k : `${Math.max(...m)}${Math.min(...m)}${k}`; }
  if (lo === 0) return `${LEVELS[hi]}H`;
  if (hi === 0) return `${LEVELS[-lo]}L`;
  return -lo === hi ? `${LEVELS[hi]}X` : `${-lo}${hi}X`;
}

// ---------------------------------------------------------------- files
function openFile(C, name, mode) {
  const r = C.io;
  if (/^r/.test(mode ?? '')) { if (C.files[name] === undefined && !r.written.has(name)) return 0; } else r.written.set(name, /^a/.test(mode ?? '') ? r.written.get(name) ?? '' : '');
  if (mode === undefined || mode === null) { const bit = r.next++; if (bit > 30) return 0; r.mcd.set(bit, name); return 1 << bit; }
  const fd = 0x80000000 + r.fdNext++;
  r.fd.set(fd, { name, mode, at: 0, eof: false, text: /^r/.test(mode) ? C.files[name] ?? r.written.get(name) : null });
  return fd;
}
function writeTo(C, fd, text) {
  fd >>>= 0;
  const r = C.io;
  if (fd === 0x80000001 || fd === 0x80000002) { C.print(text); return; }
  if (fd >= 0x80000000) { const h = r.fd.get(fd); if (h) r.written.set(h.name, (r.written.get(h.name) ?? '') + text); return; }
  if (fd & 1) C.print(text);
  for (const [bit, name] of r.mcd) if (fd & (1 << bit)) r.written.set(name, (r.written.get(name) ?? '') + text);
}

/** Load a $readmemh or $readmemb file: numbers, @addresses and comments. */
function loadMem(C, hex, args, sc, s) {
  const name = text(C, args[0], sc);
  if (args[1]?.k !== 'ref') C.fail(`${s.name} needs a file name and a memory: ${s.name}("data.hex", mem);`, s);
  const { decl } = C.find(args[1], sc);
  if (decl.d !== 'mem') C.fail(`${exprText(args[1])} isn't a memory. ${s.name} fills an array, like reg [7:0] mem [0:255].`, s);
  const [from, to] = [args[2], args[3]].map((e) => (e ? num(C, e, sc) : null));
  return (f) => {
    const file = name(f), src = C.files[file] ?? C.io.written.get(file);
    if (src === undefined) { C.print(`WARNING: ${s.name}: there's no file called ${file}, so the memory stays as it was.\n`, 'warning', s.line); return; }
    const { l, r } = decl.dims[0], lo = Math.min(l, r), hi = Math.max(l, r);
    let at = from ? from(f) : lo;
    const end = to ? to(f) : hi, step = end < at ? -1 : 1;
    let n = 0;
    for (const w of src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, '').split(/\s+/).filter(Boolean)) {
      if (w[0] === '@') { at = parseInt(w.slice(1), 16); continue; }
      if (!(hex ? /^[0-9a-fxz?_]+$/i : /^[01xz?_]+$/i).test(w)) C.fail(`${file} has "${w}" in it, which isn't a ${hex ? 'hex' : 'binary'} number.`, s);
      const { v } = V.literal(hex ? 'h' : 'b', w, null);
      if (at < lo || at > hi) { C.print(`WARNING: ${s.name}: ${file} has more words than the memory can hold.\n`, 'warning', s.line); return; }
      C.k.putWord(decl.mem, at - lo, V.cut(v, decl.w).a, V.cut(v, decl.w).b);
      at += step; n++;
      if ((step > 0 ? at > end : at < end) && to) break;
    }
    if (to && n < Math.abs(end - (from ? from(f) : lo)) + 1) C.print(`WARNING: ${s.name}: ${file} has fewer words than asked for.\n`, 'warning', s.line);
  };
}

/** The other way: write a memory out, one word to a line. */
function saveMem(C, hex, args, sc, s) {
  const name = text(C, args[0], sc);
  const decl = args[1]?.k === 'ref' ? C.find(args[1], sc).decl : null;
  if (decl?.d !== 'mem') C.fail(`${s.name} needs a file name and a memory: ${s.name}("data.hex", mem);`, s);
  const [from, to] = [args[2], args[3]].map((e) => (e ? num(C, e, sc) : null));
  return (f) => {
    const { l, r } = decl.dims[0], lo = Math.min(l, r), hi = Math.max(l, r), a = from ? from(f) : lo, z = to ? to(f) : hi;
    if (Math.min(a, z) < lo || Math.max(a, z) > hi) { C.print(`WARNING: ${s.name}: ${exprText(args[1])} only goes from ${lo} to ${hi}.\n`, 'warning', s.line); return; }
    let out = `// 0x${'0'.repeat(8)}\n`;
    for (let i = a, n = 0; a <= z ? i <= z : i >= z; i += a <= z ? 1 : -1, n++) {
      const v = { a: decl.mem.A[i - lo], b: decl.mem.B[i - lo] };
      if (n && n % 16 === 0) out += `// 0x${n.toString(16).padStart(8, '0')}\n`;
      out += `${hex ? V.toRadix(v, decl.w, 4) : V.toBin(v, decl.w)}\n`;
    }
    C.io.written.set(name(f), out);
  };
}

const text = (C, e, sc) => { if (!e) C.fail('A file name or some text is missing here.', null); if (e.k === 'str') return () => e.v; const x = C.self(e, sc); return (f) => V.toStr(x.ev(f), x.w).replace(/^\0+/, ''); };
const num = (C, e, sc) => { const x = C.self(e, sc); return (f) => (x.r ? x.ev(f) : V.toNum(x.ev(f), x.w, x.s) ?? 0); };

/** $sscanf and $fscanf: %d %h %b %o %s %c %f. */
function scan(C, args, sc, take) {
  const fmt = text(C, args[1], sc), outs = args.slice(2).map((e) => C.target(e, sc));
  return (f) => {
    const src = take(f);
    if (src === null) return -1;
    const form = fmt(f);
    let p = src.at, n = 0;
    const s = src.text;
    const blank = () => { while (p < s.length && /\s/.test(s[p])) p++; };
    for (let i = 0; i < form.length; i++) {
      if (/\s/.test(form[i])) { blank(); continue; }
      if (form[i] !== '%') { if (s[p] !== form[i]) break; p++; continue; }
      const m = /^%(\*?)(\d*)([a-zA-Z%])/.exec(form.slice(i));
      i += m[0].length - 1;
      const c = m[3].toLowerCase();
      if (c !== 'c') blank();
      const re = { d: /^[+-]?[0-9_]+|^[xz]/i, h: /^[0-9a-fxz_?]+/i, x: /^[0-9a-fxz_?]+/i, b: /^[01xz_?]+/i, o: /^[0-7xz_?]+/i, s: /^\S+/, c: /^[\s\S]/, f: /^[+-]?[0-9.]+(e[+-]?\d+)?/i, e: /^[+-]?[0-9.]+(e[+-]?\d+)?/i, g: /^[+-]?[0-9.]+(e[+-]?\d+)?/i, t: /^[0-9.]+/ }[c];
      const hit = re?.exec(m[2] ? s.slice(p, p + +m[2]) : s.slice(p));
      if (!hit) { if (p >= s.length && n === 0) n = -1; break; }
      p += hit[0].length;
      if (m[1]) continue;
      const out = outs[n++];
      if (!out) break;
      const t = hit[0];
      let v;
      if (/[efgt]/.test(c)) v = Number(t);
      else if (c === 's' || c === 'c') v = V.cut(V.fromStr(t), out.w);
      else if (c === 'd' && /^[+-]?\d/.test(t)) v = V.fromInt(BigInt(t.replace(/[_+]/g, '')), out.w);
      else { const b = { h: 'h', x: 'h', b: 'b', o: 'o', d: 'd' }[c], n = V.literal(b, t, null); v = V.literal(b, /^[xz?]/i.test(t) && t.length > 1 ? `0${t}` : t, Math.max(out.w, n.w)).v; v = V.cut(v, out.w); }
      out.at(f)(out.r ? (typeof v === 'number' ? v : V.toReal(v, out.w, true)) : typeof v === 'number' ? V.fromReal(v, out.w) : v);
    }
    src.done?.(p);
    return n;
  };
}

// ---------------------------------------------------------------- in expressions
const MATH = { $ln: Math.log, $log10: Math.log10, $exp: Math.exp, $sqrt: Math.sqrt, $floor: Math.floor, $ceil: Math.ceil, $sin: Math.sin, $cos: Math.cos, $tan: Math.tan, $asin: Math.asin, $acos: Math.acos, $atan: Math.atan, $sinh: Math.sinh, $cosh: Math.cosh, $tanh: Math.tanh, $asinh: Math.asinh, $acosh: Math.acosh, $atanh: Math.atanh, $pow: Math.pow, $atan2: Math.atan2, $hypot: Math.hypot };
const int = (ev) => ({ w: 32, s: true, r: false, ev: (f) => V.fromInt(ev(f), 32) });

export function sysFunction(C, e, sc) {
  const { name, args } = e, { k } = C;
  const need = (n) => { if (args.length !== n) C.fail(`${name} takes ${n} argument${n === 1 ? '' : 's'}, and got ${args.length}.`, e); };
  const seedOf = (x) => { const t = C.target(x, sc), v = num(C, x, sc); return (f, run) => { const s = { v: v(f) }, r = run(s); t.at(f)(V.fromInt(s.v, t.w)); return r; }; };
  if (name in MATH) {
    need(MATH[name].length === 2 ? 2 : 1);
    const xs = args.map((a) => C.real(a, sc));
    return { w: 64, s: true, r: true, ev: (f) => MATH[name](...xs.map((x) => x(f))) };
  }
  const units = () => { const { unit } = sc.module?.ts ?? C.ts0; return 10 ** (unit - C.prec); };
  switch (name) {
    case '$time': { const u = units(); return { w: 64, s: false, r: false, ev: () => ({ a: BigInt(Math.round(k.now / u)), b: 0n }) }; }
    case '$stime': { const u = units(); return { w: 32, s: false, r: false, ev: () => V.fromInt(Math.round(k.now / u), 32) }; }
    case '$realtime': { const u = units(); return { w: 64, s: true, r: true, ev: () => k.now / u }; }
    case '$random': case '$urandom': {
      const s = name === '$random';
      if (!args.length) return { w: 32, s, r: false, ev: () => V.fromInt(distUniform(C.seed, -2147483648, 2147483647), 32) };
      const seed = seedOf(args[0]);
      return { w: 32, s, r: false, ev: (f) => V.fromInt(seed(f, (x) => distUniform(x, -2147483648, 2147483647)), 32) };
    }
    case '$urandom_range': { const [a, b = null] = args.map((x) => num(C, x, sc)); return { w: 32, s: false, r: false, ev: (f) => { const x = a(f), y = b ? b(f) : 0; const lo = Math.min(x, y), n = Math.abs(x - y) + 1; return V.fromInt(lo + (distUniform(C.seed, -2147483648, 2147483647) >>> 0) % n, 32); } }; }
    case '$dist_uniform': { need(3); const seed = seedOf(args[0]), a = num(C, args[1], sc), b = num(C, args[2], sc); return int((f) => seed(f, (x) => distUniform(x, a(f), b(f)))); }
    case '$signed': case '$unsigned': { need(1); const x = C.self(args[0], sc); if (x.r) C.fail(`${name} works on bits, and ${exprText(args[0])} is a real number. $rtoi turns one into an integer.`, e); return { w: x.w, s: name === '$signed', r: false, ev: x.ev }; }
    case '$clog2': { need(1); const x = C.self(args[0], sc); return { w: 32, s: true, r: false, ev: (f) => { const v = x.r ? V.fromReal(x.ev(f), 64) : x.ev(f); if (v.b) return V.allX(32); return V.fromInt(v.a <= 1n ? 0 : (v.a - 1n).toString(2).length, 32); } }; }
    case '$bits': { need(1); const { w } = C.size(args[0], sc); return int(() => w); }
    case '$itor': { need(1); const x = C.real(args[0], sc); return { w: 64, s: true, r: true, ev: x }; }
    case '$rtoi': { need(1); const x = C.real(args[0], sc); return { w: 32, s: true, r: false, ev: (f) => { const v = x(f); return Number.isFinite(v) ? V.fromInt(BigInt(Math.trunc(v)), 32) : V.allX(32); } }; }
    case '$realtobits': { need(1); const x = C.real(args[0], sc); return { w: 64, s: false, r: false, ev: (f) => { const d = new DataView(new ArrayBuffer(8)); d.setFloat64(0, x(f)); return { a: d.getBigUint64(0), b: 0n }; } }; }
    case '$bitstoreal': { need(1); const x = C.comp(args[0], sc, 64, false); return { w: 64, s: true, r: true, ev: (f) => { const d = new DataView(new ArrayBuffer(8)); d.setBigUint64(0, x(f).a); return d.getFloat64(0); } }; }
    case '$test$plusargs': { const t = text(C, args[0], sc); return int((f) => (C.plusargs.some((p) => p.startsWith(t(f))) ? 1 : 0)); }
    case '$value$plusargs': {
      const t = text(C, args[0], sc), out = C.target(args[1], sc);
      return int((f) => {
        const [, head, c] = /^(.*)%0?([a-z])$/i.exec(t(f)) ?? [null, t(f), 's'];
        const hit = C.plusargs.find((p) => p.startsWith(head));
        if (hit === undefined) return 0;
        const s = hit.slice(head.length), b = { d: 'd', h: 'h', x: 'h', b: 'b', o: 'o' }[c.toLowerCase()];
        out.at(f)(out.r ? Number(s) : b ? V.literal(b, s, out.w).v : V.cut(V.fromStr(s), out.w));
        return 1;
      });
    }
    case '$fopen': { const n = text(C, args[0], sc), m = args[1] ? text(C, args[1], sc) : null; return int((f) => openFile(C, n(f), m?.(f)) | 0); }
    case '$feof': { const x = num(C, args[0], sc); return int((f) => { const h = C.io.fd.get(x(f) >>> 0); return !h || h.eof ? 1 : 0; }); }
    case '$fgetc': { const x = num(C, args[0], sc); return int((f) => { const h = C.io.fd.get(x(f) >>> 0); if (!h?.text || h.at >= h.text.length) { if (h) h.eof = true; return -1; } return h.text.charCodeAt(h.at++); }); }
    case '$fgets': {
      const t = C.target(args[0], sc), x = num(C, args[1], sc);
      return int((f) => {
        const h = C.io.fd.get(x(f) >>> 0), most = t.w >> 3;
        if (!h?.text || h.at >= h.text.length) { if (h) h.eof = true; return 0; }
        const nl = h.text.indexOf('\n', h.at), s = h.text.slice(h.at, Math.min(nl < 0 ? Infinity : nl + 1, h.at + most));
        h.at += s.length;
        t.at(f)(V.fromStr(s));
        return s.length;
      });
    }
    case '$ftell': { const x = num(C, args[0], sc); return int((f) => C.io.fd.get(x(f) >>> 0)?.at ?? -1); }
    case '$rewind': { const x = num(C, args[0], sc); return int((f) => { const h = C.io.fd.get(x(f) >>> 0); if (!h) return -1; h.at = 0; h.eof = false; return 0; }); }
    case '$fseek': { need(3); const x = num(C, args[0], sc), by = num(C, args[1], sc), how = num(C, args[2], sc); return int((f) => { const h = C.io.fd.get(x(f) >>> 0); if (!h?.text) return -1; h.at = Math.max(0, by(f) + [0, h.at, h.text.length][how(f)]); h.eof = false; return 0; }); }
    case '$ungetc': { need(2); const c = num(C, args[0], sc), x = num(C, args[1], sc); return int((f) => { const h = C.io.fd.get(x(f) >>> 0); if (!h?.text) return -1; h.text = h.text.slice(0, h.at) + String.fromCharCode(c(f) & 255) + h.text.slice(h.at); h.eof = false; return c(f); }); }
    case '$ferror': { const x = num(C, args[0], sc), t = args[1] ? C.target(args[1], sc) : null; return int((f) => { const ok = C.io.fd.has(x(f) >>> 0); t?.at(f)(V.cut(V.fromStr(ok ? '' : 'Bad file descriptor'), t.w)); return ok ? 0 : 9; }); }
    case '$fscanf': { const x = num(C, args[0], sc); return int(scan(C, args, sc, (f) => { const h = C.io.fd.get(x(f) >>> 0); if (!h?.text) return null; if (h.at >= h.text.length) { h.eof = true; return null; } return { text: h.text, at: h.at, done: (p) => { h.at = p; if (p >= h.text.length) h.eof = true; } }; })); }
    case '$sscanf': { const t = text(C, args[0], sc); return int(scan(C, args, sc, (f) => ({ text: t(f), at: 0 }))); }
    default:
      if (TASKS.has(name)) return C.fail(`${name} doesn't give back a value, so it can't be part of an expression.`, e);
      return C.fail(`${name} isn't something this simulator knows.`, e);
  }
}

// ---------------------------------------------------------------- on a line of their own
const TASKS = new Set(['$display', '$write', '$monitor', '$strobe', '$finish', '$stop', '$readmemh', '$readmemb', '$dumpfile', '$dumpvars', '$fclose', '$timeformat']);
const RADIX = { '': 'd', b: 'b', o: 'o', h: 'h' };
const CLOCKS = /^\$(time|stime|realtime)$/;

export function sysTask(C, s, sc) {
  const { name, args } = s, { k } = C;
  const print = /^\$(f?)(display|write|strobe|monitor)([boh]?)$/.exec(name);
  if (print) {
    const [, file, kind, r] = print, end = kind === 'write' ? '' : '\n';
    const fd = file ? num(C, args[0], sc) : null, rest = file ? args.slice(1) : args;
    const say = file ? (f, t) => writeTo(C, fd(f), t) : (f, t) => C.print(t, null, s.line);
    let make, deps;
    if (kind === 'monitor') {
      const shown = rest.filter((e) => e && !(e.k === 'sys' && CLOCKS.test(e.name)));
      deps = shown.map((e) => C.self(e, sc)); // time moving on isn't a change worth printing
    }
    make = formatter(C, rest, sc, RADIX[r]);
    if (kind === 'display' || kind === 'write') return (f) => say(f, make(f) + end);
    if (kind === 'strobe') return (f) => k.late.push(() => say(f, make(f) + end));
    return (f) => {
      let last = null;
      const look = () => {
        if (!file && !C.monitorOn) return;
        const now = deps.map((d) => { const v = d.ev(f); return typeof v === 'number' ? v : `${v.a},${v.b}`; }).join('|');
        if (now === last) return;
        last = now;
        say(f, make(f) + end);
      };
      if (file) { C.fmonitors.push(look); } else { C.monitorOn = true; C.monitorLook = look; C.monitorAgain = () => { last = null; }; }
      k.monitor = () => { C.monitorLook?.(); for (const m of C.fmonitors) m(); };
    };
  }
  switch (name) {
    case '$finish': { const code = args[0] ? num(C, args[0], sc) : null; return (f) => { code?.(f); throw new Finish(s.line); }; }
    case '$stop': return () => { C.stopLine = s.line; throw new Finish(s.line); };
    case '$monitoron': return () => { C.monitorOn = true; C.monitorAgain?.(); };
    case '$monitoroff': return () => { C.monitorOn = false; };
    case '$error': case '$warning': case '$info': case '$fatal': {
      const level = name.slice(1), rest = name === '$fatal' && args[0] && args[0].k !== 'str' ? args.slice(1) : args, make = formatter(C, rest, sc);
      return (f) => { C.print(`${level.toUpperCase()}: ${make(f)}\n`, level, s.line); if (level === 'fatal') throw new Finish(s.line); };
    }
    case '$timeformat': {
      if (!args.length) return () => { C.timeformat = { unit: C.prec, digits: 0, suffix: '', width: 20 }; };
      const [u, d, , w] = args.map((e, i) => (i === 2 ? null : num(C, e, sc))), t = args[2] ? text(C, args[2], sc) : () => '';
      return (f) => { C.timeformat = { unit: u(f), digits: d?.(f) ?? 0, suffix: t(f), width: w?.(f) ?? 20 }; };
    }
    case '$printtimescale': {
      let at = sc.module;
      if (args[0]) for (let up = sc; up; up = up.up) { const d = up.names.get(args[0].path[0].name); if (d?.scope) { at = args[0].path.slice(1).reduce((x, p) => x?.names.get(p.name)?.scope, d.scope); break; } }
      if (!at) C.fail(`There's no module copy called ${exprText(args[0])}.`, s);
      const t = (n) => { const u = Math.ceil(n / 3) * 3; return `${10 ** (n - u + (n > u - 1 ? 0 : 3))}${{ 0: 's', '-3': 'ms', '-6': 'us', '-9': 'ns', '-12': 'ps', '-15': 'fs' }[n > u - 1 ? u : u - 3]}`; };
      return () => C.print(`Time scale of (${at.path}) is ${t(at.ts.unit)} / ${t(at.ts.prec)}\n`);
    }
    case '$writememh': case '$writememb': return saveMem(C, name === '$writememh', args, sc, s);
    case '$readmemh': case '$readmemb': return loadMem(C, name === '$readmemh', args, sc, s);
    case '$dumpfile': case '$dumpvars': case '$dumpon': case '$dumpoff': case '$dumpall': case '$dumpflush': case '$dumplimit': return () => { C.dumped = true; };
    case '$fclose': { const x = num(C, args[0], sc); return (f) => { const fd = x(f) >>> 0; C.io.fd.delete(fd); for (const [bit] of C.io.mcd) if (fd < 0x80000000 && fd & (1 << bit)) C.io.mcd.delete(bit); }; }
    case '$fflush': return () => {};
    case '$sformat': case '$swrite': case '$swriteb': case '$swriteh': case '$swriteo': {
      const t = C.target(args[0], sc), make = formatter(C, args.slice(1), sc, RADIX[name.slice(7)] ?? 'd');
      return (f) => t.at(f)(V.cut(V.fromStr(make(f)), t.w));
    }
    default: {
      const fn = sysFunction(C, s, sc); // $fgets(...); with the answer thrown away
      return (f) => { fn.ev(f); };
    }
  }
}
export { Sig };
