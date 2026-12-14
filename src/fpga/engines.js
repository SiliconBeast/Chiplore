// Place-and-route and bitstream packing, run off the main thread.
//
// Synthesis goes through the site's one Yosys (src/sim/yosys.js). Everything
// after it lives here: nextpnr + icepack for iCE40, nextpnr + gowin_pack for
// Gowin. gowin_pack is Python (Apycula), so it runs in the Pyodide the cocotb
// course already self-hosts, with numpy and msgspec wheels we serve ourselves.
//
// Like Yosys, the engines are self-hosted under /engines/ (scripts/copy-engines.mjs)
// and only downloaded the first time someone presses Build.

const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof window === 'undefined';

/** Files an engine needs from the network, for the "first time only" message. */
export const ENGINE_SIZES = { ice40: 72e6, gowin: 30e6 };

let worker = null;
let seq = 0;
const pending = new Map();

function base() {
  return new URL((import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/'), location.href).href;
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./fpga.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data;
    const p = pending.get(m.id);
    if (!p) return;
    if (m.type === 'progress') { p.onProgress?.(m); return; }
    pending.delete(m.id);
    if (m.type === 'fatal') p.reject(new Error(m.message));
    else p.resolve(m);
  };
  worker.onerror = (e) => {
    for (const p of pending.values()) p.reject(new Error(`The board tools couldn't start: ${e.message ?? 'worker error'}`));
    pending.clear();
    worker = null;
  };
  return worker;
}

// ---- Node (tests, scripts): straight from node_modules, no trimming.
const nodeRoot = () => new URL('../../', import.meta.url);
async function nodeCommand(engine, cmd) {
  // Variable specifiers keep bundlers from pulling these into the client build.
  const pkg = ['@yowasp', engine === 'ice40' ? 'nextpnr-ice40' : 'nextpnr-himbaechel-gowin'].join('/');
  const mod = await import(/* @vite-ignore */ pkg);
  return mod.commands[cmd];
}
async function nodePyodide() {
  const { loadPyodide } = await import(/* @vite-ignore */ ['py', 'odide'].join(''));
  const wheels = new URL('vendor/pyodide-wheels/', nodeRoot()).pathname;
  return withLocalWheels(loadPyodide, (f) => `${wheels}${f}`);
}

/**
 * Wrap Pyodide's loader so Apycula's install never reaches PyPI: the packages it
 * needs come from our own server, and its optional "fastcrc" speed-up (not built
 * for Pyodide) is skipped. Apycula falls back to a pure-Python CRC.
 */
export const WHEELS = [
  'micropip-0.11.1-py3-none-any.whl',
  'numpy-2.4.6-cp314-cp314-pyemscripten_2026_0_wasm32.whl',
  'msgspec-0.20.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl',
];
export function withLocalWheels(loadPyodide, wheelURL, extra = {}) {
  return async (opts) => {
    const py = await loadPyodide({ ...opts, ...extra });
    const load = py.loadPackage.bind(py);
    py.loadPackage = async (_names, o) => {
      await load(WHEELS.map(wheelURL), { ...o, messageCallback: () => {} });
      await py.runPythonAsync([
        'import micropip',
        '_install = micropip.install',
        'async def _no_deps(*a, **k):',
        '    k["deps"] = False',
        '    return await _install(*a, **k)',
        'micropip.install = _no_deps',
      ].join('\n'));
    };
    return py;
  };
}

async function runInNode(engine, cmd, args, files) {
  const run = await nodeCommand(engine, cmd);
  let log = '';
  const dec = new TextDecoder();
  const sink = (b) => { if (b) log += dec.decode(b, { stream: true }); };
  const opts = { stdout: sink, stderr: sink, fetchProgress: () => {} };
  if (cmd === 'gowin_pack') opts.loadPyodide = await nodePyodide();
  try {
    const out = await run(args, files, opts);
    return { code: 0, files: out, log };
  } catch (e) {
    if (e && typeof e.code === 'number') return { code: e.code, files: e.files ?? {}, log };
    throw e;
  }
}

/**
 * Run one board tool over in-memory files.
 * @param {'ice40'|'gowin'} engine
 * @param {string} cmd  nextpnr-ice40 | icepack | nextpnr-himbaechel-gowin | gowin_pack
 * @returns {Promise<{ ok: boolean, code: number, files: Record<string, Uint8Array|string>, log: string }>}
 */
export async function runBoardTool(engine, cmd, args, files, { onProgress } = {}) {
  let res;
  if (isNode) res = await runInNode(engine, cmd, args, files);
  else {
    const id = ++seq;
    res = await new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject, onProgress });
      getWorker().postMessage({ id, base: base(), engine, cmd, args, files });
    });
  }
  const out = {};
  for (const [k, v] of Object.entries(res.files ?? {})) if (files[k] === undefined && (typeof v === 'string' || v instanceof Uint8Array)) out[k] = v;
  return { ok: res.code === 0, code: res.code, files: out, log: res.log ?? '' };
}
