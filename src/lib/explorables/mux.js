// A 4-to-1 multiplexer seen from inside: a decoder, four ANDs and an OR.
export function muxInside(d, sel) {
  const lines = [0, 1, 2, 3].map((i) => (i === sel ? 1 : 0));
  const gated = lines.map((l, i) => l & d[i]);
  return { lines, gated, y: gated.some(Boolean) ? 1 : 0 };
}
