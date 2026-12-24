// Fill the sockets: circuits with the gates missing. Also used by the truth table drill, with the gates in.
import { pick } from './random.js';

export const GATES = {
  and: { name: 'AND', f: (a, b) => a & b, say: '1 when both inputs are 1' },
  or: { name: 'OR', f: (a, b) => a | b, say: '1 when at least one input is 1' },
  xor: { name: 'XOR', f: (a, b) => a ^ b, say: '1 when the inputs differ' },
  nand: { name: 'NAND', f: (a, b) => (a & b) ^ 1, say: '0 only when both inputs are 1' },
  nor: { name: 'NOR', f: (a, b) => (a | b) ^ 1, say: '1 only when both inputs are 0' },
};
export const TRAY = Object.keys(GATES);

/** in: the inputs. sockets: id -> the two nets that feed it. out: lamp -> the net it shows. */
export const SHAPES = {
  one: { in: ['a', 'b'], sockets: { s1: ['a', 'b'] }, out: { y: 's1' } },
  chain: { in: ['a', 'b', 'c'], sockets: { s1: ['a', 'b'], s2: ['s1', 'c'] }, out: { y: 's2' } },
  pair: { in: ['a', 'b'], sockets: { s1: ['a', 'b'], s2: ['a', 'b'] }, out: { ones: 's1', twos: 's2' } },
};

/** Every net's value for one set of inputs. A net behind an empty socket is null. */
export function solve(shape, fill, inputs) {
  const v = { ...inputs };
  for (const [id, [p, q]] of Object.entries(shape.sockets)) v[id] = fill[id] && v[p] != null && v[q] != null ? GATES[fill[id]].f(v[p], v[q]) : null;
  return v;
}

/** All input rows in counting order, a on the left. */
export const rows = (names) => Array.from({ length: 2 ** names.length }, (_, m) => Object.fromEntries(names.map((n, i) => [n, (m >> (names.length - 1 - i)) & 1])));

export const table = (shape, fill) => rows(shape.in).map((row) => {
  const v = solve(shape, fill, row);
  return { in: row, out: Object.fromEntries(Object.entries(shape.out).map(([lamp, net]) => [lamp, v[net]])) };
});

// The stories. `fill` is one answer that works; any other that gives the same table is right too.
const ONE = [
  { fill: { s1: 'and' }, ask: 'A metal press comes down only while <b>both</b> hands are on their buttons.' },
  { fill: { s1: 'or' }, ask: 'A doorbell rings from the front button, the back button, or both.' },
  { fill: { s1: 'xor' }, ask: 'A hallway lamp with a switch at each end. Flipping <b>either</b> switch changes it, and it\'s dark when both are down.' },
];
const INVERTED = [
  { fill: { s1: 'nor' }, ask: 'A row of two seats. The sign says FREE only while <b>neither</b> one is taken.' },
  { fill: { s1: 'nand' }, ask: 'A vault with two keys. The alarm stays on <b>unless</b> both keys are turned.' },
];
const CHAIN = [
  { fill: { s1: 'or', s2: 'and' }, ask: 'The gate opens for a guard (a) or a card (b), but only while the power is on (c).' },
  { fill: { s1: 'and', s2: 'or' }, ask: 'A pump runs when the soil is dry (a) and the tank is full (b). Holding the test button (c) runs it no matter what.' },
  { fill: { s1: 'xor', s2: 'and' }, ask: 'Two sensors watch one door. Raise the alarm when they disagree (a, b), but only while checking is on (c).' },
  { fill: { s1: 'nor', s2: 'and' }, ask: 'A night light comes on when the room is dark (c) and neither lamp is lit (a, b).' },
];
const round = (shape, s) => ({ shape, ...s, want: table(SHAPES[shape], s.fill) });

export function makers() {
  return [
    (r) => ({ ...round('one', pick(r, ONE)), hint: 'Read the table one row at a time and say it in words. "Only when both", "at least one" and "when they differ" are AND, OR and XOR.' }),
    (r) => ({ ...round('one', pick(r, INVERTED)), hint: 'Which row is the odd one out? A gate that ends in N-something gives the opposite of the plain one: NAND is 0 only at 1, 1, and NOR is 1 only at 0, 0.' }),
    (r) => ({ ...round('chain', pick(r, CHAIN)), hint: 'Do the last gate first. Look at the four rows where c is 0: if the lamp never changes there, the second gate has made up its mind without asking the first one.' }),
    () => ({ ...round('pair', { fill: { s1: 'xor', s2: 'and' }, ask: 'Count the switches that are up, in binary. The <b>twos</b> lamp is worth 2 and the <b>ones</b> lamp is worth 1.' }), hint: 'With both switches up the count is 2, which is 10 in binary: twos on, ones off. Take one lamp at a time.' }),
  ];
}

export function check(q, fill) {
  const shape = SHAPES[q.shape];
  const empty = Object.keys(shape.sockets).filter((id) => !fill[id]);
  if (empty.length) return { ok: false, blank: true, say: empty.length === 1 ? 'One socket is still empty.' : `${empty.length} sockets are still empty.` };
  const got = table(shape, fill);
  const bad = got.flatMap((row, i) => (Object.entries(row.out).some(([lamp, v]) => v !== q.want[i].out[lamp]) ? [i] : []));
  if (!bad.length) return { ok: true, bad, say: praise(q, fill) };
  const { in: row, out } = got[bad[0]];
  const lamp = Object.keys(out).find((l) => out[l] !== q.want[bad[0]].out[l]);
  const at = Object.entries(row).map(([k, v]) => `${k} = ${v}`).join(', ');
  const name = Object.keys(out).length > 1 ? `the ${lamp} lamp` : 'the lamp';
  return { ok: false, bad, row, say: `${bad.length} of ${got.length} rows ${bad.length === 1 ? 'is' : 'are'} wrong. With ${at}, ${name} is ${out[lamp] ? 'on and should be off' : 'off and should be on'}. The switches are set to that row, so you can follow the wires.` };
}

const praise = (q, fill) => {
  if (q.shape === 'pair') return 'XOR gives the ones and AND gives the twos. <b>You just built a circuit that adds.</b>';
  const id = Object.keys(fill)[0];
  if (q.shape === 'one') return `<b>${GATES[fill[id]].name}</b>: ${GATES[fill[id]].say}.`;
  return `<b>${GATES[fill.s1].name}</b> into <b>${GATES[fill.s2].name}</b>. All ${q.want.length} rows match.`;
};
