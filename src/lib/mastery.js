// Signal lock: the mastery engine. Pure functions, no DOM, no storage.
// The browser wrapper lives in src/scripts/progress.js; tests in tests/mastery.test.js.
//
// A skill has two independent readings, like a real eye diagram:
//   level  (colour)    the highest thing you've proved. It never goes down.
//   lock   (sharpness) how fresh it is. It decays with time and comes back with a review.
//
// See docs/mastery.md for the reasoning behind every number here.

export const DAY = 864e5;

/** Levels, lowest to highest. Same ids as LEVELS in eye.js. */
export const NONE = 0, SIMULATED = 1, SYNTHESIZED = 2, VERIFIED = 3, TAPED = 4;

/** What each kind of result can earn on a pass. A fail on anything still earns Simulated (you tried). */
export const KINDS = {
  check: SIMULATED, //  a quick in-lesson question
  practice: SYNTHESIZED, // an exercise (draw the waveform, build a mux)
  lab: SYNTHESIZED, //  a lab with tests
  quiz: VERIFIED, //    a unit quiz (none yet)
  test: VERIFIED, //    a unit test (none yet; also a step toward Taped out, see below)
  placement: SYNTHESIZED, // the starting quiz (/start/): counts like a practice, so review checks it soon after
  review: NONE, //      a spaced review: refreshes the lock, and is how most skills reach Verified and Taped out
};

/** Results that say you still have it, when they land at review time. A one-question check and the starting quiz are too easy to guess. */
const PROVES = new Set(['practice', 'lab', 'quiz', 'test', 'review']);

/** Review gaps in days. A clean review climbs one rung; a miss drops two. */
export const LADDER = [2, 5, 12, 21, 45, 90, 180];

/** The eye blurs after three weeks, or after the current gap if that's longer (a skill that has stuck earns some slack). */
export const DRIFT_DAYS = 21;

/** Taped out needs one pass that held up at review time, then another at least this long after it. */
export const TAPE_GAP_DAYS = 7;

const HISTORY = 24;

/** A blank record. `tested` is when the skill was Verified, or a unit test passed: the Taped out clock starts there. */
export function blank() {
  return { level: NONE, step: 0, last: 0, due: 0, tested: 0, lapses: 0, reviews: 0, log: [] };
}

/** Accept older shapes: v1 stored { level, at }. */
export function normalize(raw) {
  if (!raw || typeof raw !== 'object') return blank();
  const s = { ...blank(), ...raw };
  if (raw.at && !raw.last) {
    s.last = raw.at;
    s.due = raw.at + LADDER[0] * DAY;
  }
  delete s.at;
  s.level = clampLevel(s.level);
  s.step = Math.max(0, Math.min(LADDER.length - 1, s.step | 0));
  if (!Array.isArray(s.log)) s.log = [];
  return s;
}

const clampLevel = (n) => Math.max(NONE, Math.min(TAPED, Number(n) | 0));

/** Days until the eye starts to blur, from the last clean result. */
export function driftAfter(s) {
  return Math.max(DRIFT_DAYS, LADDER[s.step] ?? DRIFT_DAYS);
}

/**
 * Lock: 1 = sharp, 0 = fully blurred. Flat for the first half of the drift window,
 * then eases down, reaching 0.5 at the drift line and 0 at twice it.
 */
export function lock(s, now = Date.now()) {
  if (!s.last || s.level < SYNTHESIZED) return 1;
  const age = (now - s.last) / DAY;
  const w = driftAfter(s);
  if (age <= w / 2) return 1;
  const t = Math.min(1, (age - w / 2) / (w * 1.5));
  return +(1 - t * t * (3 - 2 * t)).toFixed(3);
}

/** Drifting: you earned it, but haven't touched it in a while. Simulated never drifts (there's nothing to lose yet). */
export function drifting(s, now = Date.now()) {
  return s.level >= SYNTHESIZED && !!s.last && (now - s.last) / DAY > driftAfter(s);
}

/** Due: the spaced-review clock says it's time, even if it hasn't blurred yet. */
export function isDue(s, now = Date.now()) {
  return s.level >= SYNTHESIZED && !!s.due && now >= s.due;
}

