// Guessing branches. Each predictor sees one conditional branch at a time, in program order,
// and says whether it'll go before being told. Counters are kept per branch address, and start
// where a real table does after a reset: at "no".
export const PREDICTORS = [
  { id: 'no', name: 'Never', note: 'Carry on to pc + 4 every time. This is what your CPU does.', make: () => ({ guess: () => false, learn: () => {} }) },
  { id: 'back', name: 'Backwards goes, forwards doesn’t', note: 'A branch that goes backwards is probably the end of a loop.', make: () => ({ guess: (b) => b.back, learn: () => {} }) },
  { id: 'last', name: 'Same as last time', note: 'One bit for each branch: did it go last time?', make: () => { const t = new Map(); return { guess: (b) => t.get(b.pc) ?? false, learn: (b) => t.set(b.pc, b.taken) }; } },
  { id: 'two', name: 'Two bits', note: 'A counter from 0 to 3 for each branch. It says yes at 2 and up, so it takes two surprises to change its mind.', make: () => { const t = new Map(); return { guess: (b) => (t.get(b.pc) ?? 0) >= 2, learn: (b) => t.set(b.pc, Math.max(0, Math.min(3, (t.get(b.pc) ?? 0) + (b.taken ? 1 : -1)))) }; } },
];

/** Every conditional branch a program runs, in order, from runModel()'s log. */
export const branchesOf = (log) => log.filter((s) => s.c.branch).map((s) => ({ pc: s.pc, back: (s.imm | 0) < 0, taken: s.taken, name: s.d.name }));

/** Guess them all. @returns one entry per branch, with what was guessed */
export function predictAll(list, id) {
  const p = PREDICTORS.find((q) => q.id === id).make();
  return list.map((b) => { const guess = p.guess(b); p.learn(b); return { ...b, guess, ok: guess === b.taken }; });
}

/** One backwards branch whose fate is spelled out: T for each time it goes, - for each it doesn't. */
export const fromText = (s) => [...s.toUpperCase()].filter((c) => c === 'T' || c === '-').slice(0, 200).map((c) => ({ pc: 0x10, back: true, taken: c === 'T', name: 'bne' }));
/** The bottom of an inner loop that runs four times, with the outer loop going round ten times. */
export const NESTED = 'TTT-'.repeat(10);
