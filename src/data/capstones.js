// Capstone projects: one bigger design, built in stages, where every stage is graded
// and the parts you build early get used by the later ones.
// Stages live in src/content/capstones/<slug>/<NN>-<stage>.md. Format: docs/capstones.md.
//
// skills: signal-lock skills (names from src/data/courses.js). Passing a stage records
// a 'practice' for each; passing the last stage records a 'lab'.
//
// board: how the finished design runs on a real board. `top` is the module in
// src/content/capstones/<slug>/board.v that wraps it (or the last stage itself, with no
// board.v). `see` goes by the button, `about` on the board page.

export const capstones = [
  {
    slug: 'video',
    title: 'Pixels on a screen',
    topic: 'VGA graphics in Verilog',
    short: 'A tiny video card',
    art: 'fpga',
    blurb: 'Make a monitor lock onto your signals: sync pulses, colour bars, a sprite, then the sprite bouncing around the frame.',
    builds: 'A video output that draws colour bars and a bouncing chip sprite on a 32 × 24 screen, timed the same way as a real VGA port.',
    payoff: 'A monitor on the page draws your signals as they come out. Get the porches wrong and you watch the picture tear.',
    skills: ['Counters', 'Pipelining', 'Video timing'],
    level: 'Intermediate',
    hours: 3,
    board: {
      top: 'video_board',
      see: 'No monitor needed: your picture arrives in a serial terminal, one letter per pixel.',
      about: 'Open a serial terminal at 57600 baud, at least 34 characters wide and 26 lines tall. Every pixel from your video card arrives as one letter, about four frames a second. The LEDs count frames.',
    },
  },
  {
    slug: 'serial-console',
    title: 'A console over serial',
    topic: 'a UART project in Verilog',
    short: 'Talk to your chip',
    art: 'mcu',
    blurb: 'A UART transmitter, a receiver that survives a sloppy clock, a command parser, and finally a chip you can type to.',
    builds: 'A chip with four registers and eight LEDs that you control by typing commands like W0A5 and R0 into a terminal.',
    payoff: 'A terminal on the page turns your keystrokes into serial bits, runs your design live, and prints whatever your chip sends back.',
    skills: ['UART transmitter', 'UART', 'States and transitions'],
    level: 'Intermediate',
    hours: 4,
    board: {
      top: 'serial_console',
      see: 'This one talks over the board\'s own USB cable, no extra parts.',
      about: 'Open a serial terminal at 57600 baud and type W0A5, then R0. The LEDs show the low bits of register 0.',
    },
  },
  {
    slug: 'audio-filter',
    title: 'Quiet the hiss',
    topic: 'an FIR filter project in Verilog',
    short: 'An audio filter you can hear',
    art: 'rf',
    blurb: 'Fixed-point rounding, a moving average, an 8-tap FIR filter, then the same filter squeezed onto one multiplier.',
    builds: 'A low-pass FIR filter that strips the hiss off a tone, first with eight multipliers, then with one.',
    payoff: 'A scope plots the noisy input against your output, and you can listen to both. The last stage synthesizes both filters and counts the gates.',
    skills: ['Fixed point', 'Multipliers'],
    level: 'Intermediate',
    hours: 3,
    board: {
      top: 'filter_board',
      see: 'The board makes its own hissy tone and draws both waves in a serial terminal.',
      about: 'Open a serial terminal at 57600 baud. Each line is one sample: the dot is the noisy input and the # is what your filter made of it. The dot jumps about; the # should draw a smooth wave.',
    },
  },
  {
    slug: 'logic-analyzer',
    title: 'Catch the glitch',
    topic: 'a logic analyzer in Verilog',
    short: 'A logic analyzer',
    art: 'verify',
    blurb: 'A trigger that fires on the first cycle of a pattern, then a capture buffer that keeps what happened before it, and a way to skip to the match you actually want.',
    builds: 'A 4-channel logic analyzer: arm it, set a pattern, and read back 16 samples centred on the moment it matched, or on the third time it matched, or the tenth.',
    payoff: 'Aim your analyzer at a misbehaving bus on the page. It fires, and draws the glitch it caught along with everything that led up to it.',
    skills: ['Clocks and edges', 'Counters'],
    level: 'Intermediate',
    hours: 2.5,
    board: {
      top: 'analyzer_board',
      see: 'Point it at a real button and catch the contacts bouncing.',
      about: 'Open a serial terminal at 57600 baud and press the first button. Your analyzer prints 16 samples around the press, a little over half a millisecond each. Many presses will show the contacts bouncing: on, off, on again.',
    },
  },
  {
    slug: 'tiny-synth',
    title: 'A synth that plays',
    topic: 'a music synth in Verilog',
    short: 'Oscillators and envelopes',
    art: 'rf',
    blurb: 'A phase-accumulator oscillator that can hit any pitch, then an envelope that makes it start and stop like a note, then a player that reads a tune out of a ROM.',
    builds: 'A one-voice synth that plays the opening of Ode to Joy by itself, with every note swelling and fading.',
    payoff: 'Press play and hear the samples your design worked out, through your own speakers, with the wave drawn underneath.',
    skills: ['Counters', 'Fixed point'],
    level: 'Intermediate',
    hours: 2.5,
    board: {
      top: 'synth_board',
      see: 'The LEDs play along. Add a resistor, a capacitor and a small amplified speaker to hear it.',
      about: 'The first LED follows the volume and the next four count through the notes. To hear it, take the header pin through a 1 kΩ resistor to an amplified speaker, with a 100 nF capacitor from the speaker side to ground. Don\'t connect a bare speaker: the pin can\'t drive one.',
    },
  },
  {
    slug: 'async-fifo',
    title: 'Across two clocks',
    topic: 'an async FIFO in Verilog',
    short: 'An async FIFO bridge',
    art: 'clock',
    blurb: 'Gray-code pointers that are safe to send between clocks, full and empty flags worked out from them, a synchronizer, and then the whole FIFO.',
    builds: 'A 16-entry FIFO that carries bytes between two clocks with nothing in common, without losing or doubling one.',
    payoff: 'Two clocks run side by side on the page, each at a speed you set, and bytes travel through your FIFO from one to the other.',
    skills: ['Async FIFOs', 'Multi-bit crossings'],
    level: 'Advanced',
    hours: 3.5,
    board: {
      top: 'fifo_board',
      see: 'Bytes cross between two clocks on the chip and come out in a serial terminal.',
      about: 'Open a serial terminal at 57600 baud. Lines of every printable character arrive after crossing your FIFO. LED 1 is full, LED 2 is empty, and LED 3 comes on for good if a byte is ever lost, doubled or changed.',
    },
  },
  {
    slug: 'stepper',
    title: 'Make it turn',
    topic: 'a stepper motor controller in Verilog',
    short: 'A stepper motor controller',
    art: 'board',
    blurb: 'Sixteen-level PWM to set how hard the coils pull, the four-coil step sequence, forwards and back, then a move that speeds up gently and slows down again.',
    builds: 'A motor controller: ask for 40 steps and it ramps up, runs, ramps down and stops exactly where you said.',
    payoff: 'A motor on the page turns with your coil outputs, and a chart shows the speed of every step: up the ramp, along the top, and back down.',
    skills: ['Counters', 'Encoding states'],
    level: 'Beginner',
    hours: 2,
    board: {
      top: 'stepper_board',
      see: 'The LEDs show the four coils. With a driver board it turns a real motor.',
      about: 'Hold the first button to go forwards, the second to go back. The first four LEDs are the coils. On the iCEBreaker, hold the third button as well and it runs slowly enough to follow. For a real motor, wire the four header pins to a ULN2003 driver board with its own 5 V supply, and join the grounds. Never wire a motor straight to an FPGA pin.',
    },
  },
  {
    slug: 'packet-sniffer',
    title: 'What went past on the wire',
    topic: 'a packet sniffer in Verilog',
    short: 'A packet sniffer',
    art: 'chip',
    blurb: 'A bit-serial CRC, then a receiver that finds the start of each frame and checks it arrived intact, then a capture that hands over what it said.',
    builds: 'A sniffer for a cut-down Ethernet-style line: it finds frames by their 0xD5 marker, keeps the two bytes inside, and counts the good and the damaged.',
    payoff: 'Type two letters, flip a bit on the way if you like, and watch your sniffer pick the frame apart and rule on it.',
    skills: ['Registers', 'States and transitions'],
    level: 'Intermediate',
    hours: 2.5,
    board: {
      top: 'sniffer_board',
      see: 'The board sends itself frames. Hold a button to damage them.',
      about: 'Open a serial terminal at 57600 baud. A numbered frame arrives four times a second and your sniffer says whether it\'s ok. Hold the first button to flip one bit in each, and it should say BAD every time.',
    },
  },
  {
    slug: 'life',
    title: 'Life on the video card',
    topic: "Conway's Game of Life in Verilog",
    short: 'A Game of Life engine',
    art: 'gate',
    blurb: 'The birth-and-death rule for one cell, a whole row stepped in one clock, a board to keep them in, and finally your own video card to show it.',
    builds: 'An 8 × 8 Game of Life that works out the next generation while the monitor isn\'t looking, drawn by the video card from Pixels on a screen.',
    payoff: 'A glider crawls across the monitor on the page, one generation a frame, every pixel from your Verilog.',
    skills: ['Combinational circuits', 'Adders'],
    level: 'Beginner',
    hours: 3,
    board: {
      top: 'life_board_demo',
      see: 'The glider runs in a serial terminal, one letter per pixel.',
      about: 'Open a serial terminal at 57600 baud, at least 34 characters wide and 26 lines tall. The glider moves one generation a frame, about four a second. The LEDs count generations.',
    },
  },
  {
    slug: 'riscv-cpu',
    title: 'A CPU, from the ALU up',
    topic: 'a RISC-V CPU in Verilog',
    short: 'A RISC-V processor',
    art: 'arch',
    course: { title: 'Computer architecture', href: '/courses/computer-architecture/' },
    blurb: 'An ALU, 32 registers, a decoder and a program counter, each built and checked on its own, then wired into a processor that runs real programs.',
    builds: 'A 32-bit RISC-V CPU that finishes one instruction every clock: arithmetic, loads and stores, branches, jumps and function calls.',
    payoff: 'Write a program in assembly, or pick one of ours, and step it through your CPU. Every wire that matters lights up, and the first wrong value is pointed out.',
    skills: ['The single-cycle datapath', 'RISC-V instructions'],
    level: 'Intermediate',
    hours: 5,
    board: {
      top: 'cpu_board',
      see: 'Your CPU says hello in a serial terminal, then prints a table of squares it works out itself.',
      about: 'Open a serial terminal at 57600 baud. The program in the ROM greets you and prints the squares of 0 to 15, over and over, and the LEDs show the last number it finished. All of it, the waiting included, is instructions running on your CPU. It fills about 80% of the iCEBreaker\'s FPGA, so expect that build to take several minutes. The Tang Nano 9K has more room.',
    },
  },
  {
    slug: 'riscv-pipeline',
    title: 'Five instructions at once',
    topic: 'a pipelined RISC-V CPU in Verilog',
    short: 'A pipelined RISC-V processor',
    art: 'arch',
    course: { title: 'Computer architecture', href: '/courses/computer-architecture/' },
    blurb: 'Cut your single-cycle CPU into five stages, watch it get programs wrong, then add the forwarding, waiting and throwing away that make it right again.',
    builds: 'A five-stage pipelined RISC-V CPU, made from the parts you built for the single-cycle one. It runs the same programs, with up to five instructions in flight.',
    payoff: 'The programs from last time, with up to five instructions in flight. See every value that\'s passed forward, every wait and every instruction thrown away.',
    skills: ['CPU pipelines', 'Forwarding', 'Stalls'],
    level: 'Advanced',
    hours: 5,
    board: {
      top: 'pipe_board',
      see: 'The same greeting and the same squares as before, from a CPU with five instructions in flight.',
      about: 'Open a serial terminal at 57600 baud. It\'s the program from "A CPU, from the ALU up", unchanged, so you can compare. The LEDs show the last number it finished.',
    },
  },
  {
    slug: 'riscv-cache',
    title: 'A cache for your CPU',
    topic: 'a CPU cache in Verilog',
    short: 'A data cache in front of a slow memory',
    art: 'arch',
    course: { title: 'Computer architecture', href: '/courses/computer-architecture/' },
    blurb: 'Tags that know what is here, a state machine that fetches what isn\'t, and a pipeline that learns to wait. Then watch the lines fill up.',
    builds: 'A direct-mapped, write-through data cache with eight lines, sitting between your pipelined RISC-V CPU and a memory that takes 20 clocks.',
    payoff: 'Programs on your CPU with your cache, one load or store at a time: which line it looks in, whether it hits, and what a miss costs.',
    skills: ['Direct-mapped caches', 'Write policies', 'Stalls'],
    level: 'Advanced',
    hours: 5,
    board: {
      top: 'cache_board',
      see: 'Your CPU adds up a table along the rows, then down the columns, and prints how many clocks each took.',
      about: 'Open a serial terminal at 57600 baud. The CPU times itself with a counter on the board. The answer is the same both ways. The clocks aren\'t.',
    },
  },
  {
    slug: 'riscv-soc',
    title: 'A chip around your CPU',
    topic: 'a RISC-V SoC in Verilog',
    short: 'A bus, a timer, a serial port, and interrupts',
    art: 'arch',
    course: { title: 'Computer architecture', href: '/courses/computer-architecture/' },
    blurb: 'A queue with manners, a bus with two clocks, an alarm, and a CPU that can be stopped mid-program without the program noticing.',
    builds: 'A small microcontroller: your pipelined RISC-V CPU with timer interrupts, and a bus with a timer, a serial port and five LEDs on it.',
    payoff: 'Programs on your chip, one instruction at a time: who is running, what the timer is waiting for, and the letters on their way out.',
    skills: ['Ready and valid', 'Bus protocols', 'Traps and interrupts', 'Soft CPUs'],
    level: 'Advanced',
    hours: 6,
    board: {
      top: 'soc_board',
      see: 'Your CPU looks for prime numbers and prints them, while a timer interrupt counts half seconds on the LEDs.',
      about: 'Open a serial terminal at 57600 baud. The program that finds the primes knows nothing about the LEDs. The timer stops it twice a second, and it never notices.',
    },
  },
  {
    slug: 'riscv-c',
    title: 'Run C on your CPU',
    topic: 'a RISC-V core that runs C',
    short: 'Bytes, ecall, and programs from a real compiler',
    art: 'arch',
    course: { title: 'Computer architecture', href: '/courses/computer-architecture/' },
    blurb: 'The last instructions your CPU is missing. Then it runs programs that nobody wrote for it, and the tests the people behind RISC-V use themselves.',
    builds: 'A CPU that runs all of RV32I: loads and stores of bytes and half-words, and programs that can stop themselves with ecall and ebreak.',
    payoff: 'C programs, compiled by gcc, on your own design, with the C and the instructions side by side. And 40 official tests at the press of a button.',
    skills: ['Bytes and half-words', 'Traps and interrupts', 'Calling convention'],
    level: 'Advanced',
    hours: 3,
    board: {
      top: 'c_board',
      see: 'A C program draws a Mandelbrot set in your terminal, one character at a time, and counts the rows on the LEDs.',
      about: 'Open a serial terminal at 57600 baud, at least 64 characters wide and 24 rows high. A picture takes about 18 seconds, and nearly all of it is multiplying without a multiplier.',
    },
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
