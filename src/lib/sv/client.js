// Main-thread side of the SystemVerilog runner.
//   run({ code, file, designs | duts + verilog, seed }, onStatus) -> Promise<{ check, runs } | { hung: true }>
// One shared worker per page; thrown away if a run goes over the time limit.

let worker = null;
let seq = 0;
const waiting = new Map();
const BASE = new URL(import.meta.env.BASE_URL, location.href).href;
const LIMIT_MS = 15000;

function spawn() {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    const w = waiting.get(data.id);
    if (!w) return;
    if (data.type === 'status') return w.onStatus?.(data.text);
    waiting.delete(data.id);
    clearTimeout(w.timer);
    if (data.type === 'crash') w.reject(new Error(data.message));
    else w.resolve(data.result ?? true);
  };
  worker.onerror = (e) => {
    for (const w of waiting.values()) { clearTimeout(w.timer); w.reject(new Error(e.message || 'The simulator failed to start.')); }
    waiting.clear();
    worker = null;
  };
  return worker;
}

function send(msg, onStatus) {
  const w = worker ?? spawn();
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const entry = { resolve, reject, timer: 0 };
    entry.onStatus = (s) => {
      onStatus?.(s);
      if (s === 'running' && msg.type === 'run') {
        entry.timer = setTimeout(() => { waiting.delete(id); worker?.terminate(); worker = null; resolve({ hung: true }); }, LIMIT_MS);
      }
    };
    waiting.set(id, entry);
    w.postMessage({ ...msg, id, base: BASE });
  });
}

export const warm = () => send({ type: 'warm' }).catch(() => {});
export const run = (opts, onStatus) => send({ type: 'run', ...opts }, onStatus);
