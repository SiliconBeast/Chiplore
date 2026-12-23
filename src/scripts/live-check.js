// Checks Verilog while you type. Our own quick checks run straight away; Yosys joins in
// once it's loaded. A pause in typing never starts the 85 MB download by itself.
import { explain, lint } from '../lib/judge/explain.js';
import { withoutRedefined } from '../lib/judge/index.js';
import { onYosysProgress } from '../sim/yosys.js';

let ready = false;
onYosysProgress((s) => { ready = s.loaded; });

// True of any design that isn't finished yet, so not worth saying until you press Run.
const UNFINISHED = /is never driven$/;

/**
 * @param {{ top: string, file?: string, library?: () => Record<string, string>, loose?: boolean }} o
 *   library: other files the design needs. loose: the module may have any name (the board page).
 * @returns {(code: string) => Promise<object[] | null>} for mountEditor's `check`
 */
export function verilogCheck({ top, file = `${top}.v`, library = () => ({}), loose = false }) {
  return async (code) => {
    const own = lint(code, loose ? {} : { top });
    if (!ready || own.some((n) => n.severity === 'error')) return own;
    const { elaborate } = await import('../sim/index.js');
    const r = await elaborate({ files: { [file]: code, ...withoutRedefined(library(), code) }, top: loose ? undefined : top });
    return [...own, ...explain(r.diagnostics.filter((d) => !d.file || d.file === file), code)].filter((n) => !UNFINISHED.test(n.title));
  };
}
