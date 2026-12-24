// Dice for the drills. Everything takes `r`, a function that returns 0 to 1, so a test (or ?seed=7) gets the same round twice.
import { rng } from '../explorables/kit.js';
export { rng };

/** A whole number from lo to hi, both included. */
export const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
export const pick = (r, list) => list[Math.floor(r() * list.length)];
export function shuffle(r, list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
