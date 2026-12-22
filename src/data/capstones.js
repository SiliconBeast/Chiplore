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
  {
    slug: 'logic-analyzer',
    title: 'Catch the glitch',
    short: 'A logic analyzer',
    art: 'verify',
    blurb: 'A trigger that fires on the first cycle of a pattern, then a capture buffer that keeps what happened before it.',
    builds: 'A 4-channel logic analyzer: arm it, set a pattern, and read back 16 samples centred on the moment it matched.',
    payoff: 'The wave tab shows your capture next to ours. A live analyzer view is coming next.',
    skills: ['Rising-edge detector', 'Counters'],
    level: 'Intermediate',
    hours: 1.5,
    more: 'An analyzer view on the page that draws your captured samples, and a third stage with edge-and-count triggers.',
  },
  {
    slug: 'tiny-synth',
    title: 'A synth that plays',
    short: 'Oscillators and envelopes',
    art: 'rf',
    blurb: 'A phase-accumulator oscillator that can hit any pitch, then an envelope that makes it start and stop like a note.',
    builds: 'One synth voice: pick a pitch with a step size, hold a key, and the saw wave swells and fades.',
    payoff: 'For now the wave tab. Playback through your speakers and a step sequencer are next.',
    skills: ['Counters', 'Fixed point'],
    level: 'Intermediate',
    hours: 1.5,
    more: 'A sequencer stage that plays a tune from a small ROM, and a listen button that runs your voice through Web Audio.',
  },
  {
    slug: 'async-fifo',
    title: 'Across two clocks',
    short: 'An async FIFO bridge',
    art: 'clock',
    blurb: 'Gray-code pointers that are safe to send between clocks, then full and empty flags worked out from them.',
    builds: 'The pointer and flag logic at the heart of a 16-entry FIFO that joins two clock domains.',
    payoff: 'The wave tab shows one bit of the Gray pointer moving per clock. A two-clock animation is next.',
    skills: ['Async FIFOs', 'Clock-domain crossing'],
    level: 'Advanced',
    hours: 1.5,
    more: 'Synchronizer and memory stages, and the whole FIFO run with two unrelated clocks.',
  },
  {
    slug: 'stepper',
    title: 'Make it turn',
    short: 'A stepper motor controller',
    art: 'board',
    blurb: 'Sixteen-level PWM to set how hard the coils pull, then the four-coil step sequence, forwards and back.',
    builds: 'A stepper driver: pulse step and the shaft moves one position, in whichever direction you choose.',
    payoff: 'The wave tab shows the coil pattern walking round. An animated motor is next.',
    skills: ['Counters', 'Encoding states'],
    level: 'Beginner',
    hours: 1,
    more: 'An acceleration ramp stage, and a motor on the page that turns with your coil outputs.',
  },
  {
    slug: 'packet-sniffer',
    title: 'What went past on the wire',
    short: 'A packet sniffer',
    art: 'chip',
    blurb: 'A bit-serial CRC, then a receiver that finds the start of each frame and checks it arrived intact.',
    builds: 'A sniffer for a cut-down Ethernet-style line: it finds frames by their 0xD5 marker and flags damaged ones.',
    payoff: 'The wave tab shows your good and bad pulses. A frame decoder view is next.',
    skills: ['Registers', 'States and transitions'],
    level: 'Intermediate',
    hours: 1.5,
    more: 'A stage that captures each frame\'s bytes, and a decoder view that prints them as they arrive.',
  },
  {
    slug: 'life',
    title: 'Life on the video card',
    short: 'A Game of Life engine',
    art: 'gate',
    blurb: 'The birth-and-death rule for one cell, then a whole row stepped in one clock with the edges wrapped round.',
    builds: 'The engine that steps a Game of Life row in one clock, ready to be driven by the video card from Pixels on a screen.',
    payoff: 'The wave tab for now. Next it goes on your video card and runs on the monitor.',
    skills: ['Combinational circuits', 'Adders'],
    level: 'Beginner',
    hours: 1,
    more: 'A board memory stage, and the engine wired to your video card so gliders run on the page monitor.',
  },
];

export const capstoneBySlug = Object.fromEntries(capstones.map((c) => [c.slug, c]));

/**
 * Library files for a stage: the reference of every earlier stage in the same capstone,
 * keyed by file name. The judge builds the learner's code against their own earlier
 * parts when they have them (src/scripts/capstone-store.js), and against these otherwise.
 * @param {{ stage: number, top: string, solution: string }[]} stages  one capstone's stages
 * @param {number} stage
 * @param {{ top: string, solution: string }[]} [borrowed]  stages of other capstones this one `uses:`
 */
export function refLibrary(stages, stage, borrowed = []) {
  return Object.fromEntries([...borrowed, ...stages.filter((s) => s.stage < stage).sort((a, b) => a.stage - b.stage)].map((s) => [`${s.top}.v`, s.solution]));
}

/** URL slug of a stage from its content id: 'video/01-sync-timing' -> 'sync-timing'. */
export const stageSlug = (id) => id.split('/').pop().replace(/^\d+-/, '');
