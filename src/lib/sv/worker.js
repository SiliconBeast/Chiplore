// Web Worker: checks a SystemVerilog testbench with Verilator (WASM), then runs it in
// Chiplore's teaching simulator. Off the main thread so a stuck test can be killed.
import { runSV } from './sim.js';
import { svDesigns } from './designs.js';
import { lint } from './verilator.js';

let verilator = null;
let failed = null;

async function boot(base) {
  if (verilator || failed) return verilator;
  try {
    const mod = await import(/* @vite-ignore */ `${base}engines/verilator/index.mjs`);
    verilator = await mod.createVerilator({ wasmUrl: `${base}engines/verilator/verilator.wasm` });
  } catch (e) {
    failed = String(e?.message ?? e);
  }
  return verilator;
}

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    if (type === 'warm') { await boot(data.base); self.postMessage({ id, type: 'ready' }); return; }
    if (type !== 'run') return;
    const designs = data.designs.length ? data.designs : [null];
    const first = designs[0] && svDesigns[designs[0]];
    let check = { ok: true, diagnostics: [], skipped: false };
    if (!verilator && !failed) self.postMessage({ id, type: 'status', text: 'loading' });
    const v = await boot(data.base);
    if (v) {
      self.postMessage({ id, type: 'status', text: 'checking' });
      const files = { [data.file]: data.code + '\n' };
      if (first) files[`${first.top}.sv`] = first.verilog + '\n';
      check = await lint(v, files);
    } else check = { ok: true, diagnostics: [], skipped: failed };
    if (!check.ok) { self.postMessage({ id, type: 'result', result: { check, runs: [] } }); return; }
    self.postMessage({ id, type: 'status', text: 'running' });
    const runs = designs.map((d) => ({ design: d, result: runSV({ src: data.code, design: d ? svDesigns[d] : null, seed: data.seed ?? 1, file: data.file }) }));
    self.postMessage({ id, type: 'result', result: { check, runs } });
  } catch (err) {
    self.postMessage({ id, type: 'crash', message: String(err?.message ?? err) });
  }
};
