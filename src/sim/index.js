// Chiplore sim runtime: the one public entry point. Lessons, the Lab, the judge,
// explorables and the cocotb kernel all go through here. See docs/sim-runtime.md.
//
//   import { elaborate, simulate } from '../sim/index.js';
//   const r = await elaborate({ files: { 'dff.v': code }, top: 'dff' });
//   if (!r.ok) show(r.diagnostics);
//   const trace = simulate(r, { inputs: { d: [0, 1, 1, 0] } });

import { runYosys, onYosysProgress, preloadYosys } from './yosys.js';
import { ports, cellCounts, namedNets, topModule, parseSrc } from './netlist.js';
import { parseDiagnostics } from './diagnostics.js';

export { runYosys, onYosysProgress, preloadYosys };
export { ports, cellCounts, namedNets, topModule, parseSrc, parseDiagnostics };
export { Simulator, SimError, bitsToString, valueToBits } from './engine.js';
export { simulate, valueAt, diffTraces } from './run.js';
export { toVCD } from './vcd.js';

const SCRIPTS = {
  // Word-level cells that still look like the code: adders, muxes, registers.
  rtl: (top) => `${top}; proc; flatten; opt -nodffe -nosdff; memory; opt -nodffe -nosdff; opt_clean -purge; check`,
  // Like rtl, but lets Yosys fold enables and sync resets into the flops.
  opt: (top) => `${top}; proc; flatten; opt; memory; opt; opt_clean -purge; check`,
};

function quote(name) {
  if (!/^[\w./-]+$/.test(name)) throw new Error(`File names may only use letters, digits and . _ - / ("${name}").`);
  return name;
}

/**
 * Parse, elaborate and (optionally) synthesize Verilog / SystemVerilog with Yosys.
 * @param {object} req
 * @param {Record<string,string>} req.files  { 'name.v': source }
 * @param {string} [req.top]                 Top module; picked automatically if omitted.
 * @param {'rtl'|'opt'|'synth'} [req.mode]   Default 'rtl'. 'synth' gives single-bit gates ($_AND_, $_DFF_P_ ...).
 * @param {string[]} [req.defines]           Extra `-D` macros.
 * @returns {Promise<{ ok: boolean, netlist: object|null, top: string|null, log: string, diagnostics: object[], ports: object[] }>}
 */
export async function elaborate({ files, top, mode = 'rtl', defines = [] }) {
  const names = Object.keys(files ?? {});
  if (!names.length) return { ok: false, netlist: null, top: null, log: '', diagnostics: [{ severity: 'error', message: 'There is no code to run.' }], ports: [] };
  const read = `read_verilog -sv ${defines.map((d) => `-D${d}`).join(' ')} ${names.map(quote).join(' ')}`;
  const hier = top ? `hierarchy -check -top ${quote(top)}` : 'hierarchy -check -auto-top';
  const body = (SCRIPTS[mode] ?? SCRIPTS.rtl)(hier);
  const script = mode === 'synth'
    ? `${read}; ${top ? `synth -flatten -top ${quote(top)}` : 'synth -flatten -auto-top'}; opt_clean -purge; check; write_json out.json`
    : `${read}; ${body}; write_json out.json`;
  const res = await runYosys({ files, script });
  let netlist = null;
  if (res.files['out.json']) {
    try { netlist = JSON.parse(res.files['out.json']); } catch { /* fall through to error */ }
  }
  const ok = res.ok && !!netlist;
  if (!ok && !res.diagnostics.some((d) => d.severity === 'error')) {
    res.diagnostics.push({ severity: 'error', message: 'Yosys stopped without saying why. The full log is in the console tab.' });
  }
  let topName = null;
  let portList = [];
  if (netlist) {
    try { topName = topModule(netlist, top).name; portList = ports(netlist, topName); } catch { /* empty design */ }
  }
  return { ok, netlist, top: topName, log: res.log, diagnostics: res.diagnostics, ports: portList };
}
