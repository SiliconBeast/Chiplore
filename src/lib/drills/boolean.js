// Make it smaller: rewrite an expression with the fewest letters. Karnaugh code finds the shortest answer.
import { literals, minimise, term } from '../explorables/kmap.js';
import { bar, ex, holds, letter, spot } from './expr.js';
import { rows } from './gates.js';
import { pick, shuffle } from './random.js';

const ROWS = rows(['a', 'b', 'c']);

// Expressions as small trees, so one can be written out, counted and worked out for a row.
const L = (v, on) => ({ v, on }), and = (...of) => ({ and: of }), or = (...of) => ({ or: of }), not = (of) => ({ not: of });
export const evaluate = (e, row) => (e.v ? +(row[e.v] === e.on) : e.not ? 1 ^ evaluate(e.not, row) : +(e.and ? e.and.every((x) => evaluate(x, row)) : e.or.some((x) => evaluate(x, row))));
export const letters = (e) => (e.v ? 1 : (e.not ? [e.not] : e.and ?? e.or).reduce((n, x) => n + letters(x), 0));
const write = (e, inside = false) => {
  if (e.v) return letter(e.v, e.on);
  if (e.not) return bar(write(e.not));
  // Letters go in alphabetical order, the way everyone writes them. A group gets a dot, so its bar can't run into the next one.
  const abc = (list) => [...list].sort((x, y) => (x.v ?? 'z').localeCompare(y.v ?? 'z'));
  if (e.and) return abc(e.and).map((x) => write(x, true)).join(e.and.every((x) => x.v) ? '' : ' · ');
  const s = (e.or.every((x) => x.v) ? abc(e.or) : e.or).map((x) => write(x)).join(' + ');
  return inside ? `(${s})` : s;
};
const W = (e) => ex(write(e));
const flip = (l) => L(l.v, 1 ^ l.on);

/** The fewest letters a sum of products for this table can have, as terms like { a: 1, c: 0 }. */
export function shortest(want) {
  const on = want.flatMap((v, i) => (v ? [i << 1, (i << 1) | 1] : [])); // the map has a fourth input, which never matters
  return minimise(on).map((cube) => ({ n: literals(cube), t: Object.fromEntries(term(cube).map(({ v, inv }) => [v, inv ? 0 : 1])) }));
}

const deal = (r) => shuffle(r, ['a', 'b', 'c']).map((v) => L(v, +(r() < 0.6)));

const SHAPES = {
  // Two terms that differ in one letter.
  merge([x, y, z], r) {
    const twins = [and(x, y, z), and(x, y, flip(z))], other = and(flip(x), pick(r, [z, flip(z)]));
    return { e: or(...shuffle(r, [...twins, other])),
      hint: 'Two of these terms are the same except for one letter, which has a bar in one and not in the other. One of those two is always 1, so that letter makes no difference.',
      steps: `${W(or(...twins))} = ${W(and(x, y))}(${W(or(z, flip(z)))}) = ${W(and(x, y))}. The last term has no partner, so it stays.` };
  },
  // One term pairs up with both of the others, so it has to be used twice.
  copy([x, y, z], r) {
    const mid = and(x, y, z), p = and(x, y, flip(z)), q = and(x, flip(y), z);
    return { e: or(...shuffle(r, [mid, p, q])),
      hint: `One term differs by a single letter from <b>both</b> of the others. You're allowed to use it twice, because saying a thing twice changes nothing.`,
      steps: `${W(mid)} pairs with ${W(p)} to give ${W(and(x, y))}, and again with ${W(q)} to give ${W(and(x, z))}. Using it twice cost nothing.` };
  },
  // A bar over a group has to be broken first.
  bars([x, y, z], r) {
    return pick(r, [
      { e: and(not(and(x, y)), z), steps: `${W(not(and(x, y)))} = ${W(or(flip(x), flip(y)))}. Multiply both by ${W(z)} and you're there.` },
      { e: not(or(and(x, y), z)), steps: `The bar turns the OR into an AND: ${W(not(and(x, y)))} · ${W(flip(z))}. Then ${W(not(and(x, y)))} = ${W(or(flip(x), flip(y)))}, and ${W(flip(z))} goes to each.` },
      { e: or(not(or(x, y)), and(flip(x), y)), steps: `${W(not(or(x, y)))} = ${W(and(flip(x), flip(y)))}. That and ${W(and(flip(x), y))} differ only in ${W(L(y.v, 1))}, so all that's left is ${W(flip(x))}.` },
    ].map((s) => ({ ...s, hint: 'Break the long bar first. Everything under it flips, and AND swaps with OR. Then look for something to merge or multiply out.' })));
  },
};
const ASK = { merge: 'Write this with fewer letters. Click a letter to put it in, again to bar it, and again to take it out.', copy: 'Fewer letters again. Nothing here looks like it pairs up twice, but it does.', bars: 'There\'s a bar over a whole group here. Get rid of it, so that every bar sits on a single letter, and keep it short.' };

export const makers = () => Object.keys(SHAPES).map((kind) => (r) => {
  const { e, hint, steps } = SHAPES[kind](deal(r), r);
  const want = ROWS.map((row) => evaluate(e, row)), best = shortest(want);
  return { kind, ask: ASK[kind], shown: ex(`y = ${write(e)}`), from: letters(e), want, least: best.reduce((n, t) => n + t.n, 0), best: best.map((t) => t.t), hint, steps };
});

const size = (t) => Object.keys(t).length;
/** @param {Record<string,0|1>[]} got  the terms: a letter that's left out isn't in the object */
export function check(q, got) {
  const terms = got.filter(size), n = terms.reduce((k, t) => k + size(t), 0);
  if (!n) return { ok: false, blank: true, say: 'Nothing written yet. Click some letters.' };
  const mine = ROWS.map((row) => +terms.some((t) => holds(t, row)));
  const i = mine.findIndex((v, k) => v !== q.want[k]);
  if (i >= 0) return { ok: false, row: ROWS[i], say: `Not the same circuit. With ${spot(ROWS[i])} the original gives ${q.want[i]} and yours gives ${mine[i]}.` };
  if (n > q.least) return { ok: false, same: true, say: `Same truth table, so everything you did was legal. You're at ${n} letters${n < q.from ? `, down from ${q.from}` : ''}. It can be done with ${q.least}.` };
  return { ok: true, say: `${n < q.from ? `${q.from} letters down to ${n}. ` : ''}${q.steps}` };
}
