// Helpers for the synth bench: rendering a tune through a design, and reading the pitch back off the samples.
export const RATE = 8000;   // samples a second; the note table in the sequencer stage is worked out for this

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** The nearest note to a frequency, e.g. 261.6 -> 'C4'. A4 is 440 Hz. */
export function pitchName(hz) {
  if (!(hz > 0)) return '';
  const n = Math.round(69 + 12 * Math.log2(hz / 440));
  return `${NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
}

/**
 * Run a synth_player through all sixteen notes. `progress(fraction)` is awaited now and then
 * so the page can breathe; return false from it to give up (the result is then null).
 */
export async function renderTune(live, len, progress = async () => true) {
  const val = (b) => (/x/.test(b) ? 0 : parseInt(b, 2));
  const total = 16 * len, out = [];
  live.reset('rst', 1, 1, { len });
  for (let i = 0; i < total; i++) {
    if (i % 1000 === 0 && !(await progress(i / total))) return null;
    const o = live.cycle({ rst: 0, len });
    out.push({ gate: val(o.gate), level: val(o.level), out: val(o.out) });
  }
  return out;
}

/**
 * Work out each note's pitch by ear, not by peeking at the table: count how often the saw drops
 * back to the bottom while the envelope is full. `held` is the share of the note with the key down.
 */
export function notesOf(samples, len) {
  return Array.from({ length: 16 }, (_, n) => {
    const part = samples.slice(n * len, (n + 1) * len);
    const held = part.filter((s) => s.gate).length / len;
    let first = -1, last = -1, drops = 0;
    for (let i = 1; i < part.length; i++) {
      if (part[i].level < 250 || !part[i].gate) continue;
      if (part[i].out < part[i - 1].out - 100) { if (first < 0) first = i; else drops++; last = i; }
    }
    return { hz: drops > 0 ? (drops * RATE) / (last - first) : 0, held };
  });
}
