// One serial frame, and a receiver whose clock doesn't quite match the sender's.
// Time is counted in the sender's bits: 0 to 1 is the start bit, 9 to 10 the stop bit, and the next frame follows at 10.
export const BITS = ['start', 'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'stop'];

/** The ten bits of a frame, first one out first. */
export const frame = (byte) => [0, ...Array.from({ length: 8 }, (_, i) => (byte >> i) & 1), 1];

/** The line at time t, with the same byte sent over and over. Before 0 it idles at 1. */
export const level = (byte, t) => (t < 0 ? 1 : frame(byte)[Math.floor(t) % 10]);

/**
 * Where a receiver looks, and what it gets.
 * @param {number} fast  how much faster the sender's bits come than the receiver expects: 0.03 is 3% fast
 * @param {number} at    where in a bit it aims: 0.5 is the middle
 */
export function receive(byte, fast = 0, at = 0.5) {
  const looks = BITS.map((name, k) => {
    const t = (k + at) * (1 + fast), hit = Math.floor(t + 1e-9);
    return { name, k, t, hit, v: level(byte, t + 1e-9), slipped: hit !== k };
  });
  const got = looks.slice(1, 9).reduce((n, l, i) => n + (l.v << i), 0);
  return { looks, got, stop: looks[9].v, slipped: looks.filter((l) => l.slipped).length, ok: looks.every((l) => !l.slipped) };
}

/** How far off the sender may be, slow and fast, before a look lands in the wrong bit. */
export const margin = (at = 0.5) => ({ slow: 9 / (9 + at) - 1, fast: 10 / (9 + at) - 1 });

/** Clocks to count for one bit, and how far off the rate comes out (0.01 is 1% fast). */
export function divide(hz, baud) {
  const n = Math.max(1, Math.round(hz / baud));
  return { n, off: hz / n / baud - 1 };
}

export const show = (b) => (b > 32 && b < 127 ? String.fromCharCode(b) : b === 32 ? 'a space' : `the byte ${b.toString(16).toUpperCase().padStart(2, '0')}`);
