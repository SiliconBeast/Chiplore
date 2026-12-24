// Local-only progress and the public mastery API. Nothing leaves the browser.
//
//   import { record } from '../scripts/progress.js';
//   record('the-d-flip-flop', { kind: 'practice', ok: true });
//
// Other parts of the site (problem bank, lessons, labs) should only ever call record(),
// get(), all() and onChange(). The rules live in src/lib/mastery.js. See docs/mastery.md.
import { glyph, eyeParams, eyePath, LEVELS } from '../lib/eye.js';
import { apply, normalize, status, queue, summary, SIMULATED, SYNTHESIZED } from '../lib/mastery.js';

// Skills that were recorded under a name no course uses. Progress moves to the skill they meant.
const RENAMED = { 'clock-domain-crossing': 'multi-bit-crossings', 'rising-edge-detector': 'clocks-and-edges' };

const KEY = 'chiplore:mastery:v2';
const OLD_KEY = 'chiplore:progress:v1';
const EVENT = 'chiplore:mastery';

function load() {
  try {
    const now = localStorage.getItem(KEY);
    if (now) return renamed(JSON.parse(now) || {});
    // One-time move from v1 ({ level, at }). The old key is left alone in case of a rollback.
    const old = JSON.parse(localStorage.getItem(OLD_KEY) || '{}') || {};
    const moved = Object.fromEntries(Object.entries(old).map(([id, r]) => [id, normalize(r)]));
    if (Object.keys(moved).length) save(moved);
    return moved;
  } catch {
    return {};
  }
}
function renamed(data) {
  for (const [from, to] of Object.entries(RENAMED)) {
    if (!data[from]) continue;
    data[to] ??= data[from];
    delete data[from];
  }
  return data;
}
function save(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private mode: progress just won't stick */ }
}

/** Every stored record, keyed by skill id. */
export function all() {
  return load();
}

/** Status of one skill: { level, lock, drifting, due, dueAt, last, ... }. */
export function get(id, now = Date.now()) {
  return status(load()[id], now);
}

/**
 * Record one result for a skill. This is the API for everything that tests a learner.
 *   kind: 'check' | 'practice' | 'lab' | 'quiz' | 'test' | 'placement' | 'review'
 *   ok:   passed or not (or pass `score` 0..1; 0.8 and up counts as a pass)
 * Returns { levelUp, from, to, relocked } and redraws every glyph on the page.
 */
export function record(id, result) {
  if (!id) return { levelUp: false, from: 0, to: 0, relocked: false };
  const data = load();
  const out = apply(data[id], result);
  data[id] = out.record;
  save(data);
  const detail = { id, kind: result.kind, ok: data[id].log.at(-1)?.ok === 1, ...out, status: status(out.record) };
  delete detail.record;
  paint(document, { animate: id });
  try { window.dispatchEvent(new CustomEvent(EVENT, { detail })); } catch { /* old browser */ }
  return detail;
}

/** Old API, kept so nothing breaks: raise(id, 1) = a try, raise(id, 2) = a pass, raise(id, 3) = quiz pass. */
export function raise(id, level) {
  const kind = level >= 3 ? 'quiz' : level >= 2 ? 'practice' : 'check';
  return record(id, { kind, ok: level >= (kind === 'check' ? SIMULATED : SYNTHESIZED) }).levelUp;
}

/** Skills to review now, most urgent first. */
export function reviewQueue(opts) {
  return queue(load(), Date.now(), opts);
}

/** { earned, drifting, due, waiting, nextAt } across all skills. */
export function overview() {
  return summary(load());
}

/** Run fn on every change, including changes from other tabs. Returns an unsubscribe function. */
export function onChange(fn) {
  const local = (e) => fn(e.detail);
  const other = (e) => { if (e.key === KEY) { paint(); fn(null); } };
  window.addEventListener(EVENT, local);
  window.addEventListener('storage', other);
  return () => { window.removeEventListener(EVENT, local); window.removeEventListener('storage', other); };
}

/** How you like the pages laid out, and what this browser has downloaded. Not progress, so clearing leaves them. */
const KEEP = ['chiplore:split:v1', 'chiplore:capstones:prefs:v1', 'chiplore:board', 'chiplore:offline-ready', 'chiplore:update-later'];

/** Wipe everything a student has made here: progress, solved problems, passed stages, the bookmark and saved code. */
export function reset() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('chiplore:') && !KEEP.includes(k)) localStorage.removeItem(k);
  } catch { /* nothing to do */ }
  paint();
  try { window.dispatchEvent(new CustomEvent(EVENT, { detail: null })); } catch { /* old browser */ }
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t) => 1 - Math.pow(1 - t, 3);

/**
 * The lock animation: the eye opens (noise and jitter shrink) over the morph duration,
 * the way a scope's eye opens when you fix a link. Colour changes at the end, never before.
 */
function tween(path, from, to, color, ms = 450) {
  if (reduced()) return;
  const t0 = performance.now();
  const step = (t) => {
    const k = ease(Math.min(1, (t - t0) / ms));
    path.setAttribute('d', eyePath(from.dx + (to.dx - from.dx) * k, from.dy + (to.dy - from.dy) * k));
    path.setAttribute('stroke-opacity', String(from.opacity + (to.opacity - from.opacity) * k));
    if (k < 1) requestAnimationFrame(step);
    else path.setAttribute('stroke', color);
  };
  requestAnimationFrame(step);
}

/** Redraw every mastery glyph on the page from stored progress. */
export function paint(root = document, { animate = '' } = {}) {
  const data = load();
  const st = (id) => status(data[id]);
  root.querySelectorAll('svg.eye[data-skill]').forEach((svg) => {
    const id = svg.dataset.skill;
    const s = st(id);
    const g = glyph(s.level, s.lock);
    const path = svg.querySelector('path');
    if (!path) return;
    const prev = svg.dataset.at ? JSON.parse(svg.dataset.at) : null;
    const next = { ...eyeParams(s.level, s.lock), level: s.level };
    svg.dataset.at = JSON.stringify(next);
    if (animate === id && prev && (prev.dx !== next.dx || prev.dy !== next.dy)) {
      path.setAttribute('stroke', LEVELS[Math.max(prev.level, 0)].color);
      tween(path, prev, next, g.color);
    } else {
      path.setAttribute('d', g.d);
      path.setAttribute('stroke', g.color);
      path.setAttribute('stroke-opacity', String(g.opacity));
    }
    svg.classList.toggle('is-drifting', s.drifting);
    const name = svg.getAttribute('aria-label')?.split(':')[0] ?? 'Skill';
    svg.setAttribute('aria-label', `${name}: ${g.label}`);
  });
  root.querySelectorAll('[data-stage]').forEach((el) => {
    const ids = el.dataset.stage.split(',');
    el.classList.toggle('is-done', ids.every((id) => st(id).level >= SYNTHESIZED));
  });
  root.querySelectorAll('[data-skill-count]').forEach((el) => {
    const ids = el.dataset.skillCount.split(',');
    const n = ids.filter((id) => st(id).level >= SYNTHESIZED).length;
    el.textContent = `${n}/${ids.length}`;
  });
  root.querySelectorAll('[data-review-count]').forEach((el) => {
    const n = summary(data).waiting;
    el.textContent = n ? String(n) : '';
    el.hidden = !n;
  });
}
