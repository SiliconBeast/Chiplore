// From a student's Verilog to a file a real FPGA can load, in four stages:
//
//   check ──► synthesize ──► place & route ──► pack
//   Yosys     Yosys            nextpnr            icepack / gowin_pack
//   (ports)   (LUTs + FFs)     (where + wires)    (the bitstream)
//
// Each stage reports what it did in words a student can follow, so the page
// can show the flow instead of a spinner.
//
//   const r = await buildForBoard({ files, top, board: BOARDS.icebreaker, clockMode: 'hz2' });
//   if (r.ok) download(r.bitstream, r.board.bitstream.file);
import { elaborate, runYosys } from '../sim/index.js';
import { makeWrapper, autoMap } from './wrap.js';
import { runBoardTool } from './engines.js';
import { readPlacement, summary } from './floorplan.js';

export const STAGES = [
  { id: 'check', label: 'Check', tool: 'Yosys' },
  { id: 'synth', label: 'Synthesize', tool: 'Yosys' },
  { id: 'pnr', label: 'Place and route', tool: 'nextpnr' },
  { id: 'pack', label: 'Pack', tool: 'icepack / gowin_pack' },
];

function quote(name) {
  if (!/^[\w./-]+$/.test(name)) throw new Error(`File names may only use letters, digits and . _ - / ("${name}").`);
  return name;
}

/** Count LUTs, flip-flops and carry cells in Yosys's `stat` output. */
export function countCells(stat) {
  const c = { lut: 0, ff: 0, carry: 0, other: 0 };
  for (const m of stat.matchAll(/^\s+(\d+)\s+(\$?[A-Za-z_][\w$]*)\s*$/gm)) {
    const [n, type] = [+m[1], m[2]];
    if (/^(wires?|wire|bits|ports?|cells|memories|processes)$/.test(type)) continue;
    if (/LUT/.test(type)) c.lut += n;
    else if (/DFF/.test(type)) c.ff += n;
    else if (/CARRY|ALU/.test(type)) c.carry += n;
    else c.other += n;
  }
  return c;
}

/** Pull utilisation and timing out of nextpnr's log. */
export function readReport(log, board) {
  const used = (name) => {
    const m = log.match(new RegExp(`${name}:\\s+(\\d+)\\s*/\\s*(\\d+)`));
    return m ? { used: +m[1], total: +m[2] } : null;
  };
  const lut = used(board.capacity.lutName);
  const ff = board.family === 'ice40' ? null : used('DFF');
  // The last "Max frequency" line per clock is the post-route figure.
  const clocks = {};
  for (const m of log.matchAll(/Max frequency for clock '([^']+)':\s*([\d.]+) MHz \((PASS|FAIL) at ([\d.]+) MHz\)/g)) {
    clocks[m[1]] = { mhz: +m[2], pass: m[3] === 'PASS', target: +m[4] };
  }
  const list = Object.entries(clocks).map(([name, c]) => ({ name, ...c }));
  const slowest = list.reduce((a, c) => (!a || c.mhz < a.mhz ? c : a), null);
  return { lut, ff, clocks: list, fmax: slowest?.mhz ?? null, timingOk: list.every((c) => c.pass) };
}

/**
 * @param {object} o
 * @param {Record<string,string>} o.files  the student's Verilog, { 'name.v': source }
 * @param {string} [o.top]                 their top module
 * @param {object} o.board                 an entry of BOARDS
 * @param {object} [o.map]                 port → bits mapping (autoMap's shape); autoMap if omitted
 * @param {string} [o.clockMode]           an id from clockModes(board)
 * @param {(ev: object) => void} [o.onStage]  { stage, state: 'run'|'done'|'fail', detail?, progress? }
 */
