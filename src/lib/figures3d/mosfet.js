// The one number the transistor figure needs, in the simplest honest model: no channel until the gate is a
// threshold past the source, then charge grows in proportion. Leakage below threshold is left out, and the figure says so.
export const VDD = 1.8, VT = 0.5;
/** 0 (no channel) to 1 (fully on). kind: 'n' or 'p'. */
export function strength(kind, gate) {
  const over = kind === 'n' ? gate - VT : VDD - VT - gate;
  return Math.min(1, Math.max(0, over / (VDD - VT)));
}
