// Mastery glyph: a tiny eye diagram. Colour = highest level earned,
// sharpness = how fresh the skill is. Shared by the server (Astro) and the browser.

export const LEVELS = [
  { id: 0, key: 'none', name: 'Not started', rule: 'Nothing yet.', dx: 0, dy: -1, color: '#3A4A5E', opacity: 1 },
  { id: 1, key: 'simulated', name: 'Simulated', rule: 'You tried the practice.', dx: 64, dy: 76, color: '#8A94A6', opacity: 1 },
  { id: 2, key: 'synthesized', name: 'Synthesized', rule: 'You passed the practice.', dx: 34, dy: 40, color: '#2C9A66', opacity: 1 },
  { id: 3, key: 'verified', name: 'Verified', rule: 'You passed it again when its review came due.', dx: 8, dy: 9, color: '#3FBF86', opacity: 1 },
  { id: 4, key: 'taped', name: 'Taped out', rule: 'You passed it once more, a week or more after that.', dx: 2, dy: 2, color: '#E7A93A', opacity: 1 },
];

const NOISE = (() => {
  let seed = 7;
  const out = [];
  for (let i = 0; i < 400; i++) {
    seed = (seed * 16807) % 2147483647;
    out.push((seed / 2147483647) * 2 - 1);
  }
  return out;
})();

/** SVG path data for a 40×24 eye diagram with the given jitter (dx) and noise (dy). */
export function eyePath(dx, dy) {
  if (dy < 0) return 'M1 12H39';
  const a = (dy / 90) * 5;
  const j = (dx / 64) * 3.2;
  let d = '';
  let n = 0;
  for (let r = 0; r < 2; r++) {
    for (let x = 0; x < 8; x++) {
      const A = (x >> 2) & 1, B = (x >> 1) & 1, C = x & 1;
      const ox = NOISE[100 + n] * j;
      const oy = NOISE[160 + n] * a;
      n++;
      const y = (v) => ((v ? 5 : 19) + oy).toFixed(1);
      const c1 = 6 + ox, c2 = 34 + ox;
      d += `M0 ${y(A)}H${(c1 - 4).toFixed(1)}C${c1.toFixed(1)} ${y(A)} ${c1.toFixed(1)} ${y(B)} ${(c1 + 4).toFixed(1)} ${y(B)}`;
      d += `H${(c2 - 4).toFixed(1)}C${c2.toFixed(1)} ${y(B)} ${c2.toFixed(1)} ${y(C)} ${(c2 + 4).toFixed(1)} ${y(C)}H40`;
    }
  }
  return d;
}

/** How far a fully unlocked eye closes, added on top of the level's own jitter and noise. */
export const BLUR = { dx: 40, dy: 48, fade: 0.35 };

/** Jitter, noise and opacity for a level at a given lock (1 sharp, 0 blurred). Used for tweening too. */
export function eyeParams(level = 0, lockValue = 1) {
  const L = LEVELS[Math.max(0, Math.min(4, level))];
  if (L.id === 0) return { dx: L.dx, dy: L.dy, opacity: 1 };
  const k = 1 - Math.max(0, Math.min(1, lockValue));
  return { dx: L.dx + k * BLUR.dx, dy: L.dy + k * BLUR.dy, opacity: 1 - k * BLUR.fade };
}

/**
 * Everything needed to draw one skill's glyph.
 * The second argument is a lock value (0..1), or a boolean for the old "drifting" flag (drifting = 0.5).
 */
export function glyph(level = 0, lockOrDrifting = 1) {
  const L = LEVELS[Math.max(0, Math.min(4, level))];
  const lk = typeof lockOrDrifting === 'boolean' ? (lockOrDrifting ? 0.5 : 1) : lockOrDrifting;
  const p = eyeParams(L.id, lk);
  const drifting = L.id > 0 && lk <= 0.5;
  return {
    d: eyePath(p.dx, p.dy),
    color: L.color,
    opacity: +p.opacity.toFixed(3),
    label: drifting ? `${L.name}, drifting` : L.name,
  };
}
