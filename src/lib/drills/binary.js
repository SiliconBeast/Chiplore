// Set the switches: put a number on eight wires, or read the one that's there.
import { hexDigits, toBinary, value, weight, bit } from '../explorables/binary.js';
import { int } from './random.js';

const MINUS = '−';
/** -37 with a real minus sign. */
export const show = (n) => (n < 0 ? `${MINUS}${-n}` : String(n));
const ones = (b) => [...toBinary(b)].filter((c) => c === '1').length;

/** A byte with some work in it: 3 to 5 switches up, between lo and hi. */
function byte(r, lo, hi) {
  for (;;) { const b = int(r, lo, hi); if (ones(b) >= 3 && ones(b) <= 5) return b; }
}

export function makers() {
  return [
    (r) => { const want = byte(r, 20, 250); return { do: 'set', want, signed: false, places: true, ask: `Put <b>${want}</b> on the wires.`, hint: `Start on the left. What's the biggest place that still fits in ${want}? Switch it on, take it away, and do the same with what's left.` }; },
    (r) => {
      let want; do want = byte(r, 0x23, 0xfd); while (!/[A-F]/.test(hexDigits(want)));
      return { do: 'set', want, signed: false, hex: true, ask: `Put hex <b>${hexDigits(want)}</b> on the wires.`, hint: 'One hex digit is exactly four wires. Do the left digit on the left four, then the right one. A is 10, B is 11, up to F, which is 15.' };
    },
    (r) => { const want = byte(r, 33, 250); return { do: 'read', want, signed: false, places: true, ask: 'What number is on the wires?', hint: 'Add up the places that hold a 1.' }; },
    (r) => { const want = byte(r, 256 - 110, 256 - 6); return { do: 'set', want, signed: true, ask: `Now the wires are <b>signed</b>. Put <b>${show(want - 256)}</b> on them.`, hint: `The top wire is worth ${MINUS}128 and the rest are worth what they always were. Or write ${256 - want}, flip every bit and add 1.` }; },
    (r) => { const want = byte(r, 256 - 120, 256 - 4); return { do: 'read', want, signed: true, ask: 'Still <b>signed</b>. What number is this?', hint: `Start at ${MINUS}128 for the top wire and climb back up with the others.` }; },
  ];
}

/** @param {number} got the byte on the switches, or the number typed in */
export function check(q, got) {
  const want = value(q.want, q.signed);
  if (!Number.isInteger(got)) return { ok: false, blank: true, say: 'Type a whole number first.' };
  if (q.do === 'set') {
    if (got === q.want) return { ok: true, say: right(q) };
    const have = value(got, q.signed);
    if (q.hex) {
      const [a, b] = hexDigits(got), [c, d] = hexDigits(q.want);
      const side = a !== c && b !== d ? 'Both digits are off.' : a !== c ? 'The right four are fine. Look at the left four.' : 'The left four are fine. Look at the right four.';
      return { ok: false, say: `Those wires say <b>${a}${b}</b>. ${side}` };
    }
    if (q.signed && got === (q.want ^ 255) + 1) return { ok: false, say: `That's <b>${show(have)}</b>. You have the size right. Now make it negative.` };
    if (q.signed && got === ((q.want - 1) & 255)) return { ok: false, say: `That's <b>${show(have)}</b>. You flipped every bit. There's one more step: add 1.` };
    if (q.signed && got === (128 | (256 - q.want))) return { ok: false, say: `That's <b>${show(have)}</b>. The top wire isn't a minus sign, it's worth ${MINUS}128. The others have to climb back up from there.` };
    const by = Math.abs(have - want);
    return { ok: false, say: `Those wires say <b>${show(have)}</b>. That's ${by} ${have < want ? 'short' : 'too much'}.` };
  }
  if (got === want) return { ok: true, say: right(q) };
  if (got === value(q.want, !q.signed)) return { ok: false, say: q.signed ? `That's right if the top wire is worth 128. These wires are signed, so it's worth ${MINUS}128.` : 'That\'s the signed reading. These wires aren\'t signed, so every place counts up.' };
  if (q.signed && got === -want) return { ok: false, say: 'Right size, wrong side of zero. The top wire is 1.' };
  const by = Math.abs(got - want);
  if (by && by <= 128 && (by & (by - 1)) === 0) return { ok: false, say: `Close. You're ${by} ${got < want ? 'short' : 'over'}, which is one whole place. Which wire is worth ${by}?` };
  return { ok: false, say: `Not ${show(got)}. Write down what each 1 is worth, then add.` };
}

/** The sum behind an answer: "128 + 32 + 4 = 164". */
export function sum(byteValue, signed) {
  const parts = [];
  for (let i = 7; i >= 0; i--) if (bit(byteValue, i)) parts.push(show(weight(i, signed)));
  return `${parts.join(' + ')} = ${show(value(byteValue, signed))}`;
}

function right(q) {
  if (q.hex) { const [a, b] = hexDigits(q.want); return `<b>${toBinary(q.want).slice(0, 4)}</b> is ${a} and <b>${toBinary(q.want).slice(4)}</b> is ${b}. No sums needed.`; }
  return `${sum(q.want, q.signed)}.`;
}
