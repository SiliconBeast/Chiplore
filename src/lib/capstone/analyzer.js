// The bus the logic analyzer bench watches, and a run of the learner's capture over it.
import { rng } from '../judge/stimulus.js';

/**
 * A request/acknowledge bus, one 4-bit sample per cycle: bit 0 req, bit 1 ack, bit 2 data, bit 3 strobe.
 * With `glitch`, the fifth request drops to 0 for one cycle in the middle; `.glitchAt` says where.
 */
export function busSamples({ glitch = false, n = 160 } = {}) {
  const rand = rng(11);
  const PERIOD = 17, START = 12;
  const out = [];
  out.glitchAt = -1;
  let data = 0;
  for (let c = 0; c < n; c++) {
    const t = (c - START + PERIOD) % PERIOD, k = Math.floor((c - START) / PERIOD);
    let req = c >= START && t < 7 ? 1 : 0;
    const ack = c >= START && t >= 3 && t < 9 ? 1 : 0;
    if (glitch && k === 4 && t === 4) { req = 0; out.glitchAt = c; }
    if (c % 3 === 0) data = rand() < 0.5 ? 0 : 1;
    out.push(req | (ack << 1) | (data << 2) | ((c >> 1) & 1) << 3);
  }
  return out;
}

/**
 * Arm on the first cycle, play the bus past the probes, then read the buffer back.
 * `done` is the cycle the design first said it was finished: it kept samples done-16 .. done-1.
 */
export function runCapture(live, bus, { mask, value, skip }) {
  const set = { mask, value, rd_addr: 0, ...(skip === undefined ? {} : { skip }) };
  live.reset('rst', 2, 1, { ...set, arm: 0, probe: 0 });
  let done = 0;
  for (let c = 0; c < bus.length && !done; c++) {
    const o = live.cycle({ ...set, arm: c === 0 ? 1 : 0, probe: bus[c] });
    if (c > 0 && o.done === '1') done = c;
  }
  if (!done) return { done: 0, samples: null };
  const samples = [];
  for (let a = 0; a < 16; a++) {
    const { rdata } = live.eval({ rd_addr: a });
    samples.push(/x/.test(rdata) ? null : parseInt(rdata, 2));
  }
  return { done, samples };
}
