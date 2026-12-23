// Where the camera is and how it turns. Plain math, tested in tests/figures3d/.
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** How far back the camera has to be for `size` = [across, up and down] to fit. fov is vertical, in degrees. */
export function fit(size, fov, aspect) {
  const t = 2 * Math.tan((fov * Math.PI) / 360);
  return Math.max(size[1] / t, size[0] / (t * aspect));
}

/** Camera position on a sphere: az turns left and right, pol is 0 looking straight down and π/2 from the side. */
export function eye({ az, pol }, dist, at = [0, 0, 0]) {
  return [at[0] + Math.sin(az) * Math.sin(pol) * dist, at[1] + Math.cos(pol) * dist, at[2] + Math.cos(az) * Math.sin(pol) * dist];
}

/** One step of an exponential ease that lands exactly. */
export function approach(from, to, dt, rate = 8) {
  const d = to - from;
  return Math.abs(d) < 1e-3 ? to : from + d * (1 - Math.exp(-dt * rate));
}

/** Position a fraction f along a polyline of 3D points. */
export function alongPath(pts, f) {
  const seg = pts.slice(1).map((p, i) => Math.hypot(...p.map((v, k) => v - pts[i][k])));
  let s = clamp(f, 0, 1) * seg.reduce((a, b) => a + b, 0), i = 0;
  while (i < seg.length - 1 && s > seg[i]) s -= seg[i++];
  const k = seg[i] ? s / seg[i] : 0;
  return pts[i].map((v, j) => v + (pts[i + 1][j] - v) * k);
}
