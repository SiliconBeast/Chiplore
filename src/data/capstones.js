// Capstone projects: one bigger design, built in stages, where every stage is graded
// and the parts you build early get used by the later ones.
// Stages live in src/content/capstones/<slug>/<NN>-<stage>.md. Format: docs/capstones.md.
//
// skills: signal-lock skills (names from src/data/courses.js). Passing a stage records
// a 'practice' for each; passing the last stage records a 'lab'.

export const capstones = [
  {
    slug: 'video',
    title: 'Pixels on a screen',
    short: 'A tiny video card',
    art: 'fpga',
    blurb: 'Make a monitor lock onto your signals: sync pulses, colour bars, a sprite, then the sprite bouncing around the frame.',
    builds: 'A video output that draws colour bars and a bouncing chip sprite on a 32 × 24 screen, timed the same way as a real VGA port.',
    payoff: 'A monitor on the page draws your signals as they come out. Get the porches wrong and you watch the picture tear.',
    skills: ['Counters', 'Pipelining'],
    level: 'Intermediate',
    hours: 3,
  },
  {
    slug: 'serial-console',
    title: 'A console over serial',
    short: 'Talk to your chip',
    art: 'mcu',
    blurb: 'A UART transmitter, a receiver that survives a sloppy clock, a command parser, and finally a chip you can type to.',
    builds: 'A chip with four registers and eight LEDs that you control by typing commands like W0A5 and R0 into a terminal.',
    payoff: 'A terminal on the page turns your keystrokes into serial bits, runs your design live, and prints whatever your chip sends back.',
    skills: ['UART transmitter', 'States and transitions'],
    level: 'Intermediate',
    hours: 4,
  },
  {
    slug: 'audio-filter',
    title: 'Quiet the hiss',
    short: 'An audio filter you can hear',
    art: 'rf',
    blurb: 'Fixed-point rounding, a moving average, an 8-tap FIR filter, then the same filter squeezed onto one multiplier.',
    builds: 'A low-pass FIR filter that strips the hiss off a tone, first with eight multipliers, then with one.',
    payoff: 'A scope plots the noisy input against your output, and you can listen to both. The last stage synthesizes both filters and counts the gates.',
    skills: ['Fixed point', 'Multipliers'],
    level: 'Intermediate',
    hours: 3,
  },
];

export const capstoneBySlug = Object.fromEntries(capstones.map((c) => [c.slug, c]));

/**
 * Library files for a stage: the reference of every earlier stage in the same capstone,
 * keyed by file name. The judge builds the learner's code against their own earlier
 * parts when they have them (src/scripts/capstone-store.js), and against these otherwise.
 * @param {{ stage: number, top: string, solution: string }[]} stages  one capstone's stages
 * @param {number} stage
 */
export function refLibrary(stages, stage) {
  return Object.fromEntries(stages.filter((s) => s.stage < stage).sort((a, b) => a.stage - b.stage).map((s) => [`${s.top}.v`, s.solution]));
}

/** URL slug of a stage from its content id: 'video/01-sync-timing' -> 'sync-timing'. */
export const stageSlug = (id) => id.split('/').pop().replace(/^\d+-/, '');
