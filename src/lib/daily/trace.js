// A recorded run, small enough to put 42 days of them in the offline copy of the site: for each
// signal, only the steps where it changes. packed.v[name] = [step, value, step, value, ...]

export function packTrace(trace, names) {
  const v = {};
  for (const name of names) {
    let was;
    v[name] = trace.steps.flatMap((s, i) => (s.values[name] === was ? [] : [i, (was = s.values[name])]));
  }
  return { t: trace.steps.map((s) => s.t), v };
}

/** Back to what the wave view and the tracer read. `about` is the part every run of a design shares. */
export function unpackTrace(packed, about) {
  const now = {}, at = Object.fromEntries(Object.keys(packed.v).map((n) => [n, 0]));
  const steps = packed.t.map((t, i) => {
    for (const [n, list] of Object.entries(packed.v)) if (list[at[n]] === i) { now[n] = list[at[n] + 1]; at[n] += 2; }
    return { t, values: { ...now } };
  });
  return { signals: about.signals, period: about.period, clock: about.clock, cycles: { length: about.cycles }, steps };
}
