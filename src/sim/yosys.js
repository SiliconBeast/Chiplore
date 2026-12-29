// One Yosys for the whole site. In the browser it runs in a Web Worker so the
// page never freezes; in Node (tests, build scripts) it runs in-process.
//
//   const { ok, files, log, diagnostics } = await runYosys({
//     files: { 'design.v': src },
//     script: 'read_verilog -sv design.v; synth -top m; write_json out.json',
//   });
//
// The WASM (~80 MB, cached by the browser after the first visit) is self-hosted
// under /engines/yosys/, copied from node_modules by scripts/copy-engines.mjs.

import { parseDiagnostics, stripAnsi } from './diagnostics.js';

const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof window === 'undefined';

let worker = null;
let seq = 0;
const pending = new Map();
const progressListeners = new Set();
let loadState = { loaded: false, done: 0, total: 0 };

/** Subscribe to the first-load download progress: ({ loaded, done, total }) => void. Returns unsubscribe. */
export function onYosysProgress(fn) {
  progressListeners.add(fn);
  fn(loadState);
  return () => progressListeners.delete(fn);
}

function emit(state) {
  loadState = state;
  for (const fn of progressListeners) fn(state);
}

/** Where the browser loads Yosys from. Override with window.CHIPLORE_YOSYS_URL if you host it elsewhere. */
export function yosysURL() {
  if (typeof window !== 'undefined' && window.CHIPLORE_YOSYS_URL) return window.CHIPLORE_YOSYS_URL;
  const base = (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');
  return new URL(`${base}engines/yosys/bundle.js`, location.href).href;
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./yosys.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress') { emit({ loaded: false, done: m.done, total: m.total }); return; }
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    if (!loadState.loaded) emit({ loaded: true, done: loadState.total, total: loadState.total });
    if (m.type === 'fatal') p.reject(new Error(m.message));
    else p.resolve(m);
  };
  worker.onerror = (e) => {
    for (const p of pending.values()) p.reject(new Error(`Yosys couldn't start: ${e.message ?? 'worker error'}`));
    pending.clear();
    worker = null;
  };
  return worker;
}

/** Give up on whatever is running. A solver can't be interrupted, so its worker goes and the next call starts a new one. */
export function stopYosys() {
  worker?.terminate();
  worker = null;
  for (const p of pending.values()) p.reject(Object.assign(new Error('Stopped.'), { code: 'stopped' }));
  pending.clear();
}

let nodeQueue = Promise.resolve();
async function runInNode(files, args) {
  // A variable specifier keeps bundlers from copying the 80 MB WASM into the client build.
  const pkg = '@yowasp/yosys';
  const { runYosys: run } = await import(/* @vite-ignore */ pkg);
  let log = '';
  const dec = new TextDecoder();
  const sink = (b) => { if (b) log += dec.decode(b, { stream: true }); };
  try {
    const out = await run(args, files, { stdout: sink, stderr: sink, fetchProgress: () => {} });
    return { code: 0, files: out, log };
  } catch (e) {
    if (e && typeof e.code === 'number') return { code: e.code, files: e.files ?? {}, log };
    throw e;
  }
}

/**
 * Run a Yosys script over in-memory files.
 * @param {{ files: Record<string,string>, script: string, quiet?: boolean }} req
 * @returns {Promise<{ ok: boolean, files: Record<string,string>, log: string, diagnostics: object[] }>}
 */
export async function runYosys({ files, script, quiet = true }) {
  const args = [...(quiet ? ['-q'] : []), '-p', script];
  let res;
  if (isNode) {
    const job = nodeQueue.then(() => runInNode(files, args));
    nodeQueue = job.catch(() => {});
    res = await job;
  } else {
    const id = ++seq;
    const w = getWorker();
    res = await new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      w.postMessage({ id, url: yosysURL(), files, args });
    });
  }
  const outFiles = {};
  for (const [k, v] of Object.entries(res.files ?? {})) {
    if (files[k] === v) continue;
    if (typeof v === 'string') outFiles[k] = v;
    else if (v instanceof Uint8Array) outFiles[k] = new TextDecoder().decode(v);
    // Directories (objects) are left out: nothing we run writes into them.
  }
  const log = stripAnsi(res.log);
  const diagnostics = parseDiagnostics(log, files);
  const ok = res.code === 0 && !diagnostics.some((d) => d.severity === 'error');
  return { ok, files: outFiles, log, diagnostics };
}

/** Start downloading Yosys early (e.g. when an editor scrolls into view). */
export function preloadYosys() {
  if (isNode) return Promise.resolve();
  return runYosys({ files: {}, script: 'help -h' }).catch(() => {});
}
