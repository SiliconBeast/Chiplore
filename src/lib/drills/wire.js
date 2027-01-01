// One wire, ten bits: put a letter on a serial wire, read one back, and work out the count for a clock.
import { divide, frame } from '../explorables/uart.js';
import { int, pick, shuffle } from './random.js';

const hex = (b) => b.toString(16).toUpperCase().padStart(2, '0');
const lit = (b) => `<code>8'h${hex(b)}</code>`;
const bin = (b) => b.toString(2).padStart(8, '0');
const back = (b) => parseInt([...bin(b)].reverse().join(''), 2);
const num = (n) => n.toLocaleString('en-US');
// Letters whose bits read differently backwards, so the order matters.
const LETTERS = [...'ABCDEFGHJKLMNOPQRSTUVWXYZabcdeghijkmnopqrstuvwxy0123456789'].filter((c) => back(c.charCodeAt(0)) !== c.charCodeAt(0));
const NAMES = ['start', 'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'stop'];

function sending(r) {
  const c = pick(r, LETTERS), b = c.charCodeAt(0);
  return { kind: 'send', byte: b, want: frame(b), ask: `Send the letter <b>${c}</b>, which is ${lit(b)} or <code>${bin(b)}</code>. Click a bit to flip it. The left end goes out first.`,
    hint: 'The wire rests at 1, so the start bit has to be a 0. Then the data, lowest bit first. That\'s the <b>right-hand</b> end of the number. The stop bit is a 1.' };
}

function reading(r) {
  const b = pick(r, LETTERS).charCodeAt(0), wrong = [];
  for (const w of [back(b), b ^ 255, (b << 1) & 255, (b >> 1) | 128, back(b) ^ 255, b ^ 32, b ^ 4]) if (w !== b && !wrong.includes(w)) wrong.push(w);
  const options = shuffle(r, [b, ...wrong.slice(0, 3)]);
  return { kind: 'read', byte: b, bits: frame(b), values: options, options: options.map(lit), want: options.indexOf(b),
    ask: 'A byte came down the wire, first bit on the left. Which one?',
    hint: 'Skip the start bit. The next one is d0, the lowest bit. So write the eight bits down from right to left, then split them into two groups of four.' };
}

const CLOCKS = [8, 10, 12, 16, 20, 24, 25, 27, 32, 48, 50, 100], RATES = [9600, 19_200, 38_400, 57_600, 115_200, 230_400];
const off = (mhz, baud) => Math.abs(divide(mhz * 1e6, baud).off);
function counting(r) {
  let mhz, baud;
  do { mhz = pick(r, CLOCKS); baud = pick(r, RATES); } while (off(mhz, baud) > 0.01);
  const exact = (mhz * 1e6) / baud, { n } = divide(mhz * 1e6, baud);
  return { kind: 'count', mhz, baud, exact, want: n, ask: `Your clock is <b>${mhz} MHz</b> and the other end wants <b>${num(baud)}</b> bits a second. How many clocks do you hold each bit for?`,
    hint: `In one second there are ${num(mhz * 1e6)} clocks, and they're shared out over ${num(baud)} bits. Round to the nearest whole number.` };
}

const SLOW = [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18], FAST = [115_200, 230_400, 250_000, 460_800, 500_000, 576_000, 750_000, 921_600, 1_000_000, 1_250_000, 1_500_000, 2_000_000, 2_500_000, 3_000_000];
/** Three rates this clock can do and one it can't, with a clear gap between the two. */
function offRate(r) {
  let mhz, good, bad;
  // Three clocks to a bit is the least anyone could work with. One good rate is faster than the bad one, so "the fastest" isn't the answer.
  do { mhz = pick(r, SLOW); good = FAST.filter((b) => mhz * 1e6 >= 3 * b && off(mhz, b) < 0.015); bad = FAST.filter((b) => off(mhz, b) > 0.055 && b < Math.max(...good)); } while (good.length < 3 || !bad.length);
  const no = pick(r, bad), quick = pick(r, good.filter((b) => b > no)), options = shuffle(r, [no, quick, ...shuffle(r, good.filter((b) => b !== quick)).slice(0, 2)]);
  return { kind: 'rate', mhz, values: options, options: options.map((b) => `${num(b)} bits a second`), want: options.indexOf(no),
    ask: `Your clock is <b>${mhz} MHz</b>, and you can only count whole clocks. Which of these speeds can it <b>not</b> do?`,
    hint: `Divide ${mhz},000,000 by each one. If the answer is close to a whole number you're fine. A receiver can take about 5% in all, and that has to cover both ends.` };
}
export const makers = () => [sending, reading, counting, offRate, sending];

/** @param {any} got  send: ten bits. read and rate: the option picked, or -1. count: a number, NaN when empty. */
export function check(q, got) {
  if (q.kind === 'send') {
    if (got.every((b) => b === 1)) return { ok: false, blank: true, say: 'The wire is still at rest. Nobody would notice that as a letter.' };
    const bad = got.flatMap((b, i) => (b === q.want[i] ? [] : [i]));
    if (!bad.length) return { ok: true, bad, say: 'That\'s it. Ten bits for one letter. At 115,200 bits a second they take 87 millionths of a second.' };
    if (got[0] === 1) return { ok: false, bad: [0], say: 'The start bit is a 1, and so is the wire at rest. The other end can\'t tell where the letter begins. It takes the first 0 in your data for the start bit, and reads the wrong byte.' };
    if (got[9] === 0) return { ok: false, bad: [9], say: 'The stop bit is a 0. The wire has to go back to 1, or the next start bit has nothing to fall from.' };
    const data = got.slice(1, 9).reduce((n, b, i) => n + (b << i), 0);
    if (data === back(q.byte)) return { ok: false, bad, say: 'That\'s the right byte the wrong way round. The lowest bit goes out first, so the number appears back to front on the wire.' };
    if (data === (q.byte ^ 255)) return { ok: false, bad, say: 'All eight data bits are upside down. Only the start bit goes against the resting level. The data is sent as it is.' };
    return { ok: false, bad: [bad[0]], say: `Look at ${NAMES[bad[0]]}. In <code>${bin(q.byte)}</code> that's ${bad[0] === 1 ? 'the bit on the far right' : `bit ${bad[0] - 1}, counted from 0 on the right`}, and it's a ${q.want[bad[0]]}.` };
  }
  if (q.kind === 'read') {
    if (got < 0) return { ok: false, blank: true, say: 'Pick one first.' };
    if (got === q.want) return { ok: true, say: `Yes, <code>${bin(q.byte)}</code>. A terminal would print ${String.fromCharCode(q.byte)}.` };
    const v = q.values[got];
    if (v === back(q.byte)) return { ok: false, say: 'That\'s how it looks if you read from left to right. But d0 comes first, and d0 belongs on the right.' };
    if (v === (q.byte ^ 255) || v === (back(q.byte) ^ 255)) return { ok: false, say: 'Every bit is upside down there. On this wire, high is 1, for data as well.' };
    if (v === ((q.byte << 1) & 255) || v === ((q.byte >> 1) | 128)) return { ok: false, say: 'You\'re one bit off. The start bit isn\'t data, and neither is the stop bit.' };
    const k = [0, 1, 2, 3, 4, 5, 6, 7].find((i) => ((v ^ q.byte) >> i) & 1);
    return { ok: false, say: `It has the wrong value in d${k}. Count it off: the start bit, then d0, d1, and so on. d${k} is a ${(q.byte >> k) & 1}.` };
  }
  if (q.kind === 'count') {
    if (!Number.isFinite(got) || got <= 0) return { ok: false, blank: true, say: 'Type a number of clocks.' };
    const exact = q.exact.toFixed(2).replace(/\.?0+$/, '');
    if (got === q.want) return { ok: true, say: Number.isInteger(q.exact) ? `${num(q.want)}, and it divides exactly.` : `${num(q.want)}. The exact answer is ${num(Number(exact))}, so your bits are ${(100 * Math.abs(divide(q.mhz * 1e6, q.baud).off)).toFixed(2)}% off. Nobody will notice.` };
    if (Math.abs(got - q.exact) < 1) return { ok: false, say: Number.isInteger(got) ? `The exact answer is ${exact}. Which whole number is closest to that?` : 'A counter can only count whole clocks. Round it.' };
    if ([10, 0.1, 8, 1 / 8].some((k) => Math.abs(got / q.want / k - 1) < 0.02)) return { ok: false, say: 'You\'re out by about 8 or 10 times. This is for one bit, not for a whole byte.' };
    if ([1e3, 1e-3, 1e6, 1e-6].some((k) => Math.abs(got / q.want / k - 1) < 0.02)) return { ok: false, say: 'The digits are right and the size isn\'t. A megahertz is a million ticks a second.' };
    return { ok: false, say: `With ${num(got)} clocks to a bit you'd get about ${num(Math.round((q.mhz * 1e6) / got))} bits a second. You want ${num(q.baud)}.` };
  }
  if (got < 0) return { ok: false, blank: true, say: 'Pick one first.' };
  const b = q.values[got], d = divide(q.mhz * 1e6, b), exact = ((q.mhz * 1e6) / b).toFixed(2).replace(/\.?0+$/, ''), pct = (100 * Math.abs(d.off)).toFixed(1);
  if (got === q.want) return { ok: true, say: `Right. It would take ${exact} clocks for a bit. The nearest you can count is ${d.n}, and that's ${pct}% off. The other end is looking at the wrong bits before the byte is over.` };
  return { ok: false, say: `That one's fine. It takes ${exact} clocks, and ${Number.isInteger((q.mhz * 1e6) / b) ? 'that divides exactly' : `${d.n} is only ${pct}% off`}.` };
}
