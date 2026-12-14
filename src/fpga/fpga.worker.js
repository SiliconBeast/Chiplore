// Web Worker that owns nextpnr, icepack and gowin_pack. Messages:
//   in:  { id, base, engine, cmd, args, files }
//   out: { type: 'progress', id, done, total } | { type: 'result', id, code, files, log } | { type: 'fatal', id, message }
import { withLocalWheels } from './engines.js';

const mods = {};
const load = (url) => (mods[url] ??= import(/* @vite-ignore */ url));

self.onmessage = async (e) => {
  const { id, base, engine, cmd, args, files } = e.data;
  let log = '';
  const dec = new TextDecoder();
  const sink = (b) => { if (b) log += dec.decode(b, { stream: true }); };
  const dir = engine === 'ice40' ? 'nextpnr-ice40' : 'nextpnr-gowin';
  try {
    const mod = await load(`${base}engines/${dir}/bundle.js`);
    const opts = {
      stdout: sink,
      stderr: sink,
      fetchProgress: ({ doneLength, totalLength }) => self.postMessage({ type: 'progress', id, done: doneLength, total: totalLength }),
    };
    if (cmd === 'gowin_pack') {
      const { loadPyodide } = await load(`${base}pyodide/pyodide.mjs`);
      opts.loadPyodide = withLocalWheels(loadPyodide, (f) => `${base}engines/nextpnr-gowin/wheels/${f}`, { indexURL: `${base}pyodide/` });
    }
    try {
      const out = await mod.commands[cmd](args, files, opts);
      self.postMessage({ type: 'result', id, code: 0, files: out, log });
    } catch (err) {
      if (err && typeof err.code === 'number') self.postMessage({ type: 'result', id, code: err.code, files: err.files ?? {}, log });
      else throw err;
    }
  } catch (err) {
    self.postMessage({ type: 'fatal', id, message: String(err?.message ?? err) });
  }
};