export async function buildForBoard({ files, top, board, map, clockMode = 'board', onStage = () => {} }) {
  const result = { ok: false, board, stages: {}, warnings: [], errors: [], logs: {}, files: {}, bitstream: null, report: null, placement: null, ports: [] };
  const stage = (id, state, extra = {}) => { result.stages[id] = { state, ...extra }; onStage({ stage: id, state, ...extra }); };
  const fail = (id, message, log) => { result.errors.push(message); if (log) result.logs[id] = log; stage(id, 'fail', { detail: message }); return result; };

  // 1. Check: does it compile, and what ports does it have?
  stage('check', 'run');
  const el = await elaborate({ files, top });
  if (!el.ok) {
    const first = el.diagnostics.find((d) => d.severity === 'error');
    return fail('check', first ? `${first.file && Object.keys(files).length > 1 ? `${first.file}: ` : ''}${first.line ? `Line ${first.line}: ` : ''}${first.message}` : 'Your code did not compile.', el.log);
  }
  result.ports = el.ports;
  const wrap = makeWrapper({ ports: el.ports, top: el.top, board, map: map ?? autoMap(el.ports, board, clockMode), clockMode });
  if (!wrap.ok) return fail('check', wrap.errors.join(' '));
  result.warnings.push(...wrap.warnings);
  result.files = { ...files, ...wrap.files };
  stage('check', 'done', { detail: `${el.top}: ${el.ports.length} port${el.ports.length === 1 ? '' : 's'}, wrapped for the ${board.name}.` });

  // 2. Synthesize for this FPGA's cells: 4-input LUTs, carry chains, flip-flops.
  stage('synth', 'run');
  const names = Object.keys(result.files).filter((f) => f.endsWith('.v') || f.endsWith('.sv'));
  const synthCmd = board.family === 'ice40' ? 'synth_ice40' : 'synth_gowin';
  const y = await runYosys({
    files: result.files,
    script: `read_verilog -sv ${names.map(quote).join(' ')}; ${synthCmd} -top ${wrap.top} -json chiplore.json; tee -o stat.txt stat`,
  });
  if (!y.ok || !y.files['chiplore.json']) {
    const first = y.diagnostics.find((d) => d.severity === 'error');
    return fail('synth', first?.message ?? 'Synthesis stopped without saying why. The log has the details.', y.log);
  }
  result.logs.synth = y.files['stat.txt'] ?? y.log;
  const cells = countCells(y.files['stat.txt'] ?? '');
  result.cells = cells;
  const parts = [[cells.lut, 'lookup table'], [cells.ff, 'flip-flop'], [cells.carry, 'carry cell']]
    .filter(([n]) => n).map(([n, w]) => `${n.toLocaleString('en')} ${w}${n === 1 ? '' : 's'}`);
  stage('synth', 'done', { detail: parts.length ? `${parts.join(', ')}.` : 'Mapped to the FPGA\'s cells.' });

  // 3. Place and route: pick a spot for every cell, then find wires between them.
  stage('pnr', 'run');
  const mhz = String(board.clock.hz / 1e6);
  const onProgress = (p) => stage('pnr', 'run', { progress: p });
  let pnr;
  if (board.family === 'ice40') {
    pnr = await runBoardTool('ice40', 'nextpnr-ice40',
      [...board.pnr, '--json', 'chiplore.json', '--pcf', wrap.constraints, '--asc', 'chiplore.asc', '--write', 'chiplore.pnr.json', '--report', 'chiplore.report.json', '--freq', mhz, '--timing-allow-fail', '--seed', '1'],
      { 'chiplore.json': y.files['chiplore.json'], [wrap.constraints]: wrap.files[wrap.constraints] }, { onProgress });
  } else {
    pnr = await runBoardTool('gowin', 'nextpnr-himbaechel-gowin',
      [...board.pnr, '--json', 'chiplore.json', '--write', 'chiplore.pnr.json', '--report', 'chiplore.report.json', '--vopt', `cst=${wrap.constraints}`, '--freq', mhz, '--timing-allow-fail', '--seed', '1'],
      { 'chiplore.json': y.files['chiplore.json'], [wrap.constraints]: wrap.files[wrap.constraints] }, { onProgress });
  }
  result.logs.pnr = pnr.log;
  const routed = board.family === 'ice40' ? pnr.files['chiplore.asc'] : pnr.files['chiplore.pnr.json'];
  if (!pnr.ok || !routed) {
    const err = pnr.log.split('\n').find((l) => /^ERROR:/.test(l));
    return fail('pnr', err ? err.replace(/^ERROR:\s*/, '') : 'Place and route stopped. The log says why.', pnr.log);
  }
  const report = readReport(pnr.log, board);
  result.report = report;
  const fText = report.fmax ? `, fast enough for ${Math.floor(report.fmax)} MHz` : '';
  if (!report.timingOk) result.warnings.push(`The longest path through your logic is too slow for ${mhz} MHz (it manages ${report.fmax?.toFixed(1)} MHz). It may still work on a slow clock, but expect glitches at full speed. The timing course explains why.`);
  // Where everything went, for the map on the page. A design can be built without it, so it never stops a build.
  try { result.placement = readPlacement(pnr.files['chiplore.pnr.json'], pnr.files['chiplore.report.json'], board.family); } catch (e) { console.warn('No map for this build:', e); }
  // The map leaves out the cells nextpnr adds to make a constant 0 and 1, so count the same way here.
  const cellsUsed = result.placement ? summary(result.placement) : report.lut;
  const lutText = cellsUsed ? `${cellsUsed.used.toLocaleString('en')} of ${cellsUsed.total.toLocaleString('en')} logic cells` : 'placed';
  stage('pnr', 'done', { detail: `${lutText}${fText}.` });

  // 4. Pack: turn the placed-and-routed design into the bits the FPGA loads.
  stage('pack', 'run');
  const packed = board.family === 'ice40'
    ? await runBoardTool('ice40', 'icepack', ['chiplore.asc', board.bitstream.file], { 'chiplore.asc': routed })
    : await runBoardTool('gowin', 'gowin_pack', [...board.pack, '-o', board.bitstream.file, 'chiplore.pnr.json'], { 'chiplore.pnr.json': routed }, { onProgress: (p) => stage('pack', 'run', { progress: p }) });
  result.logs.pack = packed.log;
  let bits = packed.files[board.bitstream.file];
  if (!packed.ok || !bits) return fail('pack', 'Packing the bitstream failed. The log has the details.', packed.log);
  if (typeof bits === 'string') bits = new TextEncoder().encode(bits);
  result.bitstream = bits;
  stage('pack', 'done', { detail: `${bits.length.toLocaleString('en')} bytes, ready for the board.` });
  result.ok = true;
  return result;
}
