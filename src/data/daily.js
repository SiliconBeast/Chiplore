// The daily bug's calendar: which circuit comes up on which day. Day 1 is a Monday, and each week goes
// from easy to hard: three easy ones, three medium, one hard on Sunday.
//
// ADD NEW BUGS AT THE END. Everybody has to get the same one on the same day, so the order of what has
// already been played can't change. When the list runs out it starts again from the top (docs/daily-bug.md).
export const START = '2026-12-21';

/** '<file in src/content/daily>/<bug id>' */
export const ORDER = [
  'volume-knob/almost-loud', 'crossing-light/hurry', 'little-lift/restless', 'serial-sender/butting-in', 'fair-turns/only-ties', 'door-counter/nobody', 'small-queue/phantom',
  'egg-timer/never-quiet', 'lamp-dimmer/night-glow', 'snack-machine/exact-money', 'smooth-average/three-of-four', 'packet-check/false-finish', 'mail-slot/impatient', 'secret-knock/double-tap',
  'volume-knob/silence', 'crossing-light/no-red', 'little-lift/open-door', 'fair-turns/wrong-name', 'serial-sender/backwards', 'small-queue/below-zero', 'lamp-dimmer/full-is-off',
  'door-counter/one-too-many', 'smooth-average/long-memory', 'egg-timer/late-ring', 'snack-machine/keeps-the-change', 'packet-check/leftovers', 'mail-slot/swapped-letter', 'secret-knock/twice-in-a-row',
  'crossing-light/blink-of-yellow', 'volume-knob/sudden-party', 'serial-sender/lost-bit', 'little-lift/mind-changer', 'lamp-dimmer/flicker', 'fair-turns/again-please', 'smooth-average/loud-room',
  'door-counter/in-and-out', 'small-queue/room-for-three', 'egg-timer/short-egg', 'snack-machine/free-money', 'mail-slot/half-speed', 'packet-check/missing-word', 'secret-knock/stutter',
];
