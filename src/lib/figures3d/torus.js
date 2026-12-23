// A Karnaugh map that rolls up: flat sheet, then a tube (top meets bottom), then a ring (left meets right).
// Plain math, tested in tests/figures3d/. u and v run -0.5..0.5 across and up the map.
const TAU = Math.PI * 2, R = 1.05, A = 0.52;
/** tube, ring: 0 to 1, how far each fold has gone. */
export function bend(u, v, tube, ring) {
  const w = TAU * R, h = TAU * A * (1 + 0.28 * (1 - tube)); // a little taller while it's flat, so the squares look square
  let y = v * h, z = 0;
  if (tube > 1e-3) { const r = h / (TAU * tube), t = v * TAU * tube; y = r * Math.sin(t); z = -r * (1 - Math.cos(t)); }
  if (ring < 1e-3) return [u * w, y, z];
  const mid = -A * tube, r = w / (TAU * ring), t = u * TAU * ring; // bend about an axis r behind the tube's middle
  return [Math.sin(t) * (r + z - mid), y, Math.cos(t) * (r + z - mid) - r + mid];
}
/** Middle of a set of map columns or rows, going round the edge if that's shorter. */
export function middle(list) {
  if (list.length === 2 && list[0] === 0 && list[1] === 3) return 4;
  return (list[0] + list[list.length - 1] + 1) / 2;
}
