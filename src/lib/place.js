// Where a student is in a course: which pages they've opened, which they've finished, what comes next.
// Pure functions, no DOM, no storage. The browser wrapper is src/scripts/place.js. See docs/mastery.md.
//
// This is a bookmark, not a grade. Mastery (src/lib/mastery.js) never reads it.

/** Pages that can be an item in a course. */
export const TRACKED = /^\/(learn\/.+|practice\/.+|gym\/|prove\/|capstones\/.+\/.+|board\/$|silicon\/)/;

/** Pages that are also in the practice bank, the gym or the proof lab, where people pick them in any order. */
const PROBLEM = /^\/(practice|gym|prove)\/./;

/** Pages with nothing to pass: opening one is all there is to do. */
const OPEN_IS_DONE = new Set(['/gym/', '/prove/', '/prove/bench/', '/board/']);

/** Has this result finished the page it happened on? Lessons end on their questions, everything else on a pass. */
export function finishes(path, { kind, ok }, allRight = true) {
  if (!ok) return false;
  return path.startsWith('/learn/') ? kind === 'check' && allRight : kind === 'practice' || kind === 'lab';
}

/** Paths finished before the bookmark existed, read from the solved problems and passed capstone stages. */
export function earlier(solved = {}, stages = {}) {
  return [
    ...Object.keys(solved).map((id) => (/^(gym|prove)\//.test(id) ? `/${id}/` : `/practice/${id}/`)),
    ...Object.keys(stages).map((id) => `/capstones/${id.replace(/\/\d+-/, '/')}/`),
  ];
}

/**
 * What to offer next in one course.
 *   hrefs: the course's pages, in teaching order
 *   opened: { [href]: time }, done: a Set of hrefs
 *   from: where the starting quiz placed them, used until they open something
 * A problem that's solved doesn't move the bookmark: the practice page hands them out in any order, and
 * solving one from unit 1 says nothing about the lessons before it. The last lesson opened decides then.
 * Nor does looking at the gym's list or the board page, which people reach from all over the site.
 * Returns { href, at, resume } or null when the course is finished. `resume` means they were partway
 * through that page; `at` is when they were last in this course (0 if never).
 */
export function upNext(hrefs, opened, done, from = '') {
  const isDone = (h) => done.has(h) || (OPEN_IS_DONE.has(h) && !!opened[h]);
  let last = '';
  const passing = (h) => (PROBLEM.test(h) || OPEN_IS_DONE.has(h)) && isDone(h);
  for (const h of hrefs) if (opened[h] && !passing(h) && opened[h] > (opened[last] ?? 0)) last = h;
  const at = opened[last] ?? 0;
  if (last && !isDone(last)) return { href: last, at, resume: true };
  const i = Math.max(0, hrefs.indexOf(last || from));
  const href = [...hrefs.slice(i), ...hrefs.slice(0, i)].find((h) => !isDone(h));
  return href ? { href, at, resume: false } : null;
}
