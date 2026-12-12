// The starting quiz: which unit should a student begin with? Pure functions, no DOM.
// The page is src/pages/start.astro, the questions are in src/data/placement.js,
// tests in tests/placement.test.js. See docs/placement.md.
//
// How a run goes:
//   - It starts at one unit of the route (the first, or further in if the student says
//     they already do this work).
//   - Each unit asks two questions. Both right clears the unit; a miss stops it.
//   - Clearing a unit moves up to the next one. The first unit that isn't cleared is
//     where the student starts.
//   - If the very first unit it tried isn't cleared and it wasn't the bottom one, the run
//     steps back down until it finds a unit the student clears (or reaches the bottom).
//     Starting further in should never strand anyone above their head.

/** Index into the route where the quiz starts, from a background's `at` (0..1). */
export function startIndex(routeLength, at) {
  if (at == null || routeLength <= 0) return 0;
  return Math.max(0, Math.min(routeLength - 1, Math.floor(routeLength * at)));
}

/** A new run over a route of `n` units, starting at unit `from`. */
export function begin(n, from = 0) {
  return { n, from, i: from, dir: 1, q: 0, cleared: [], missed: [], answers: [], done: n === 0, start: n === 0 ? 0 : -1 };
}

/** What to ask now: { unit, q } or null when the run is over. */
export function current(run) {
  return run.done ? null : { unit: run.i, q: run.q };
}

/** Record one answer (`ok` true or false; "not sure" counts as false). Returns a new run. */
export function answer(run, ok, perUnit = 2) {
  if (run.done) return run;
  const r = { ...run, cleared: [...run.cleared], missed: [...run.missed], answers: [...run.answers, { unit: run.i, q: run.q, ok: !!ok }] };
  if (ok && r.q + 1 < perUnit) { r.q += 1; return r; }
  r.q = 0;
  if (ok) r.cleared.push(r.i); else r.missed.push(r.i);

  if (r.dir === 1) {
    if (ok) {
      if (r.i + 1 >= r.n) return finish(r, r.n);
      r.i += 1;
      return r;
    }
    // Missed the very first unit we tried, and there's something below it: step down.
    if (r.i === r.from && r.from > 0 && r.cleared.length === 0) { r.dir = -1; r.i -= 1; return r; }
    return finish(r, r.i);
  }
  // Stepping down: stop at the first unit they clear, start just above it.
  if (ok) return finish(r, r.i + 1);
  if (r.i === 0) return finish(r, 0);
  r.i -= 1;
  return r;
}

function finish(r, start) {
  r.done = true;
  r.start = start;
  return r;
}

/**
 * Sort every unit of the route for the results map:
 *   'cleared'  answered both questions right
 *   'assumed'  below a cleared unit and never asked (the student said they'd done it)
 *   'start'    where to begin (absent when they cleared the whole route)
 *   'ahead'    everything after that
 */
export function outcome(run) {
  const cleared = new Set(run.cleared);
  return Array.from({ length: run.n }, (_, i) => {
    if (cleared.has(i)) return i < run.start ? 'cleared' : 'ahead';
    if (i < run.start) return 'assumed';
    if (i === run.start) return 'start';
    return 'ahead';
  });
}

/** A small seeded shuffle, so options come out the same way every time for the same question. */
export function shuffle(options, answerIndex, seed) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const order = options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    const j = h % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { options: order.map((i) => options[i]), answer: order.indexOf(answerIndex) };
}
