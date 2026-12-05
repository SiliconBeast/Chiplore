// Main-thread side of the in-browser cocotb runner.
//   run(design, code)  -> Promise<{ tests } | { error }>
//   warm()             -> start downloading Python early (on first focus)
// One shared worker per page. If a test hangs, the worker is thrown away.

let worker = null;
let seq = 0;
const waiting = new Map();
const BASE = new URL(import.meta.env.BASE_URL, location.href).href;
const LIMIT_MS = 12000;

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
    for (const w of waiting.values()) { clearTimeout(w.timer); w.reject(new Error(e.message || 'The Python worker failed to start.')); }
    waiting.clear();
    worker = null;
  };
  return worker;
}

function send(msg, { onStatus, limit } = {}) {
  const w = worker ?? spawn();
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const entry = { resolve, reject, onStatus, timer: 0 };
    waiting.set(id, entry);
    w.postMessage({ ...msg, id, base: BASE });
    if (limit) {
      // Downloading Python doesn't count against the time limit.
      entry.onStatus = (s) => {
        onStatus?.(s);
        if (s === 'running') {
          entry.timer = setTimeout(() => {
            waiting.delete(id);
            worker?.terminate();
            worker = null;
            resolve({ hung: true });
          }, limit);
        }
      };
    }
  });
}

export const warm = () => send({ type: 'warm' }).catch(() => {});
export const run = (design, code, onStatus) => send({ type: 'run', design, code }, { onStatus, limit: LIMIT_MS });
