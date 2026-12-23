// The rules of the daily bug: which day it is, how a game goes, streaks, and the result people share.
// Plain functions, no page and no storage. Tested in tests/daily/.
export const TRIES = 6;

/**
 * One letter per try:
 *   c clear    the line is fine, and nothing it decides ever goes wrong
 *   p passing  what it decides goes wrong, because of something before it
 *   n close    it decides the signal where the trouble starts, but it isn't the broken line
 *   f found    the broken line
 *   x a fix that doesn't work
 *   w the fix that does
 */
export const LETTER = { clear: 'c', passing: 'p', close: 'n', found: 'f' };
const SQUARE = { c: '⬛', p: '🟨', n: '🟧', f: '🟩', x: '🟥', w: '🟩' };

/** Day 1 is `start`, and the day changes at midnight where the player is. */
export function dayOf(start, now = new Date()) {
  const [y, m, d] = start.split('-').map(Number);
  return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(y, m - 1, d)) / 864e5) + 1;
}
/** The date of a day number, at noon so no clock change can move it. */
export function dateOf(start, day) {
  const [y, m, d] = start.split('-').map(Number);
  return new Date(y, m - 1, d + day - 1, 12);
}
/** Which entry of the calendar a day uses. After the last one it starts over. */
export const slotOf = (day, count) => (day - 1) % count;
/** ms until the next one. */
export const untilNext = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now;

/** Where a game stands, from its letters. */
export function stage(marks = '') {
  if (marks.includes('w')) return 'won';
  if (marks.length >= TRIES) return 'lost';
  return marks.includes('f') ? 'fix' : 'find';
}
export const isOver = (marks) => ['won', 'lost'].includes(stage(marks));

/** games: { [day]: { marks, on } }, where `on` is the day it was finished. Only same-day wins feed the streak. */
export function stats(games, today) {
  const over = Object.entries(games).filter(([, g]) => isOver(g.marks)).map(([d, g]) => ({ day: Number(d), won: stage(g.marks) === 'won', onTime: g.on === Number(d), tries: g.marks.length }));
  const run = new Set(over.filter((g) => g.won && g.onTime).map((g) => g.day));
  let streak = 0, best = 0;
  // Today still counts as open until it's been lost, so yesterday's streak stands until midnight.
  for (let d = run.has(today) || over.some((g) => g.day === today && g.onTime) ? today : today - 1; run.has(d); d--) streak++;
  for (const d of run) if (!run.has(d - 1)) { let n = 1; while (run.has(d + n)) n++; best = Math.max(best, n); }
  const spread = Object.fromEntries([...Array(TRIES - 1)].map((_, i) => [i + 2, 0]));
  for (const g of over) if (g.won) spread[g.tries]++;
  return { played: over.length, won: over.filter((g) => g.won).length, streak, best, spread };
}

/** The squares, with a wrench between finding the line and fixing it. */
export const squares = (marks) => [...marks].map((m) => SQUARE[m] + (m === 'f' ? '🔧' : '')).join('').replace(/🔧$/, '');

/** What goes on the clipboard. It gives nothing away. */
export const shareText = (day, marks, url) => `The daily bug #${day} · ${stage(marks) === 'won' ? marks.length : 'X'}/${TRIES}\n${squares(marks)}\n${url}`;
