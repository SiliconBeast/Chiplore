// The floorplan of "Your chip": which designs share the die, and where each one goes. Plain math, no drawing.
// Tested in tests/chip/. docs/your-chip.md explains the rules.
//
// Units: the die is 6 across, centred on 0. x goes right, z comes towards you. A rectangle is [x, z, w, d], where
// x and z are its back left corner.

export const DIE = 6;
/** Where blocks can go, and the strip in front of them that carries the name. */
export const CORE = [-2.5, -2.5, 5, 4.5];
export const PLATE = [-2.5, 2.1, 5, 0.4];
export const PADS = 16;
const ROOM = 0.07, GAP = 0.022;

/** Neighbours on the die, as nested rows and columns. A region that has no designs yet is left out, and the rest close up. */
const TREE = { col: [
  { row: ['riscv-cache', { col: ['riscv-pipeline', 'riscv-soc'] }, { col: ['riscv-cpu', 'riscv-c'] }] },
  { row: ['audio-filter', { col: ['async-fifo', 'cdc'] }, 'memory', { col: ['arbiters', 'fsm'] }, 'serial-console'] },
  { row: ['tiny-synth', { col: ['stepper', 'logic-analyzer'] }, { col: ['gym', 'prove'] }, 'combinational', 'sequential', { col: ['packet-sniffer', 'video'] }, 'life'] },
] };

/**
 * Every design gets some room, and a bigger one gets more, but not in proportion: the CPU's registers alone would
 * fill a fifth of the die. Capstone stages (big) get extra, because each is an evening's work.
 */
export const weight = ({ gates, big }) => (big ? 16 : 7) + Math.sqrt(gates);

const sum = (list, f) => list.reduce((a, b) => a + f(b), 0);
const leaves = (t) => (typeof t === 'string' ? [t] : (t.row ?? t.col).flatMap(leaves));

/** Cut a rectangle into pieces with areas in proportion to `sizes`, side by side along x (row) or z (col). */
function cut([x, z, w, d], sizes, row) {
  const all = sum(sizes, (s) => s);
  let at = 0;
  return sizes.map((s) => { const from = at; at += s / all; return row ? [x + from * w, z, (s / all) * w, d] : [x, z + from * d, w, (s / all) * d]; });
}

/** Squarified treemap (Bruls, Huizing, van Wijk): pieces with the areas asked for, each as close to square as it gets. */
function squares(rect, items) {
  const out = [];
  let left = [...items].sort((a, b) => b.weight - a.weight), box = rect;
  while (left.length) {
    const [x, z, w, d] = box, short = Math.min(w, d), scale = (w * d) / sum(left, (i) => i.weight);
    const worst = (n) => { const side = (sum(left.slice(0, n), (i) => i.weight) * scale) / short; return Math.max(...left.slice(0, n).map((i) => { const o = (i.weight * scale) / side; return Math.max(o / side, side / o); })); };
    let n = 1;
    while (n < left.length && worst(n + 1) <= worst(n)) n++;
    const strip = left.slice(0, n), side = (sum(strip, (i) => i.weight) * scale) / short, across = w >= d;
    cut(across ? [x, z, side, d] : [x, z, w, side], strip.map((i) => i.weight), !across).forEach((r, k) => out.push([strip[k], r]));
    box = across ? [x + side, z, w - side, d] : [x, z + side, w, d - side];
    left = left.slice(n);
  }
  return out;
}

const shrink = ([x, z, w, d], by) => [x + by, z + by, w - 2 * by, d - 2 * by];

/** Pad i of a side, by its middle. Sides: 0 back, 1 right, 2 front, 3 left. */
export function padAt(side, i) {
  const along = (i - (PADS - 1) / 2) * 0.32, out = 2.76;
  return [[along, -out], [out, along], [along, out], [-out, along]][side];
}

/**
 * @param {{ id: string, blocks: { id: string, gates: number, big?: boolean }[] }[]} regions
 * @returns regions with `rect`, `wires` ([{ side, pad, from: [x, z], to: [x, z] }]) and blocks with `rect`
 */
export function floorplan(regions) {
  const by = new Map(regions.map((r) => [r.id, r]));
  const lost = regions.filter((r) => !leaves(TREE).includes(r.id));
  if (lost.length) throw new Error(`No place on the die for ${lost.map((r) => r.id).join(', ')}. Add it to TREE in src/lib/chip/plan.js.`);
  const size = (t) => (typeof t === 'string' ? sum(by.get(t)?.blocks ?? [], weight) : sum(t.row ?? t.col, size));
  const out = [];
  (function place(t, rect) {
    if (typeof t === 'string') {
      const r = by.get(t), box = shrink(rect, ROOM / 2);
      const blocks = squares(box, r.blocks.map((b) => ({ b, weight: weight(b) }))).map(([{ b }, q]) => ({ ...b, rect: shrink(q, GAP / 2) }));
      out.push({ ...r, rect: box, blocks: r.blocks.map((b) => blocks.find((o) => o.id === b.id)) });
      return;
    }
    const kids = (t.row ?? t.col).filter((k) => size(k) > 0);
    cut(rect, kids.map(size), !!t.row).forEach((r, i) => place(kids[i], r));
  })(TREE, CORE);
  wire(out);
  return out;
}

/** Give each region up to three pads on the side it's nearest to, straight across from it. The front is kept for power. */
function wire(regions) {
  const free = new Set([0, 1, 3].flatMap((s) => Array.from({ length: PADS }, (_, i) => `${s}.${i}`)));
  const ways = (r) => {
    const [x, z, w, d] = r.rect, far = [z + 2.5, 2.5 - x - w, 0, x + 2.5];
    return [0, 1, 3].sort((a, b) => far[a] - far[b]).map((side) => {
      const [lo, hi] = side ? [z, z + d] : [x, x + w];
      return { side, pads: Array.from({ length: PADS }, (_, i) => i).filter((i) => { const at = padAt(side, i)[side ? 1 : 0]; return free.has(`${side}.${i}`) && at > lo + 0.05 && at < hi - 0.05; }) };
    }).filter((o) => o.pads.length);
  };
  for (const r of regions) r.wires = [];
  // One each first, then more where there's room.
  for (let round = 0; round < 3; round++) for (const r of [...regions].sort((a, b) => ways(a).length - ways(b).length)) {
    const all = ways(r), way = round ? all.find((o) => o.side === r.wires[0]?.side) : all[0];
    if (!way) continue;
    const pad = way.pads[Math.floor(way.pads.length / 2)], from = padAt(way.side, pad), [x, z, w, d] = r.rect;
    free.delete(`${way.side}.${pad}`);
    const into = 0.14;
    const to = [[from[0], z + into], [x + w - into, from[1]], null, [x + into, from[1]]][way.side];
    r.wires.push({ side: way.side, pad, from, to });
  }
}
