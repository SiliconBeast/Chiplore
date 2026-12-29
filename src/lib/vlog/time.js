const NAMES = { 0: 's', '-3': 'ms', '-6': 'µs', '-9': 'ns', '-12': 'ps', '-15': 'fs' };

/** A run's ticks as words, in the unit its top module counts in: (t) => '25 ns'. */
export function timeIn(r) {
  const unit = r.tops?.[0]?.unit ?? -9, scale = 10 ** ((r.unit ?? unit) - unit);
  const third = Math.floor(unit / 3) * 3, mult = 10 ** (unit - third);
  return (t) => `${Number((t * scale * mult).toPrecision(6))} ${NAMES[third] ?? 's'}`;
}
