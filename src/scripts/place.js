// The bookmark: remembers which course pages were opened and finished, in this browser only.
// Base.astro calls track() on every page; the home page and course pages call next().
import { TRACKED, earlier, finishes, upNext } from '../lib/place.js';
import { solved } from './practice-store.js';
import { passed } from './capstone-store.js';

const KEY = 'chiplore:place:v1';
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

function load() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null');
    return { opened: p?.opened ?? {}, done: p?.done ?? {} };
  } catch { return { opened: {}, done: {} }; }
}
function mark(list, path) {
  const p = load();
  p[list][path] = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ }
}
/** '/Chiplore/learn/x/' -> '/learn/x/' */
const local = (path) => (path.startsWith(BASE) ? path.slice(BASE.length) : path).replace(/\/?$/, '/');

export function track() {
  const path = local(location.pathname);
  if (!TRACKED.test(path)) return;
  mark('opened', path);
  window.addEventListener('chiplore:mastery', (e) => {
    const allRight = [...document.querySelectorAll('[data-quiz] [data-right]')].every((el) => !el.hidden);
    if (e.detail && finishes(path, e.detail, allRight)) mark('done', path);
  });
  // Moving on with "Next" counts too: the question at the end is optional.
  document.querySelector('[data-lesson-next]')?.addEventListener('click', () => mark('done', path));
}

/** What to offer next in a course, given its pages in order. See upNext() in src/lib/place.js. */
export function next(hrefs) {
  const { opened, done } = load();
  let from = '';
  try { from = local(JSON.parse(localStorage.getItem('chiplore:placement:v1') || 'null')?.href || '/'); } catch { /* no quiz taken */ }
  return upNext(hrefs, opened, new Set([...Object.keys(done), ...earlier(solved(), passed())]), from);
}

/** Forget everything (the "Clear it" link on the review page). */
export function clearPlace() {
  try { localStorage.removeItem(KEY); } catch { /* nothing to do */ }
}
