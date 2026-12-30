// Sixteen bits: fill in a lookup table, read one back, and count how many a design needs.
// tests/drills/fpga.test.js holds the counts against what Yosys and nextpnr really use.
import { fill, init, inputsOf, lutsFor } from '../explorables/lut.js';
import { int, pick, shuffle } from './random.js';

export const EXPRS = [
  { text: '(a & b) | (c & d)', fn: (i) => (i.a & i.b) | (i.c & i.d) },
  { text: '(a | b) & ~d', fn: (i) => (i.a | i.b) & (i.d ^ 1) },
  { text: 'a ^ (c & d)', fn: (i) => i.a ^ (i.c & i.d) },
  { text: '(a & ~b) | d', fn: (i) => (i.a & (i.b ^ 1)) | i.d },
  { text: '~(a | b) & c', fn: (i) => ((i.a | i.b) ^ 1) & i.c },
  { text: '(a ^ b) & c', fn: (i) => (i.a ^ i.b) & i.c },
  { text: 'a ? b : d', fn: (i) => (i.a ? i.b : i.d) },
  { text: '(a & b & c) | d', fn: (i) => (i.a & i.b & i.c) | i.d },
  { text: 'c & (a | d)', fn: (i) => i.c & (i.a | i.d) },
  { text: '(b ^ c) | (a & d)', fn: (i) => (i.b ^ i.c) | (i.a & i.d) },
].map((e) => ({ ...e, bits: fill(e.fn) }));

const code = (s) => `<code>${s.replace(/&/g, '&amp;')}</code>`;
const say = (n) => { const i = inputsOf(n); return `${'abcd'.split('').map((k) => `${k} = ${i[k]}`).join(', ')}`; };

function filling(r) {
  const e = pick(r, EXPRS);
  return { kind: 'fill', text: e.text, want: e.bits, ask: `Fill in the table so it works out ${code(e.text)}. Click a bit to flip it.`,
    hint: `Take the rows one at a time. Row 0101 means a = 0, b = 1, c = 0, d = 1. Put those into ${code(e.text)} and store what comes out. Here ${/~/.test(e.text) ? '~ is NOT, ' : ''}&amp; is AND, | is OR${/\^/.test(e.text) ? ', and ^ is 1 when the two sides differ' : ''}.` };
}

function reading(r) {
  const [e, ...rest] = shuffle(r, EXPRS), options = shuffle(r, [e, ...rest.slice(0, 3)]);
  return { kind: 'read', bits: e.bits, init: init(e.bits), options: options.map((o) => code(o.text)), tables: options.map((o) => o.bits), want: options.indexOf(e),
    ask: `Yosys printed a lookup table as ${code(init(e.bits))}. What does it work out?`,
    hint: `Each hex digit is four rows. The <b>rightmost</b> digit is rows 0 to 3, and inside a digit the rightmost bit is the lowest row. So look at row 0 first: do all your options agree with it?` };
}

// The fewest tables, by arithmetic. Yosys doesn't always get there: 22 inputs take it 9 tables, not 7. These are sizes where it does.
export const WIDTHS = [8, 9, 10, 11, 14, 16, 20];
const OPS = [['&', 'AND'], ['|', 'OR'], ['^', 'XOR']];
function counting(r) {
  const n = pick(r, WIDTHS), [op, name] = pick(r, OPS);
  return { kind: 'count', n, op, want: lutsFor(n), code: `input  [${n - 1}:0] a,\noutput       y\n\nassign y = ${op}a;`,
    ask: `${code(`${op}a`)} is the ${name} of all ${n} bits of a. What\'s the fewest 4-input lookup tables that can do it?`,
    hint: 'One table takes four wires in and gives one back, so every table leaves you with three wires fewer. How many wires have to go before there\'s only one left?' };
}

