// Fill in the table: a sentence, an expression and a circuit, eight rows each.
import { pick, shuffle } from './random.js';
import { GATES, SHAPES, rows, solve } from './gates.js';
import { ex, holds, product, spot, sumOf } from './expr.js';

const ABC = ['a', 'b', 'c'], ROWS = rows(ABC);
const count = (r) => r.a + r.b + r.c;
const n = (k) => ['none', 'one', 'two', 'all three'][k];

// `f` fills the table, `why` says what a row comes to, in the words of the sentence.
const SENTENCES = [
  { ask: 'Three sensors vote. y is 1 when <b>at least two</b> of them say 1.', f: (r) => +(count(r) >= 2), why: (r) => `${n(count(r))} of them ${count(r) > 1 ? 'say' : 'says'} 1` },
  { ask: 'Three lines, and only one may talk at a time. y is 1 when <b>exactly one</b> of them is 1.', f: (r) => +(count(r) === 1), why: (r) => `${n(count(r))} of them ${count(r) === 1 ? 'is' : 'are'} 1` },
  { ask: 'A parity check. y is 1 when an <b>odd</b> number of inputs are 1.', f: (r) => count(r) & 1, why: (r) => `${n(count(r))} of them ${count(r) === 1 ? 'is' : 'are'} 1, which is ${count(r) & 1 ? 'odd' : 'even'}` },
  { ask: 'c chooses. When c is 0, y copies a. When c is 1, y copies <b>b</b>.', f: (r) => (r.c ? r.b : r.a), why: (r) => `c picks ${r.c ? 'b' : 'a'}, and ${r.c ? 'b' : 'a'} is ${r.c ? r.b : r.a}` },
  { ask: 'y is 1 when all three inputs are <b>the same</b>.', f: (r) => +(count(r) % 3 === 0), why: (r) => (count(r) % 3 ? 'they don\'t all match' : 'they all match, even if it\'s on 0') },
];

const sentence = (r) => {
  const s = pick(r, SENTENCES);
  return { kind: 'sentence', ask: s.ask, want: ROWS.map(s.f), why: ROWS.map(s.why), hint: 'Go row by row and ask the sentence a yes or no question. Don\'t look for a pattern first. The pattern shows up on its own by row five.' };
};

function expression(r) {
  const [x, y, z] = shuffle(r, ABC), flip = () => +(r() < 0.5);
  const sort = (t) => Object.fromEntries(Object.entries(t).sort());
  let terms;
  do terms = r() < 0.5 ? [sort({ [x]: flip(), [y]: flip() }), { [z]: flip() }] : [sort({ [x]: flip(), [y]: 1 }), sort({ [y]: 0, [z]: flip() })];
  while (terms.every((t) => Object.values(t).every(Boolean)));
  const want = ROWS.map((row) => +terms.some((t) => holds(t, row)));
  const why = ROWS.map((row) => {
    const on = terms.filter((t) => holds(t, row));
    return on.length ? `${ex(product(on[0]))} is 1, and one is enough` : 'neither term is 1';
  });
  return { kind: 'expression', terms, shown: ex(`y = ${sumOf(terms)}`), ask: 'Now an expression. Letters side by side are ANDed, + is OR, and a bar flips a letter.', want, why,
    hint: `Take one term at a time. ${ex(product(terms[0]))} is 1 when ${spot(terms[0]).replace(/, /g, ' and ')}. Put a 1 in every row where that's true, do the same for ${ex(product(terms[1]))}, and the rest are 0.` };
}

function circuit(r) {
  let fill;
  // NAND then NOR and the like come out nearly all 0 or all 1, which is no work.
  for (;;) {
    fill = { s1: pick(r, Object.keys(GATES)), s2: pick(r, Object.keys(GATES)) };
    const ones = ROWS.filter((row) => solve(SHAPES.chain, fill, row).s2).length;
    if (fill.s1 !== fill.s2 && ones >= 2 && ones <= 6) break;
  }
  const at = ROWS.map((row) => solve(SHAPES.chain, fill, row));
  return { kind: 'circuit', fill, ask: 'Last one is a circuit. What comes out for each row?', want: at.map((v) => v.s2),
    why: at.map((v) => `the ${GATES[fill.s1].name} gives ${v.s1}, so the ${GATES[fill.s2].name} gets ${v.s1} and ${v.c}`),
    hint: `Work out the wire between the gates first. ${GATES[fill.s1].name} is ${GATES[fill.s1].say}. Then put that and c through the ${GATES[fill.s2].name}, which is ${GATES[fill.s2].say}.` };
}

export const makers = () => [sentence, expression, circuit];

/** @param {(0|1|null)[]} got  the y column, top to bottom */
export function check(q, got) {
  const blank = got.filter((v) => v == null).length;
  if (blank) return { ok: false, blank: true, say: `${blank === 8 ? 'Fill in the y column first. Click a cell, or type 0 or 1' : blank === 1 ? 'One row is still blank' : `${blank} rows are still blank`}.` };
  const bad = got.flatMap((v, i) => (v === q.want[i] ? [] : [i]));
  if (!bad.length) return { ok: true, bad, say: done(q) };
  if (bad.length === 8) return { ok: false, bad, say: 'Every row is the opposite of what it should be. You\'ve built the right table for NOT y.' };
  const i = bad[0];
  return { ok: false, bad, say: `${bad.length === 1 ? 'One row is' : `${bad.length} rows are`} wrong. Take ${spot(ROWS[i])}: ${q.why[i]}. So what is y?` };
}

function done(q) {
  const ones = q.want.filter(Boolean).length;
  if (q.kind === 'sentence') return `All eight. ${ones} of them are 1. <b>That table is the sentence</b>, with nothing left to argue about.`;
  if (q.kind === 'expression') return `All eight. ${ones} rows are 1 and ${8 - ones} are 0.`;
  return 'All eight. A sentence, an expression or a circuit: the table is the same kind of answer each time.';
}
