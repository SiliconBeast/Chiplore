// "Where does it go wrong first?" The broken design and the working one run on the
// same stimulus. The first moment any watched signal differs is where the bug starts;
// everything after that is the wrong value travelling to an output.

/** Do two values agree? Unknown bits in the reference don't count, and widths may differ (a register can be too narrow). */
export function agrees(want, got) {
  if (want == null || got == null) return true; // the learner renamed or removed it: nothing to compare
  const w = Math.max(want.length, got.length);
  const a = want.padStart(w, '0'), b = got.padStart(w, '0');
  for (let i = 0; i < w; i++) if (a[i] !== 'x' && a[i] !== b[i]) return false;
  return true;
}

/** True where the problem says an output doesn't matter (same `dontcare` rule the judge uses). */
const free = (rule, values) => !!rule && /^[01]+$/.test(values[rule.when] ?? '') && parseInt(values[rule.when], 2) === rule.is;

/** Is `name` wrong at step k? */
export const wrongAt = (user, ref, name, k, dontcare) => !!ref.steps[k] && !free(dontcare?.[name], ref.steps[k].values) && !agrees(ref.steps[k].values[name], user.steps[k].values[name]);

/** For each signal, the first time (ns) it differs from the reference: [{ name, t, got, want }], earliest first. */
export function divergences(user, ref, names, dontcare) {
  const out = [];
  for (const name of names) {
    const i = user.steps.findIndex((s, k) => wrongAt(user, ref, name, k, dontcare));
    if (i >= 0) out.push({ name, t: user.steps[i].t, got: user.steps[i].values[name], want: ref.steps[i].values[name] });
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * Judge a learner's pick: "signal `name` at time `t` is the first wrong value".
 * @returns {{ id: 'right'|'late'|'passenger'|'healthy'|'healthy-late'|'clean', first?: object }}
 */
export function judgePick({ user, ref, names, name, t, dontcare }) {
  const div = divergences(user, ref, names, dontcare);
  if (!div.length) return { id: 'clean' };
  const first = div[0];
  const mine = div.find((d) => d.name === name);
  const at = user.steps.findLastIndex((s) => s.t <= t);
  const wrongHere = at >= 0 && wrongAt(user, ref, name, at, dontcare);
  if (mine && mine.t === first.t && wrongHere) return { id: t - first.t <= user.period ? 'right' : 'late', first: mine };
  if (wrongHere) return { id: 'passenger', first };
  return { id: t >= first.t ? 'healthy-late' : 'healthy', first };
}
