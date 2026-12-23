// Problem bank progress, kept in this browser only: solved problems and code drafts.
const SOLVED = 'chiplore:solved:v1';
const DRAFT = (id) => `chiplore:draft:v1:${id}`;

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

export const solved = () => read(SOLVED, {});
export const isSolved = (id) => !!solved()[id];
export function markSolved(id) {
  const s = solved();
  const first = !s[id];
  s[id] = { at: Date.now(), tries: (s[id]?.tries ?? 0) + 1 };
  write(SOLVED, s);
  try { window.dispatchEvent(new CustomEvent('chiplore:passed', { detail: { id } })); } catch { /* not in a browser */ }
  return first;
}
export const loadDraft = (id) => read(DRAFT(id), null);
export const saveDraft = (id, code) => write(DRAFT(id), code);
export const clearDraft = (id) => { try { localStorage.removeItem(DRAFT(id)); } catch {} };

/**
 * Drafts for code inside a lesson. The starting code is kept beside the draft, so when a
 * lesson's code changes, an old draft doesn't come back to a lesson it no longer fits.
 */
export const lessonDraft = (key, start) => {
  const id = `lesson:${location.pathname}#${key}`;
  const d = loadDraft(id);
  return {
    value: d?.start === start && d.code !== start ? d.code : null,
    save: (code) => (code === start ? clearDraft(id) : saveDraft(id, { start, code })),
    clear: () => clearDraft(id),
  };
};
