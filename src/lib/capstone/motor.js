// A model of a four-coil stepper: the rotor's magnet turns to face the pull of the coils.
// Coils are A, B, C, D at 0, 90, 180 and 270 degrees (A at the top, clockwise). A is bit 3.

/** Average drive of each coil over a run of samples, [A, B, C, D], 0 to 1. */
export function coilDrive(samples) {
  return [0, 1, 2, 3].map((i) => samples.filter((s) => s[i] === '1').length / Math.max(1, samples.length));
}

/** Where the coils pull the rotor, in degrees from A, or null when they cancel out or are all off. */
export function rotorAngle([a, b, c, d]) {
  const up = a - c, right = b - d;
  if (Math.abs(up) < 1e-6 && Math.abs(right) < 1e-6) return null;
  return ((Math.atan2(right, up) * 180) / Math.PI + 360) % 360;
}

/** The angle equal to `to` (mod 360) that's the shortest turn from `from`, so the rotor never spins the long way. */
export function turnTo(from, to) {
  const d = ((to - from) % 360 + 540) % 360 - 180;
  return from + d;
}

/**
 * Run one move to the end. `waits[i]` is how many clocks came before step i+1, counted from the
 * cycle go was accepted. `frames` are the moments the coils changed, with the drive after each.
 */
export function recordMove(live, { count, dir, limit = 4000 }) {
  live.cycle({ go: 1, dir, count });
  const seen = [];
  for (let c = 0; c < limit; c++) {
    const o = live.cycle({ go: 0, dir, count });
    seen.push(o);
    if (o.busy !== '1') break;
  }
  const cycles = seen.length - 1;
  for (let c = 0; c < 16; c++) seen.push(live.cycle({ go: 0, dir, count }));   // settle at holding current
  const waits = [], frames = [];
  let last = -1;
  seen.forEach((o, c) => {
    if (o.step !== '1') return;
    waits.push(c - last);
    last = c;
    // Average the coils over the clocks until the next step (or a PWM period).
    let end = c + 1;
    while (end < seen.length && end < c + 17 && seen[end].step !== '1') end++;
    frames.push({ at: c + 1, steps: waits.length, drive: coilDrive(seen.slice(c + 1, end + 1).map((s) => s.coils)) });
  });
  return { waits, frames, cycles };
}
