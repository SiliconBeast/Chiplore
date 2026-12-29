// Verilog, run in the page: testbenches, delays, x and z, tasks, generate, the lot.
//
//   const r = runVerilog(code, { record: true });
//   r.ok, r.log, r.signals, r.waves, r.story, r.error
//
// docs/verilog-course.md says what runs, how it's tested against Icarus Verilog, and what's
// missing. The synthesis side (schematics, cell counts) is Yosys, in src/sim/.
import { parse } from './parse.js';
import { VlogError } from './lex.js';
import { Design } from './elab.js';
import * as V from './value.js';

const problem = (e, src) => ({ message: e.message, line: e.line ?? null, col: e.col ?? null, file: e.file ?? null, source: e.line ? (src.split('\n')[e.line - 1] ?? '').trim() : '', runaway: !!e.runaway });

/** Read and build a design without running it: { ok, design } or { ok: false, error }. */
export function buildVerilog(code, opts = {}) {
  try {
    const src = parse(code, { file: opts.file, files: opts.files, defines: opts.defines });
    return { ok: true, design: new Design(src, opts).build() };
  } catch (e) {
    if (!(e instanceof VlogError) && !(e instanceof RangeError)) throw e;
    return { ok: false, error: e instanceof RangeError ? { message: 'This design nests too deeply to build here.', line: null } : problem(e, code) };
  }
}

/**
 * Build a design and run it to $finish, to the end of its events, or to maxTime.
 * @param {string} code
 * @param {{ record?: boolean | number, maxTime?: number, maxSteps?: number, seed?: number, files?: Record<string, string>, plusargs?: string[], top?: string, file?: string, defines?: Record<string, string> }} [opts]
 *   record: keep a story of what ran, for the step-through view (a number caps its length).
 */
export function runVerilog(code, opts = {}) {
  const story = opts.record ? Object.assign([], { limit: opts.record === true ? 4000 : opts.record }) : null;
  const built = buildVerilog(code, { maxTime: 1e9, ...opts, record: story });
  if (!built.ok) return { ok: false, error: built.error, log: [], warnings: [], signals: [], blocks: [], tops: [], story: null, time: 0 };
  const d = built.design, { k } = d;
  let error = null;
  try { d.run(); } catch (e) {
    if (!(e instanceof VlogError) && !(e instanceof RangeError)) throw e;
    if (d.line) { d.log.push(d.line); d.line = null; }
    error = e instanceof RangeError ? { message: 'Something here calls itself too many times.', line: k.cur?.line ?? null } : problem(e, code);
  }
  return {
    ok: !error,
    error,
    log: d.log,
    warnings: d.warnings,
    stopped: k.stopped ?? 'idle',      // 'finish', 'limit', or 'idle': nothing left to happen
    line: k.finishLine ?? null,
    time: k.now,
    unit: d.prec,                      // one tick is 10^unit seconds
    signals: d.traced.map(({ name, short, scope, sig, d: x }) => ({ name, short, scope: scope.path, width: x.w, signed: !!x.signed, real: !!x.real, msb: x.msb, lsb: x.lsb, kind: x.net ? 'net' : 'var', dir: x.dir ?? null, line: x.at?.line ?? null, tag: sig.tag, off: x.off, at: changes(sig, x) })),
    blocks: d.procs.map(({ info }, i) => ({ id: i, kind: info.kind, line: info.line, scope: info.scope })),
    tops: d.tops.map((t) => ({ name: t.name, unit: t.ts.unit })),
    files: Object.fromEntries(d.io.written),
    story,
  };
}

/** [[time, '01xz'], ...] for one name, which may be a stretch of a wider wire. */
function changes(sig, x) {
  const out = [];
  for (const [t, a, b] of sig.hist ?? []) {
    const v = x.real ? String(a) : V.toBin({ a: (a >> BigInt(x.off)) & V.mask(x.w), b: (b >> BigInt(x.off)) & V.mask(x.w) }, x.w);
    if (!out.length || out.at(-1)[1] !== v) out.push([t, v]);
  }
  const start = x.real ? '0' : (x.net ? 'z' : 'x').repeat(x.w);
  if (!out.length || out[0][0] > 0) out.unshift([0, start]);
  return out;
}

export { VlogError };
