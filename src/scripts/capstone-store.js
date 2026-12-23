// Capstone progress, kept in this browser only. For each stage we keep the code that
// last passed it, because later stages build on the parts you wrote earlier.
// Drafts (code still being worked on) use the problem bank's draft store.
const PASSED = 'chiplore:capstones:v1';
const PREFS = 'chiplore:capstones:prefs:v1';

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

/** { 'video/01-sync-timing': { code, at } } */
export const passed = () => read(PASSED, {});
export const hasPassed = (id) => !!passed()[id];

export function markPassed(id, code) {
  const all = passed();
  const first = !all[id];
  all[id] = { code, at: Date.now() };
  write(PASSED, all);
  try { window.dispatchEvent(new CustomEvent('chiplore:passed', { detail: { id } })); } catch { /* not in a browser */ }
  return first;
}

/** Whether a capstone builds on the learner's own parts ('mine', the default) or on ours ('ours'). */
export const partsChoice = (capstone) => read(PREFS, {})[capstone] ?? 'mine';
export function setPartsChoice(capstone, v) {
  const p = read(PREFS, {});
  p[capstone] = v;
  write(PREFS, p);
}

/**
 * The library for a stage: for each earlier stage, the learner's passing code if they
 * have it and want it, otherwise our reference.
 * @param {{ id: string, top: string, solution: string }[]} earlier  earlier stages, in order
 * @returns {{ files: Record<string,string>, parts: { id: string, top: string, whose: 'mine'|'ours' }[] }}
 */
export function libraryFor(capstone, earlier) {
  const mine = partsChoice(capstone) === 'mine';
  const all = passed();
  const files = {};
  const parts = [];
  for (const s of earlier) {
    const own = mine ? all[s.id]?.code : null;
    files[`${s.top}.v`] = own ?? s.solution;
    parts.push({ id: s.id, top: s.top, whose: own ? 'mine' : 'ours' });
  }
  return { files, parts };
}
