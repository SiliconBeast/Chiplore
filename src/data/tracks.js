// The problem bank's tracks, in the order they're shown.
// skills: signal-lock skills (names from src/data/courses.js) a solve counts towards,
// unless a problem lists its own `skills`.
export const tracks = [
  { id: 'combinational', skills: ['Combinational circuits'], title: 'Combinational logic', blurb: 'No clock, no memory. Inputs in, outputs out, settled before you blink.' },
  { id: 'sequential', skills: ['Registers'], title: 'Registers and counters', blurb: 'Flip-flops, resets and enables. Everything that remembers starts here.' },
  { id: 'fsm', skills: ['States and transitions'], title: 'State machines', blurb: 'Detectors, controllers and a serial port. Name your states well and the rest follows.' },
  { id: 'arbiters', skills: ['Ready and valid'], title: 'Arbiters and handshakes', blurb: 'Who goes next, and how data moves between blocks without getting lost.' },
  { id: 'memory', skills: ['Registers'], title: 'Memories and FIFOs', blurb: 'Register files, caches and the FIFO every interviewer asks about.' },
  { id: 'cdc', skills: ['Synchronizers'], title: 'Crossing clock domains', blurb: 'Synchronizers, Gray code and an async FIFO, some of them on two real clocks.' },
];

export const difficulties = { warmup: 'Warm-up', easy: 'Easy', medium: 'Medium', hard: 'Hard' };

/** Topic filters on the bank page. A problem matches if it carries any of the tags. */
export const topics = [
  { id: 'interview', label: 'Interview prep', tags: ['interview'] },
  { id: 'fsm', label: 'FSMs', tags: ['fsm', 'moore', 'mealy'] },
  { id: 'fifo', label: 'FIFOs and memory', tags: ['fifo', 'memory', 'lifo'] },
  { id: 'arbiter', label: 'Arbiters', tags: ['arbiter', 'fairness'] },
  { id: 'cdc', label: 'CDC', tags: ['cdc', 'metastability', 'gray-code'] },
  { id: 'handshake', label: 'Handshakes', tags: ['handshake', 'valid-ready'] },
  { id: 'cpu', label: 'CPU and cache', tags: ['cpu', 'cache'] },
  { id: 'arithmetic', label: 'Arithmetic', tags: ['arithmetic'] },
  { id: 'counter', label: 'Counters', tags: ['counter'] },
];
