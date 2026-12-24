// Wire up a gate: put switches into the two halves of a CMOS gate. The switch-level solver is the lesson's own.
import { solve } from '../explorables/cmos.js';
import { rows } from './gates.js';
import { ex, bar, spot } from './expr.js';
import { pick } from './random.js';

// Each half is two columns of two slots, with a gap (x) between the columns that a wire can close.
//        rail
//      tl    tr
//       +--x--+
//      bl    br
//        rail
// The top half (p) hangs between VDD and y, the bottom half (n) between y and ground.
export const SLOTS = ['tl', 'tr', 'bl', 'br'];
const half = (h, top, bottom) => ({ [`${h}tl`]: [top, `${h}1`], [`${h}bl`]: [`${h}1`, bottom], [`${h}tr`]: [top, `${h}2`], [`${h}br`]: [`${h}2`, bottom], [`${h}x`]: [`${h}1`, `${h}2`] });
export const ENDS = { ...half('p', 'vdd', 'y'), ...half('n', 'y', 'gnd') };

/** fill: slot -> an input name, or 'wire'. */
export const fets = (fill) => Object.entries(ENDS).filter(([id]) => fill[id]).map(([id, [a, b]]) => ({ id, a, b, type: fill[id] === 'wire' ? 'w' : id[0], gate: fill[id] }));
/** Which parts conduct and what every node carries. A node nothing touches is z, for floating. */
export const look = (fill, inputs) => {
  const got = solve({ fets: fets(fill) }, inputs);
  return { on: got.on, nodes: { vdd: 1, gnd: 0, y: 'z', p1: 'z', p2: 'z', n1: 'z', n2: 'z', ...got.nodes } };
};
export const transistors = (fill) => Object.values(fill).filter((v) => v && v !== 'wire').length;

const w = 'wire';
export const GATES = {
  nand: { name: 'NAND', in: ['a', 'b'], f: (r) => 1 ^ (r.a & r.b), shown: bar('ab'), top: { ptl: 'a', pbl: w, ptr: 'b', pbr: w }, bottom: { ntl: 'a', nbl: 'b' } },
  nor: { name: 'NOR', in: ['a', 'b'], f: (r) => 1 ^ (r.a | r.b), shown: bar('a + b'), top: { ptl: 'a', pbl: 'b' }, bottom: { ntl: 'a', nbl: w, ntr: 'b', nbr: w } },
  aoi: { name: 'AOI21', in: ['a', 'b', 'c'], f: (r) => 1 ^ ((r.a & r.b) | r.c), shown: bar('ab + c'), top: { ptl: 'a', ptr: 'b', px: w, pbl: 'c' }, bottom: { ntl: 'a', nbl: 'b', ntr: 'c', nbr: w } },
  oai: { name: 'OAI21', in: ['a', 'b', 'c'], f: (r) => 1 ^ ((r.a | r.b) & r.c), shown: bar('(a + b)c'), top: { ptl: 'a', pbl: 'b', ptr: 'c', pbr: w }, bottom: { ntl: 'a', ntr: 'b', nx: w, nbl: 'c' } },
};
const HOW = {
  nand: 'y should be 0 only when a and b are both 1. So the way down needs both switches closed: a row of two. The top does the opposite job, so there either switch on its own has to reach VDD: side by side.',
  nor: 'Any input at 1 should pull y down to 0. So on the way down either switch is enough: side by side. Then the top goes in a row, because y may only be 1 when both inputs are 0.',
  aoi: 'Read the bottom half off the expression: ab is a row of two, and + c is a third switch beside that row. For the top, swap every row for side by side and the other way round: a beside b, then c in a row with the pair. The gap in the middle is there to join a and b.',
  oai: 'Read the bottom half off the expression: a + b is two switches side by side, and c sits in a row under the pair. The gap in the middle joins them. For the top, swap every row for side by side and the other way round: a and b in a row, with c beside them.',
};

export function makers() {
  let first;
  const round = (id, given, ask, bridge) => {
    const g = GATES[id];
    return { gate: id, in: g.in, given, bridge, ask, hint: HOW[id], want: rows(g.in).map((row) => ({ in: row, y: g.f(row) })), least: g.in.length * 2 - transistors(given) };
  };
  return [
    (r) => { first = pick(r, ['nand', 'nor']); return round(first, GATES[first].bottom, `The bottom half of a <b>${GATES[first].name}</b> is done. Wire the top. Pick a part, then click a slot.`, false); },
    () => { const id = first === 'nand' ? 'nor' : 'nand'; return round(id, {}, `Now a <b>${GATES[id].name}</b>, both halves. A plain wire fills a slot that needs no switch.`, false); },
    (r) => { const id = pick(r, ['aoi', 'oai']); return round(id, {}, `One gate, three inputs: ${ex(`y = ${GATES[id].shown}`)}. The gap between the columns takes a wire too.`, true); },
  ];
}

/** @param {Record<string,string>} fill  only the slots the learner filled */
export function check(q, fill) {
  const all = { ...q.given, ...fill };
  if (!Object.values(fill).some(Boolean)) return { ok: false, blank: true, say: 'Nothing in the slots yet. Pick a part, then click where it goes.' };
  const got = q.want.map((row) => look(all, row.in).nodes.y);
  const bad = got.flatMap((v, i) => (v === q.want[i].y ? [] : [i]));
  if (!bad.length) {
    const n = transistors(fill);
    return { ok: true, got, bad, say: n > q.least ? `It works for every input. It takes ${n - q.least} more ${n - q.least === 1 ? 'transistor' : 'transistors'} than it needs, though, and on a chip you'd pay for that a million times over.` : DONE[q.gate] };
  }
  const i = bad[0], v = got[i], row = q.want[i].in, more = bad.length > 1 ? ` ${bad.length} rows are wrong in all.` : '';
  const why = v === 'z' ? 'nothing reaches y. There\'s no path up to VDD and none down to ground, so the wire just floats.'
    : v === 'short' ? 'both halves conduct at once. That\'s a short from VDD straight to ground, and it gets hot.'
    : `y is tied to ${v ? 'VDD' : 'ground'}, so it's ${v}. It should be ${q.want[i].y}.`;
  return { ok: false, got, bad, row, say: `With ${spot(row)}, ${why}${more}` };
}
const DONE = {
  nand: 'Every row reaches exactly one rail. In a row at the bottom, side by side on top.',
  nor: 'Every row reaches exactly one rail. Side by side at the bottom, in a row on top.',
  aoi: 'Six transistors, every row tied to exactly one rail. This one is sold as <b>AOI21</b>: AND, OR, invert.',
  oai: 'Six transistors, every row tied to exactly one rail. This one is sold as <b>OAI21</b>: OR, AND, invert.',
};
