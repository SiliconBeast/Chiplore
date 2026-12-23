// The roadmaps as wiring on a board: six roles leave one connector side by side, and each trace runs through its
// stages to a chip with the job's name on it. Plain geometry, shared by the flat and the 3D drawing, tested in
// tests/figures3d/. x runs along the board, z across it.
export const BOARD = { w: 22.6, d: 7.8 };
const PITCH = 1.12, START = -10.9, OUT = -9.7, END = 8, SWAY = 0.62, JOGS = [[-3.4, -SWAY], [3.6, SWAY]];
const FIRST = -7, LAST = 6.1;

/** Height of the path at x (paths always run left to right). */
function zAt(pts, x) {
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    if (x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1);
  }
  return pts[pts.length - 1][1];
}
/** The part of the path between two x positions. */
function between(pts, x0, x1) {
  return [[x0, zAt(pts, x0)], ...pts.filter(([x]) => x > x0 + 1e-6 && x < x1 - 1e-6), [x1, zAt(pts, x1)]];
}

/** roles: [{ id, stages: [{ units: [...] }] }] → one lane each: its path, the pieces between stages, vias, lamps, chip. */
export function plan(roles) {
  const mid = (roles.length - 1) / 2;
  return roles.map((r, i) => {
    const k = i - mid, near = k * 0.5, lane = k * PITCH + SWAY / 2, turn = Math.abs(lane - near);
    // Corners step along with the lane, so neighbours stay the same distance apart round a bend.
    const step = k * PITCH * 0.414;
    const pts = [[START, near], [OUT - Math.abs(k) * 0.1, near], [OUT - Math.abs(k) * 0.1 + turn, lane]];
    let z = lane;
    for (const [x, dz] of JOGS) { const at = x - step * Math.sign(-dz); pts.push([at, z], [at + Math.abs(dz), z + dz]); z += dz; }
    pts.push([END, z]);
    for (let j = pts.length - 1; j > 0; j--) if (pts[j][0] - pts[j - 1][0] < 1e-6) pts.splice(j, 1); // a lane that needs no bend
    const n = r.stages.length, xs = r.stages.map((_, s) => FIRST + ((LAST - FIRST) * s) / Math.max(1, n - 1));
    return {
      id: r.id, path: pts, chip: [END + 0.95, z],
      vias: xs.map((x) => [x, zAt(pts, x)]),
      runs: xs.map((x, s) => between(pts, s ? xs[s - 1] : START, x)).concat([between(pts, xs[n - 1], END)]),
      lamps: r.stages.map((s, si) => s.units.map((_, u) => { const x = xs[si] + 0.5 + u * 0.58; return [x, zAt(pts, x) - 0.42]; })),
    };
  });
}
/** The lane under a point on the board. */
export function laneAt(lanes, x, z) {
  let best = null, gap = Infinity;
  for (const l of lanes) { const g = Math.abs(zAt(l.path, x) - z); if (g < gap) { gap = g; best = l; } }
  return gap < PITCH * 0.6 ? best.id : null;
}