/** Everything a view needs for one skill. */
export function status(raw, now = Date.now()) {
  const s = normalize(raw);
  return {
    level: s.level,
    lock: lock(s, now),
    drifting: drifting(s, now),
    due: isDue(s, now),
    dueAt: s.due,
    last: s.last,
    step: s.step,
    lapses: s.lapses,
    reviews: s.reviews,
  };
}

/**
 * Apply one result to a record and return the new record (the input is not changed).
 * result: { kind, ok, score? }. ok defaults to score >= 0.8 when only a score is given.
 */
export function apply(raw, result, now = Date.now()) {
  const s = normalize(raw);
  const kind = result.kind in KINDS ? result.kind : 'check';
  const ok = typeof result.ok === 'boolean' ? result.ok : (result.score ?? 0) >= 0.8;
  const before = s.level;
  const wasDrifting = drifting(s, now);
  const wasDue = isDue(s, now);

  s.log = [...s.log, { t: now, kind, ok: ok ? 1 : 0 }].slice(-HISTORY);

  // Colour: never goes down.
  const earn = ok ? KINDS[kind] : SIMULATED;
  if (earn > s.level) s.level = earn;

  if (kind === 'test' && ok && !s.tested) s.tested = now;

  // Lock and schedule only start once there's something to keep (Synthesized+).
  if (s.level >= SYNTHESIZED) {
    if (ok) {
      // A pass counts as a review only if it lands near or after the due date, so cramming
      // the same exercise five times in an hour doesn't race up the ladder.
      // Reviewing early is fine, it just doesn't climb.
      const counts = wasDue || wasDrifting;
      if (counts && s.last) s.step = Math.min(LADDER.length - 1, s.step + 1);
      // Verified: you passed it, left it alone, and passed it again. Taped out: the same again a week or more later.
      if (counts && PROVES.has(kind)) {
        if (s.level === SYNTHESIZED) s.level = VERIFIED;
        else if (s.level === VERIFIED && s.tested && now - s.tested >= TAPE_GAP_DAYS * DAY) s.level = TAPED;
        if (!s.tested) s.tested = now;
      }
      if (kind === 'review') s.reviews += 1;
      s.last = now;
      s.due = now + LADDER[s.step] * DAY;
    } else if (s.last && (kind === 'review' || wasDue || wasDrifting)) {
      // A miss at review time pulls the next review closer. The colour stays; the lock doesn't refresh.
      // Failing while you're still practising (not due yet) is just learning, so it isn't counted.
      s.lapses += 1;
      s.step = Math.max(0, s.step - 2);
      s.due = now + LADDER[0] * DAY;
    }
  }

  return { record: s, levelUp: s.level > before, from: before, to: s.level, relocked: ok && wasDrifting };
}

/**
 * Order skills for a review session: drifting first (most blurred first), then due (most overdue first),
 * then, if `ahead` is set, the ones coming up soonest. Skills below Synthesized are left out.
 * records: { [id]: record }
 */
export function queue(records, now = Date.now(), { ahead = 0, limit = 12 } = {}) {
  const rows = Object.entries(records)
    .map(([id, r]) => ({ id, ...status(r, now) }))
    .filter((r) => r.level >= SYNTHESIZED);
  const bucket = (r) => (r.drifting ? 0 : r.due ? 1 : 2);
  return rows
    .filter((r) => r.drifting || r.due || (ahead > 0 && r.dueAt - now <= ahead * DAY))
    .sort((a, b) => bucket(a) - bucket(b) || (bucket(a) === 0 ? a.lock - b.lock || a.last - b.last : a.dueAt - b.dueAt))
    .slice(0, limit);
}

/** Small summary for headers and badges. */
export function summary(records, now = Date.now()) {
  let earned = 0, drift = 0, due = 0, next = Infinity;
  for (const r of Object.values(records)) {
    const s = status(r, now);
    if (s.level >= VERIFIED) earned += 1;
    if (s.drifting) drift += 1;
    else if (s.due) due += 1;
    else if (s.level >= SYNTHESIZED && s.dueAt) next = Math.min(next, s.dueAt);
  }
  return { earned, drifting: drift, due, waiting: drift + due, nextAt: Number.isFinite(next) ? next : 0 };
}
