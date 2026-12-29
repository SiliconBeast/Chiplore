// One worker for the whole page. A run that takes too long is stopped by ending the worker.
const LIMIT_MS = 12000;
let worker = null, next = 1;
const waiting = new Map();

function start() {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => { const w = waiting.get(data.id); if (!w) return; waiting.delete(data.id); clearTimeout(w.timer); w.ok(data.out); };
  worker.onerror = (e) => stop(e.message || 'The simulator could not start.');
}
function stop(message) {
  worker?.terminate();
  worker = null;
  for (const { ok, timer } of waiting.values()) { clearTimeout(timer); ok({ ok: false, error: { message, line: null }, log: [], warnings: [], signals: [], blocks: [], tops: [], story: null, time: 0 }); }
  waiting.clear();
}
const ask = (msg) => new Promise((ok) => {
  if (!worker) start();
  const id = next++;
  const timer = setTimeout(() => stop('This ran for 12 seconds without finishing, so it was stopped. Look for a loop that never ends, or a test with no $finish.'), LIMIT_MS);
  waiting.set(id, { ok, timer });
  worker.postMessage({ id, ...msg });
});

/** Run a lab's code: runVerilog()'s answer, plus `checks` when the lab has a goal. */
export const run = (code, lab) => ask({ kind: 'run', code, lab });
/** Only look for mistakes. */
export const check = (code) => ask({ kind: 'check', code });
