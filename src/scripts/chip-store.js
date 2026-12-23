// "Your chip", as this browser knows it. What's on the die is worked out from the problems and stages passed here
// (practice-store.js, capstone-store.js). Only the name and which blocks you've already seen land are kept.
import { passed } from './capstone-store.js';
import { solved } from './practice-store.js';
import { cleanName } from '../lib/chip/share.js';

const KEY = 'chiplore:chip:v1';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? {}; } catch { return {}; } };
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...v })); } catch { /* private mode */ } };

export const placedIds = () => new Set([...Object.keys(passed()), ...Object.keys(solved())]);
export const chipName = () => cleanName(read().name);
export const setChipName = (name) => write({ name: cleanName(name) });
export const seenIds = () => new Set(read().seen ?? []);
export const markSeen = (ids) => write({ seen: [...ids] });
