// The daily bug, as this browser knows it: { games: { [day]: { tries: ['L12', 'F0'], marks: 'pf', on } } }.
import { dayOf, isOver } from '../lib/daily/game.js';
import { START } from '../data/daily.js';

const KEY = 'chiplore:daily:v1';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? {}; } catch { return {}; } };

export const today = () => Math.max(1, dayOf(START));
export const games = () => read().games ?? {};
export const game = (day) => games()[day] ?? { tries: [], marks: '' };

/** Add one try. The day it was finished on decides whether it counts for the streak. */
export function addTry(day, what, mark) {
  const all = games(), g = game(day);
  const next = { ...g, tries: [...g.tries, what], marks: g.marks + mark };
  if (isOver(next.marks)) next.on = today();
  try { localStorage.setItem(KEY, JSON.stringify({ games: { ...all, [day]: next } })); } catch { /* private mode: the game still works, it just isn't kept */ }
  return next;
}
