// Where the steps of a roadmap stand. Plain geometry, tested in tests/figures3d/. x runs right, y up, z towards you.
export const STEP = { w: 3.1, d: 3.1, h: 0.5 };
const TOP = 1.22; // the last step, where the finished thing stands, is bigger

/** n steps, the finished one included. Wide screens climb to the right; narrow ones zigzag away from you. */
export function steps(n, narrow) {
  const mid = (n - 1) / 2;
  return Array.from({ length: n }, (_, i) => {
    const big = i === n - 1 ? TOP : 1;
    const at = narrow ? [(i % 2 ? 1 : -1) * 1.95, (i - mid) * 1.5, (mid - i) * 2.5] : [(i - mid) * 3.95 + (big > 1 ? 0.35 : 0), (i - mid) * 0.46, (mid - i) * 0.12];
    return { at, scale: big, w: STEP.w * big, d: STEP.d * big };
  });
}
/** The wire from one step up to the next: it leaves the top of one, arcs over the gap and lands on the other. */
export function wire(a, b, narrow, points = 24) {
  const dx = b.at[0] - a.at[0], side = Math.sign(dx);
  const p = narrow ? [a.at[0] + side * (a.w / 2 - 0.25), a.at[1], a.at[2] - a.d / 2 + 0.3] : [a.at[0] + a.w / 2 - 0.2, a.at[1], a.at[2] + a.d / 2 - 0.3];
  const q = narrow ? [b.at[0] - side * (b.w / 2 - 0.25), b.at[1], b.at[2] + b.d / 2 - 0.3] : [b.at[0] - b.w / 2 + 0.2, b.at[1], b.at[2] + b.d / 2 - 0.3];
  return Array.from({ length: points + 1 }, (_, i) => { const t = i / points, s = t; return [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s + Math.sin(Math.PI * t) * 0.62, p[2] + (q[2] - p[2]) * s]; });
}
/** The first stage you haven't finished, or the number of stages when they're all done. Stages with nothing written yet are passed over. */
export const upNext = (done, empty = []) => { const i = done.findIndex((d, k) => !d && !empty[k]); return i < 0 ? done.length : i; };
