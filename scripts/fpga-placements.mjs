// Builds the designs the FPGA lessons draw, with the same Yosys and nextpnr the site runs, and saves where everything landed.
//   npm run fpga:placements            all of them (the computer takes about half a minute)
//   npm run fpga:placements -- wink    just one
import { mkdirSync, writeFileSync } from 'node:fs';
import { runYosys, elaborate } from '../src/sim/index.js';
import { runBoardTool } from '../src/fpga/engines.js';
import { BOARDS } from '../src/fpga/boards.js';
import { autoMap, makeWrapper } from '../src/fpga/wrap.js';
import { pack, readPlacement } from '../src/fpga/floorplan.js';
import { BLINK, BLINK_PINS, WINK, WINK_PINS } from '../src/data/fpga-designs.js';
import { boardFiles } from '../tests/capstones/load.js';

const board = BOARDS.icebreaker;

/** Verilog in, nextpnr's own files out. */
export async function place({ files, top, pins, seed = 1 }) {
  const names = Object.keys(files).filter((f) => /\.s?v$/.test(f));
  const y = await runYosys({ files, script: `read_verilog -sv ${names.join(' ')}; synth_ice40 -top ${top} -json d.json` });
  if (!y.ok) throw new Error(y.log.slice(-800));
  const p = await runBoardTool('ice40', 'nextpnr-ice40',
    [...board.pnr, '--json', 'd.json', '--pcf', 'd.pcf', '--asc', 'd.asc', '--write', 'd.pnr.json', '--report', 'd.report.json', '--freq', '12', '--timing-allow-fail', '--seed', String(seed)],
    { 'd.json': y.files['d.json'], 'd.pcf': pins });
  if (!p.ok) throw new Error(p.log.slice(-800));
  const text = (f) => (typeof p.files[f] === 'string' ? p.files[f] : new TextDecoder().decode(p.files[f]));
  return { pnr: text('d.pnr.json'), report: text('d.report.json'), asc: text('d.asc'), log: p.log };
}

/** One tile's switches from a .asc file, a string of 0s and 1s per row. */
export function tileBits(asc, x, y) {
  const lines = asc.split('\n'), at = lines.findIndex((l) => l === `.logic_tile ${x} ${y}`);
  return at < 0 ? null : lines.slice(at + 1, at + 17);
}

/** wink, down to the bits of its two tiles. */
export async function wink() {
  const r = await place({ files: { 'wink.v': WINK }, top: 'wink', pins: WINK_PINS });
  const plan = readPlacement(r.pnr, r.report, 'ice40');
  const tiles = [...new Set(plan.cells.map((c) => `${c.x},${c.y}`))].sort();
  const all = r.asc.split('\n').filter((l) => /^[01]+$/.test(l)).join('');
  return { ...pack(plan, { nets: true }), bits: Object.fromEntries(tiles.map((t) => [t, tileBits(r.asc, ...t.split(',').map(Number))])), total: all.length, ones: all.split('1').length - 1 };
}
export async function blink() {
  const r = await place({ files: { 'blink.v': BLINK }, top: 'blink', pins: BLINK_PINS });
  return pack(readPlacement(r.pnr, r.report, 'ice40'), { nets: true });
}
/** A finished capstone, in the wrapper the board page puts round it. */
async function capstone(slug) {
  const { files, top } = boardFiles(slug), el = await elaborate({ files, top });
  const w = makeWrapper({ ports: el.ports, top: el.top, board, map: autoMap(el.ports, board, 'serial'), clockMode: 'serial' });
  const r = await place({ files: { ...files, ...w.files }, top: w.top, pins: w.files[w.constraints] });
  return pack(readPlacement(r.pnr, r.report, 'ice40'));
}

const JOBS = {
  wink,
  blink,
  console: () => capstone('serial-console'),
  computer: () => capstone('riscv-soc'),
};
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const dir = new URL('../src/data/placements/', import.meta.url), only = process.argv.slice(2);
  mkdirSync(dir, { recursive: true });
  for (const [name, job] of Object.entries(JOBS)) {
    if (only.length && !only.includes(name)) continue;
    const text = JSON.stringify(await job());
    writeFileSync(new URL(`${name}.json`, dir), `${text}\n`);
    console.log(name, `${(text.length / 1000).toFixed(1)} kB`);
  }
}
