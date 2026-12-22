// Small sequential models for the latch and register explorables.

/**
 * One latch, and two latches back to back, over a list of time slots.
 * clk and d are 0/1 per slot; everything starts at 0. d for a slot is applied at the slot's
 * start, so a d that changes together with the clock edge arrives too late for that edge.
 * Returns { latch, master, q }, one value per slot.
 */
export function latches(clk, d) {
  const latch = [], master = [], q = [];
  for (let i = 0; i < clk.length; i++) {
    latch[i] = clk[i] ? d[i] : latch[i - 1] ?? 0;
    master[i] = clk[i] ? master[i - 1] ?? 0 : d[i];
    q[i] = clk[i] ? master[i] : q[i - 1] ?? 0;
  }
  return { latch, master, q };
}

/** How many times a signal changes value. */
export const changes = (s) => s.reduce((n, v, i) => n + (i > 0 && v !== s[i - 1] ? 1 : 0), 0);

/** What sits at the d input of each of four flip-flops, bit 0 first. */
export function nextBits(mode, q, { load = [0, 0, 0, 0], din = 0 } = {}) {
  if (mode === 'load') return [...load];
  if (mode === 'shift') return [din, q[0], q[1], q[2]];
  let carry = 1; // counting: a bit flips when every bit below it is 1
  return q.map((b) => { const n = b ^ carry; carry &= b; return n; });
}
export const toNumber = (q) => q.reduce((n, b, i) => n + (b << i), 0);