/** Small designs and the cells they take. A cell is one lookup table with one flip-flop behind it. */
export const DESIGNS = [
  { id: 'load', body: 'always @(posedge clk)\n  q <= a & b;', ins: ['a', 'b'], out: ['reg', 'q'], per: 1, why: 'Each bit needs one table, and its flip-flop sits right behind that table in the same cell.' },
  { id: 'plain', body: 'always @(posedge clk)\n  q <= a;', ins: ['a'], out: ['reg', 'q'], per: 1, why: 'There\'s no logic at all, but the flip-flops live inside cells. Each one takes a whole cell, and its table does nothing useful.' },
  { id: 'after', body: 'reg [W:0] q;\nalways @(posedge clk)\n  q <= a;\n\nassign y = q ^ b;', ins: ['a', 'b'], out: ['wire', 'y'], per: 2, why: 'In a cell the table comes <b>before</b> the flip-flop. This logic comes after it, so it can\'t share, and every bit takes two cells.' },
  { id: 'wide', body: 'always @(posedge clk)\n  q <= a & b & c & d & e;', ins: ['a', 'b', 'c', 'd', 'e'], out: ['reg', 'q'], per: 2, why: 'Five inputs don\'t fit in one table, so each bit takes two. The second one shares its cell with the flip-flop.' },
  { id: 'hold', body: 'always @(posedge clk)\n  if (en) q <= a;', ins: ['a'], extra: ['en'], out: ['reg', 'q'], per: 1, why: 'The enable costs nothing. Flip-flops have an input for it, fed by a wire the whole tile shares.' },
];
export function source(d, w) {
  const bus = `[${w - 1}:0]`, ports = ['input  clk', ...(d.extra ?? []).map((p) => `input  ${p}`), `input  ${bus} ${d.ins.join(', ')}`, `output ${d.out[0] === 'reg' ? 'reg ' : ''}${bus} ${d.out[1]}`];
  return `module m(\n  ${ports.join(',\n  ')}\n);\n${d.body.replace('[W:0]', bus)}\nendmodule`;
}
function packing(r) {
  const d = pick(r, DESIGNS), w = int(r, 5, 12);
  return { kind: 'pack', id: d.id, w, want: d.per * w, per: d.per, why: d.why, code: source(d, w),
    ask: 'How many logic cells does this take? One cell is a 4-input table with a flip-flop behind it.',
    hint: `Work it out for one bit and multiply by ${w}. For that bit, ask two things. Do the inputs fit in one table? And is the logic in front of the flip-flop or behind it?` };
}
export const makers = () => [filling, reading, counting, packing];

/** @param {any} got  fill: 16 bits. read: the option picked, or -1. count and pack: a number, NaN when empty. */
export function check(q, got) {
  if (q.kind === 'fill') {
    if (!got.some(Boolean)) return { ok: false, blank: true, say: 'Every bit is still 0. Click the rows that should give a 1.' };
    const bad = got.flatMap((v, n) => (v === q.want[n] ? [] : [n]));
    if (!bad.length) return { ok: true, bad, say: `That's it. In a file from Yosys this table is written <code>${init(q.want)}</code>, with row 15 on the left.` };
    if (bad.length === 16) return { ok: false, bad, say: 'Every single row is upside down. You\'ve stored a 1 wherever the answer is 0.' };
    const n = bad[0];
    return { ok: false, bad: [n], say: `Look at row ${n}: ${say(n)}. Then ${code(q.text)} is ${q.want[n]}, and you stored ${got[n]}.${bad.length > 1 ? ` ${bad.length - 1} more ${bad.length === 2 ? 'row is' : 'rows are'} off.` : ''}` };
  }
  if (q.kind === 'read') {
    if (got < 0) return { ok: false, blank: true, say: 'Pick one first.' };
    if (got === q.want) return { ok: true, say: 'Yes. All 16 rows agree. Nothing in the chip remembers the expression, only these bits.' };
    const n = q.bits.findIndex((b, i) => b !== q.tables[got][i]);
    return { ok: false, say: `They part ways at row ${n}. With ${say(n)} that one gives ${q.tables[got][n]}, and the table holds ${q.bits[n]}.` };
  }
  if (!Number.isInteger(got) || got < 1) return { ok: false, blank: true, say: 'Type a whole number, 1 or more.' };
  if (q.kind === 'count') {
    if (got === q.want) return { ok: true, say: `${q.want}. ${q.n - 1} wires have to go and each table gets rid of three, so it's ${q.n - 1} ÷ 3, rounded up. Yosys gets there too, for this size.` };
    if (got === Math.ceil(q.n / 4)) return { ok: false, say: 'That\'s enough to take in every wire. But now you have several answers, and something still has to combine those into one.' };
    return { ok: false, say: got < q.want ? `Too few. ${got} tables with 4 inputs each can bring ${q.n} wires down to ${Math.max(2, q.n - 3 * got)}, not to 1.` : 'It works with fewer. Fill all four inputs of a table before you start another one, and feed the answers of the first tables into the later ones.' };
  }
  if (got === q.want) return { ok: true, say: `${q.want}. ${q.why}` };
  if (got === 2 * q.want && q.per === 1) return { ok: false, say: q.id === 'plain' ? 'There\'s no logic here at all. Each bit is a flip-flop and nothing else.' : 'You counted the logic and the flip-flops separately. A cell has one of each, and here they can share.' };
  if (2 * got === q.want) return { ok: false, say: q.id === 'after' ? 'Follow one bit. It goes through the flip-flop first and the XOR second. In a cell, which of the two comes first?' : q.per === 1 ? 'A cell has only one flip-flop, so two bits can\'t live in the same one.' : 'Count the inputs of one bit. A table only has four.' };
  return { ok: false, say: `Not quite. There are ${q.w} bits, and they're all alike. How many cells does one of them take?` };
}
