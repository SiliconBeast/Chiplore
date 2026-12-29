// The map of a design's states, computed where it can't freeze the page: Yosys turns the design
// into gates in its worker, then explore() runs in one of its own. In Node both run in place.
import { explore, gates } from './explore.js';

const node = typeof window === 'undefined';

/** explore(), off the main thread. */
export function walk(b, g, opts = {}) {
  if (node) return Promise.resolve(explore(b, g, opts));
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./explore.worker.js', import.meta.url), { type: 'module' });
    const end = (f, x) => { w.terminate(); f(x); };
    w.onmessage = (e) => end(resolve, e.data);
    w.onerror = (e) => end(reject, new Error(e.message || 'The map could not be drawn.'));
    const { props, regs, inputs, first } = b;
    w.postMessage({ b: { props, regs, inputs, first }, g, opts });
  });
}

/** Every state the rules can see, and which of them the design can get to. */
export const mapStates = async (b, opts) => walk(b, await gates(b), opts);
