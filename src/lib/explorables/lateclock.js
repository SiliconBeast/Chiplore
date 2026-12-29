// A 4-bit counter goes from 7 to 8, and a second register has to copy it. What it gets depends on when its clock arrives.
// The delays are ones nextpnr reported for small designs on an iCE40UP5K: 1.39 ns out of a flip-flop, then 0.66 to 3 ns of wire.
export const TCQ = 1.39;
const WIRE = [0.66, 1.76, 2.3, 3.0];
/** Bit i of the counter leaves 7 and becomes 8 at this moment, in ns after the clock edge. */
export const ARRIVE = WIRE.map((w) => TCQ + w);
export const FROM = 7, TO = 8;
/** A flip-flop needs its input still for about this long on either side of its edge. */
export const EDGE = 0.12;

/** What a register clocked at time t reads: each bit old, new, or caught in the act. */
export function capture(t) {
  const bits = ARRIVE.map((a, i) => (Math.abs(t - a) < EDGE ? 'x' : (((t < a ? FROM : TO) >> i) & 1)));
  const unsure = bits.includes('x'), value = unsure ? null : bits.reduce((n, b, i) => n + (b << i), 0);
  return { bits, value, kind: unsure ? 'caught' : value === FROM ? 'right' : value === TO ? 'next' : 'mixed' };
}
