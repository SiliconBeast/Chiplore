// Web Worker: loads Pyodide once, then runs cocotb tests against a design model.
// It lives off the main thread so a runaway test can be stopped by killing it.
import { designs } from './models.js';

const sources = import.meta.glob('./py/cocotb/*.py', { query: '?raw', import: 'default', eager: true });
let py = null;

async function boot(base) {
  if (py) return py;
  const { loadPyodide } = await import(/* @vite-ignore */ `${base}pyodide/pyodide.mjs`);
  py = await loadPyodide({ indexURL: `${base}pyodide/` });
  py.FS.mkdirTree('/lib/cocotb');
  py.FS.mkdirTree('/work');
  for (const [path, text] of Object.entries(sources)) {
    py.FS.writeFile(`/lib/cocotb/${path.split('/').pop()}`, text);
  }
  py.runPython("import sys; sys.path.insert(0, '/lib'); sys.dont_write_bytecode = True");
  return py;
}

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    if (type === 'warm') {
      await boot(data.base);
      self.postMessage({ id, type: 'ready' });
      return;
    }
    if (type === 'run') {
      if (!py) self.postMessage({ id, type: 'status', text: 'loading' });
      await boot(data.base);
      self.postMessage({ id, type: 'status', text: 'running' });
      const d = designs[data.design];
      if (!d) throw new Error(`Unknown design "${data.design}".`);
      self.chiplore_backend = d.make();
      py.FS.writeFile('/work/test_dut.py', data.code);
      const t0 = performance.now();
      const out = py.runPython(`from cocotb._runner import run_file; run_file(${JSON.stringify(d.top)})`);
      const result = JSON.parse(out);
      result.wall = Math.round(performance.now() - t0);
      self.postMessage({ id, type: 'result', result });
    }
  } catch (err) {
    self.postMessage({ id, type: 'crash', message: String(err?.message ?? err) });
  }
};
