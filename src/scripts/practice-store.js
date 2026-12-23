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
