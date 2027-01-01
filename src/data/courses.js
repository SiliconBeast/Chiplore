// Course catalogue. One file so contributors can see the whole map at once.
// Unit items: kind lesson | practice | lab | quiz; href set only when it exists. Every label that says how much
// of a course is written is counted from those (src/lib/written.js).

export const courses = [
  {
    slug: 'digital-logic',
    title: 'Digital logic and Verilog',
    art: 'gate',
    blurb: 'Gates, flip-flops and state machines, then write them in Verilog and run them on an FPGA.',
    meta: 'Start here',
    units: [
      {
        title: 'Bits and gates',
        skills: ['Binary and bits', 'Logic gates', 'Truth tables', 'CMOS gates', 'Boolean algebra', 'Combinational circuits'],
        items: [
          { kind: 'lesson', title: 'What a logic gate really is', href: '/learn/digital-logic/logic-gates/', minutes: 8 },
          { kind: 'practice', title: 'Fill the sockets', href: '/practice/fill-the-sockets/' },
          { kind: 'lesson', title: 'Binary numbers', href: '/learn/digital-logic/binary-numbers/', minutes: 12 },
          { kind: 'practice', title: 'Set the switches', href: '/practice/set-the-switches/' },
          { kind: 'lesson', title: 'Truth tables and Boolean algebra', href: '/learn/digital-logic/truth-tables/', minutes: 10 },
          { kind: 'practice', title: 'Fill in the table', href: '/practice/fill-in-the-table/' },
          { kind: 'lesson', title: 'From transistor to gate', href: '/learn/digital-logic/transistor-to-gate/', minutes: 12 },
          { kind: 'practice', title: 'Wire up a gate', href: '/practice/wire-up-a-gate/' },
          { kind: 'lesson', title: 'Karnaugh maps', href: '/learn/digital-logic/karnaugh-maps/', minutes: 11 },
          { kind: 'practice', title: 'Make it smaller', href: '/practice/make-it-smaller/' },
          { kind: 'lesson', title: 'Multiplexers, decoders and encoders', href: '/learn/digital-logic/multiplexers-and-decoders/', minutes: 12 },
          { kind: 'practice', title: 'Two-way switch', href: '/practice/combinational/two-way-switch/' },
        ],
      },
      {
        title: 'Flip-flops and clocks',
        skills: ['Clocks and edges', 'The D flip-flop', 'Setup and hold', 'Latches', 'Registers', 'Counters'],
        items: [
          { kind: 'lesson', title: 'Clocks and edges', href: '/learn/digital-logic/clocks-and-edges/', minutes: 6 },
          { kind: 'lesson', title: 'The D flip-flop', href: '/learn/digital-logic/d-flip-flop/', minutes: 12 },
          { kind: 'practice', title: 'Draw the waveform', href: '/practice/draw-the-waveform/' },
          { kind: 'practice', title: 'Catch both edges', href: '/practice/sequential/edge-detector/' },
          { kind: 'lesson', title: 'Setup and hold, gently', href: '/learn/digital-logic/setup-and-hold/', minutes: 10 },
          { kind: 'practice', title: 'Three paths, one clock', href: '/practice/three-paths/' },
          { kind: 'lesson', title: 'Latches vs flip-flops', href: '/learn/digital-logic/latches-vs-flip-flops/', minutes: 12 },
          { kind: 'lesson', title: 'Registers, shift registers and counters', href: '/learn/digital-logic/registers-and-counters/', minutes: 13 },
        ],
      },
      {
        title: 'State machines',
        skills: ['States and transitions', 'Moore vs Mealy', 'Encoding states', 'Traffic light FSM'],
        items: [{ kind: 'lesson', title: 'Your first state machine', href: '/learn/digital-logic/first-state-machine/', minutes: 14 }],
      },
      {
        title: 'Verilog for design',
        skills: ['Modules and ports', 'always blocks', 'Blocking vs non-blocking', 'Parameters'],
        items: [
          { kind: 'lesson', title: 'Modules, wires and regs', href: '/learn/digital-logic/modules-wires-regs/', minutes: 12 },
          { kind: 'practice', title: 'Two digits', href: '/practice/combinational/two-digits/' },
          { kind: 'lesson', title: 'Blocking vs non-blocking', href: '/learn/digital-logic/blocking-vs-nonblocking/', minutes: 12 },
          { kind: 'practice', title: 'Swap without a spare', href: '/practice/sequential/swap-registers/' },
          { kind: 'practice', title: 'One decides, one remembers', href: '/practice/sequential/fan-control/' },
          { kind: 'practice', title: 'One module, three speeds', href: '/practice/sequential/three-speeds/' },
        ],
      },
      {
        title: 'Testbenches',
        skills: ['Stimulus', 'Self-checking tests', 'Reading waveforms'],
        items: [
          { kind: 'lesson', title: 'What a testbench does', href: '/learn/verification/what-a-testbench-does/', minutes: 7 },
          { kind: 'lesson', title: 'Your first cocotb test', href: '/learn/verification/first-cocotb-test/', minutes: 14 },
          { kind: 'practice', title: 'Write the test: a parking meter', href: '/gym/test-the-meter/' },
          { kind: 'practice', title: 'Read the waves', href: '/practice/read-the-waves/' },
          { kind: 'practice', title: 'Find the bug: the clock that loses time', href: '/gym/slow-tick/' },
          { kind: 'practice', title: 'Write the test: a counter that stops at both ends', href: '/gym/test-the-counter/' },
        ],
      },
      {
        title: 'Arithmetic in hardware',
        skills: ['Adders', 'Multipliers', 'Fixed point'],
        items: [
          { kind: 'lesson', title: 'Adders and the carry chain', href: '/learn/digital-logic/adders/', minutes: 14 },
          { kind: 'lesson', title: 'Multipliers and shifters', minutes: 12 },
          { kind: 'lesson', title: 'Fixed point for DSP', minutes: 12 },
        ],
      },
      {
        title: 'Your first FPGA',
        skills: ['Open toolchain', 'Pin constraints', 'Blinky', 'UART transmitter'],
        items: [
          { kind: 'practice', title: 'Who said that?', href: '/practice/who-said-that/' },
          { kind: 'practice', title: 'Write the pin file', href: '/practice/write-the-pin-file/' },
          { kind: 'practice', title: 'Blinky', href: '/practice/sequential/blinky/' },
          { kind: 'lab', title: 'Run it on a real board', href: '/board/', minutes: 15 },
          { kind: 'lesson', title: 'Blink an LED on a real board', minutes: 20, href: '/learn/fpga/blink-an-led/' },
        ],
      },
    ],
  },
  {
    slug: 'verilog',
    title: 'The Verilog language',
    art: 'code',
    blurb: 'All of Verilog, from your first module to timing checks. Every example is a whole program that you can change, run and step through on the page.',
    meta: 'Start here, or after digital logic',
    // What every lesson will cover, and how the labs work: docs/verilog-course.md
    units: [
      {
        title: 'Your first modules',
        skills: ['Running a module', 'Four-valued logic', 'Number literals', 'Vectors and slices', 'Module instances'],
        items: [
          { kind: 'lesson', title: 'Your first module, and something to test it', href: '/learn/verilog/your-first-module/', minutes: 14 },
          { kind: 'lesson', title: '0, 1, x and z', href: '/learn/verilog/four-values/', minutes: 14 },
          { kind: 'lesson', title: 'Writing numbers', href: '/learn/verilog/number-literals/', minutes: 10 },
          { kind: 'lesson', title: 'Vectors, slices and joins', href: '/learn/verilog/vectors/', minutes: 13 },
          { kind: 'lesson', title: 'Modules inside modules', href: '/learn/verilog/instances/', minutes: 13 },
        ],
      },
      {
        title: 'Expressions',
        skills: ['Operators', 'Expression widths', 'Signed arithmetic'],
        items: [
          { kind: 'lesson', title: 'Every operator, and what it builds', href: '/learn/verilog/operators/', minutes: 14 },
          { kind: 'lesson', title: 'How wide is the answer?', href: '/learn/verilog/widths/', minutes: 13 },
          { kind: 'lesson', title: 'Signed numbers', href: '/learn/verilog/signed-numbers/', minutes: 13 },
        ],
      },
      {
        title: 'Blocks that wait',
        skills: ['Sensitivity lists', 'Cases and latches', 'The event queue', 'Race conditions', 'Loops'],
        items: [
          { kind: 'lesson', title: 'always, and what it waits for', href: '/learn/verilog/always-blocks/', minutes: 14 },
          { kind: 'lesson', title: 'if, case and the latch you didn\'t want', href: '/learn/verilog/if-and-case/', minutes: 14 },
          { kind: 'lesson', title: 'The event queue, step by step', href: '/learn/verilog/event-queue/', minutes: 13 },
          { kind: 'lesson', title: '= and <=, and the race between them', href: '/learn/verilog/races/', minutes: 14 },
          { kind: 'lesson', title: 'Loops that build hardware', href: '/learn/verilog/loops/', minutes: 12 },
        ],
      },
      {
        title: 'State and memory',
        skills: ['Resets and enables', 'State machine styles', 'Memory arrays'],
        items: [
          { kind: 'lesson', title: 'Registers with reset and enable', href: '/learn/verilog/registers/', minutes: 13 },
          { kind: 'lesson', title: 'Four ways to write a state machine', href: '/learn/verilog/state-machines/', minutes: 14 },
          { kind: 'lesson', title: 'Memories, and filling them from a file', href: '/learn/verilog/memories/', minutes: 14 },
        ],
      },
      {
        title: 'One design, many sizes',
        skills: [],
        items: [
          { kind: 'lesson', title: 'Parameters' },
          { kind: 'lesson', title: 'Generate' },
          { kind: 'lesson', title: 'Functions and tasks' },
          { kind: 'lesson', title: 'Directives, includes and files' },
        ],
      },
      {
        title: 'Testbenches in plain Verilog',
        skills: [],
        items: [
          { kind: 'lesson', title: 'Clock, reset and stimulus' },
          { kind: 'lesson', title: 'Tests that check themselves' },
          { kind: 'lesson', title: 'Files and random numbers' },
          { kind: 'lesson', title: 'Events, fork and join' },
        ],
      },
      {
        title: 'Delays and what\'s underneath',
        skills: [],
        items: [
          { kind: 'lesson', title: 'Delays that swallow a pulse' },
          { kind: 'lesson', title: 'Gates, strengths and shared wires' },
          { kind: 'lesson', title: 'Switches and your own primitives' },
          { kind: 'lesson', title: 'Timing checks' },
        ],
      },
      {
        title: 'What becomes a chip',
        skills: [],
        items: [
          { kind: 'lesson', title: 'The part that synthesis builds' },
          { kind: 'lesson', title: 'When the simulation and the chip disagree' },
          { kind: 'lesson', title: 'From Verilog to SystemVerilog' },
        ],
      },
    ],
  },
  {
    slug: 'computer-architecture',
    title: 'Computer architecture',
    art: 'arch',
    blurb: "How a CPU really runs your code. Build a RISC-V core piece by piece, then watch real programs move through it. It ends up as a small chip with a cache, a bus and interrupts.",
    meta: 'After digital logic',
    // The plan for every unit, and what each build stage will be: docs/cpu-course.md
    units: [
      {
        title: 'A CPU in one clock',
        skills: ['The fetch-execute loop', 'RISC-V instructions', 'The ALU', 'The register file', 'Branches and jumps', 'The single-cycle datapath'],
        items: [
          { kind: 'lesson', title: 'What a CPU does all day', href: '/learn/computer-architecture/what-a-cpu-does/', minutes: 12 },
          { kind: 'lesson', title: 'Reading a RISC-V instruction', href: '/learn/computer-architecture/reading-an-instruction/', minutes: 11 },
          { kind: 'lab', title: 'Build it: the ALU', href: '/capstones/riscv-cpu/alu/', minutes: 30 },
          { kind: 'lab', title: 'Build it: the registers', href: '/capstones/riscv-cpu/registers/', minutes: 20 },
          { kind: 'lab', title: 'Build it: the number inside the instruction', href: '/capstones/riscv-cpu/immediate/', minutes: 40 },
          { kind: 'lab', title: 'Build it: where to next', href: '/capstones/riscv-cpu/next-pc/', minutes: 40 },
          { kind: 'lab', title: 'Build it: control', href: '/capstones/riscv-cpu/control/', minutes: 45 },
          { kind: 'lab', title: 'Build it: the whole CPU, running programs', href: '/capstones/riscv-cpu/cpu/', minutes: 60 },
          { kind: 'lesson', title: 'The clock waits for the slowest', href: '/learn/computer-architecture/one-clock-one-instruction/', minutes: 10 },
        ],
      },
      {
        title: 'Five instructions at once',
        skills: ['CPU pipelines', 'Forwarding', 'Stalls', 'Branch prediction'],
        items: [
          { kind: 'lesson', title: 'Cutting the path in five', href: '/learn/computer-architecture/cutting-the-path-in-five/', minutes: 12 },
          { kind: 'lab', title: 'Build it: a register you can stop', href: '/capstones/riscv-pipeline/pipe-reg/', minutes: 15 },
          { kind: 'lab', title: 'Build it: five stages, and nothing looking out', href: '/capstones/riscv-pipeline/five-stages/', minutes: 60 },
          { kind: 'lesson', title: "Using an answer that isn't written yet", href: '/learn/computer-architecture/using-an-answer-early/', minutes: 12 },
          { kind: 'lab', title: 'Build it: forwarding', href: '/capstones/riscv-pipeline/forward/', minutes: 25 },
          { kind: 'lesson', title: 'The load you have to wait for', href: '/learn/computer-architecture/the-load-you-wait-for/', minutes: 10 },
          { kind: 'lab', title: 'Build it: wait, or throw it away', href: '/capstones/riscv-pipeline/hazard/', minutes: 35 },
          { kind: 'lab', title: 'Build it: the pipelined CPU', href: '/capstones/riscv-pipeline/pipelined-cpu/', minutes: 60 },
          { kind: 'lesson', title: 'Guessing which way a branch goes', href: '/learn/computer-architecture/guessing-a-branch/', minutes: 14 },
        ],
      },
      {
        title: 'Memory is far away',
        skills: ['Locality', 'Direct-mapped caches', 'Associativity', 'Write policies'],
        items: [
          { kind: 'lesson', title: 'Why caches work at all', href: '/learn/computer-architecture/why-caches-work/', minutes: 12 },
          { kind: 'lesson', title: 'A direct-mapped cache, bit by bit', href: '/learn/computer-architecture/a-cache-bit-by-bit/', minutes: 12 },
          { kind: 'lab', title: 'Build it: is it here?', href: '/capstones/riscv-cache/tag-store/', minutes: 25 },
          { kind: 'lab', title: 'Build it: go and get it', href: '/capstones/riscv-cache/refill/', minutes: 30 },
          { kind: 'lab', title: 'Build it: the cache', href: '/capstones/riscv-cache/cache/', minutes: 50 },
          { kind: 'lab', title: 'Build it: a CPU that can be told to wait', href: '/capstones/riscv-cache/wait-cpu/', minutes: 35 },
          { kind: 'lab', title: 'Build it: your CPU, with a cache', href: '/capstones/riscv-cache/cached-cpu/', minutes: 30 },
          { kind: 'lesson', title: 'When two addresses fight over one line', href: '/learn/computer-architecture/two-addresses-one-line/', minutes: 12 },
          { kind: 'lesson', title: 'What to do with a store', href: '/learn/computer-architecture/what-to-do-with-a-store/', minutes: 12 },
        ],
      },
      {
        title: 'Talking to the rest of the chip',
        skills: ['Ready and valid', 'Bus protocols', 'Traps and interrupts'],
        items: [
          { kind: 'lesson', title: 'Ready, valid, and who goes first', href: '/learn/computer-architecture/ready-and-valid/', minutes: 12 },
          { kind: 'lab', title: 'Build it: four places in a queue', href: '/capstones/riscv-soc/queue/', minutes: 35 },
          { kind: 'lesson', title: 'Two clocks for a letter', href: '/learn/computer-architecture/two-clocks-for-a-letter/', minutes: 11 },
          { kind: 'lab', title: 'Build it: a bridge to the bus', href: '/capstones/riscv-soc/apb-bridge/', minutes: 30 },
          { kind: 'lab', title: 'Build it: an alarm clock', href: '/capstones/riscv-soc/timer/', minutes: 30 },
          { kind: 'lesson', title: 'AXI is five handshakes', href: '/learn/computer-architecture/axi-is-five-handshakes/', minutes: 12 },
          { kind: 'lesson', title: 'Stopping mid-program and coming back', href: '/learn/computer-architecture/stopping-and-coming-back/', minutes: 14 },
          { kind: 'lab', title: 'Build it: where was I?', href: '/capstones/riscv-soc/trap-regs/', minutes: 45 },
          { kind: 'lab', title: 'Build it: a CPU that can be interrupted', href: '/capstones/riscv-soc/trap-cpu/', minutes: 60 },
          { kind: 'lab', title: 'Build it: the whole chip', href: '/capstones/riscv-soc/soc/', minutes: 40 },
        ],
      },
      {
        title: 'Running compiled code',
        skills: ['Calling convention', 'Bytes and half-words'],
        items: [
          { kind: 'lesson', title: 'What a C function turns into', href: '/learn/computer-architecture/what-a-c-function-turns-into/', minutes: 14 },
          { kind: 'lesson', title: 'One byte at a time', href: '/learn/computer-architecture/one-byte-at-a-time/', minutes: 11 },
          { kind: 'lab', title: 'Build it: one byte, please', href: '/capstones/riscv-c/load-bytes/', minutes: 20 },
          { kind: 'lab', title: 'Build it: change one, keep three', href: '/capstones/riscv-c/store-bytes/', minutes: 15 },
          { kind: 'lesson', title: 'Who saves what', href: '/learn/computer-architecture/who-saves-what/', minutes: 13 },
          { kind: 'lab', title: 'Build it: stopping on purpose', href: '/capstones/riscv-c/cause-regs/', minutes: 25 },
          { kind: 'lesson', title: 'From main.c to your CPU', href: '/learn/computer-architecture/from-main-to-your-cpu/', minutes: 13 },
          { kind: 'lab', title: 'Build it: all of RV32I, and run C on it', href: '/capstones/riscv-c/rv32i-cpu/', minutes: 50 },
        ],
      },
      {
        title: 'More than one per clock',
        skills: ['Superscalar', 'Out-of-order execution'],
        items: [
          { kind: 'lesson', title: 'Two at a time', href: '/learn/computer-architecture/two-at-a-time/', minutes: 12 },
          { kind: 'lesson', title: 'Two results, one name', href: '/learn/computer-architecture/two-results-one-name/', minutes: 13 },
          { kind: 'lesson', title: 'Start early, finish in order', href: '/learn/computer-architecture/start-early-finish-in-order/', minutes: 15 },
          { kind: 'lesson', title: 'Where it stops paying', href: '/learn/computer-architecture/where-it-stops-paying/', minutes: 13 },
        ],
      },
    ],
  },
  {
    slug: 'verification',
    title: 'Verification',
    art: 'verify',
    blurb: "Prove a design works before it's built: testbenches, cocotb, SystemVerilog, UVM and formal.",
    meta: 'After digital logic',
    units: [
      {
        title: 'Why verification is most of the work',
        skills: ['Testbench anatomy'],
        items: [
          { kind: 'lesson', title: 'What a testbench does', href: '/learn/verification/what-a-testbench-does/', minutes: 7 },
        ],
      },
      {
        title: 'Testbench structure',
        skills: ['Stimulus and checkers', 'Reference models'],
        items: [{ kind: 'lesson', title: 'Checkers and reference models', minutes: 12 }],
      },
      {
        title: 'cocotb: tests in Python',
        skills: ['cocotb basics', 'Finding bugs'],
        items: [
          { kind: 'lesson', title: 'Your first cocotb test', href: '/learn/verification/first-cocotb-test/', minutes: 14 },
          { kind: 'lesson', title: "A passing test isn't proof", href: '/learn/verification/passing-isnt-proof/', minutes: 12 },
          { kind: 'lesson', title: 'Drivers and monitors in cocotb', minutes: 15 },
        ],
      },
      {
        title: 'SystemVerilog for verification',
        skills: ['Classes', 'Constrained random'],
        items: [{ kind: 'lesson', title: 'Constrained random, gently', href: '/learn/verification/constrained-random/', minutes: 12 }],
      },
      {
        title: 'Functional coverage',
        skills: ['Covergroups and bins'],
        items: [{ kind: 'lesson', title: "Knowing when you're done", href: '/learn/verification/knowing-when-youre-done/', minutes: 12 }],
      },
      {
        title: 'Assertions',
        skills: ['SVA basics'],
        items: [{ kind: 'lesson', title: 'Properties that watch every cycle', href: '/learn/verification/properties-that-watch-every-cycle/', minutes: 14 }],
      },
      {
        title: 'UVM',
        skills: ['UVM architecture', 'Sequences and agents'],
        items: [
          { kind: 'lesson', title: 'UVM, drawn out', href: '/learn/verification/uvm-drawn-out/', minutes: 10 },
          { kind: 'lab', title: 'Scoreboard a FIFO', href: '/learn/verification/scoreboard-a-fifo/', minutes: 20 },
        ],
      },
      {
        title: 'Formal verification',
        skills: ['Properties', 'Assumptions and cover', 'Induction', 'Equivalence checking', 'State machine extraction', 'SymbiYosys'],
        items: [
          { kind: 'lesson', title: 'Proving instead of testing', href: '/learn/verification/proving-instead-of-testing/', minutes: 14 },
          { kind: 'practice', title: 'Crack the lock', href: '/prove/crack-the-lock/' },
          { kind: 'practice', title: 'Both lights are green', href: '/prove/both-green/' },
          { kind: 'lesson', title: 'What you may assume', href: '/learn/verification/what-you-may-assume/', minutes: 12 },
          { kind: 'practice', title: 'Wolf, goat and cabbage', href: '/prove/river-crossing/' },
          { kind: 'practice', title: 'Rules for an arbiter', href: '/prove/rules-for-an-arbiter/' },
          { kind: 'lesson', title: 'The proof that gets stuck', href: '/learn/verification/the-proof-that-gets-stuck/', minutes: 13 },
          { kind: 'practice', title: 'Two counters that always agree', href: '/prove/two-counters/' },
          { kind: 'lesson', title: 'Are these two the same?', href: '/learn/verification/are-these-two-the-same/', minutes: 11 },
          { kind: 'practice', title: 'One wrong corner', href: '/prove/one-wrong-corner/' },
          { kind: 'lesson', title: 'The state machine in your code', href: '/learn/verification/the-state-machine-in-your-code/', minutes: 10 },
          { kind: 'practice', title: 'No way out', href: '/prove/no-way-out/' },
          { kind: 'lesson', title: 'The same proof on your own machine', href: '/learn/verification/the-same-proof-on-your-own-machine/', minutes: 7 },
        ],
      },
      {
        title: 'Debugging a failing regression',
        skills: ['Reading a failure'],
        items: [
          { kind: 'lesson', title: 'From red test to root cause', href: '/learn/verification/red-test-to-root-cause/', minutes: 14 },
          { kind: 'practice', title: 'The debugging gym', href: '/gym/' },
        ],
      },
    ],
  },
  {
    slug: 'fpga', title: 'FPGA design', art: 'fpga', blurb: 'Put your designs on real hardware with open tools: UART, video output and a soft CPU.', meta: 'After digital logic',
    units: [
      {
        title: 'Your design on a real board',
        skills: ['Lookup tables', 'The FPGA build flow', 'Pin constraints', 'Clock enables'],
        items: [
          { kind: 'lesson', title: "What's inside an FPGA", minutes: 14, href: '/learn/fpga/inside-an-fpga/' },
          { kind: 'practice', title: 'Sixteen bits', href: '/practice/sixteen-bits/' },
          { kind: 'lesson', title: 'From Verilog to a chip full of switches', minutes: 15, href: '/learn/fpga/from-verilog-to-bits/' },
          { kind: 'practice', title: 'Place it yourself', href: '/practice/place-it-yourself/' },
          { kind: 'lesson', title: 'Blink an LED on a real board', minutes: 20, href: '/learn/fpga/blink-an-led/' },
          { kind: 'lab', title: 'Run it on a real board', href: '/board/', minutes: 15 },
          { kind: 'lesson', title: 'One clock, many speeds', minutes: 14, href: '/learn/fpga/clock-enables/' },
          { kind: 'practice', title: 'Kitchen timer', href: '/practice/sequential/kitchen-timer/' },
        ],
      },
      {
        title: 'Talking to the outside world',
        skills: ['UART', 'Video timing'],
        items: [
          { kind: 'lesson', title: 'A UART you can type into', minutes: 18, href: '/learn/fpga/uart/' },
          { kind: 'practice', title: 'One wire, ten bits', href: '/practice/one-wire/' },
          { kind: 'lab', title: 'Build it: the transmitter', href: '/capstones/serial-console/transmitter/', minutes: 45 },
          { kind: 'lab', title: 'Build it: the receiver', href: '/capstones/serial-console/receiver/', minutes: 60 },
          { kind: 'lab', title: 'Build it: reading commands', href: '/capstones/serial-console/command-parser/', minutes: 60 },
          { kind: 'lab', title: 'Build it: a chip you can type to', href: '/capstones/serial-console/console/', minutes: 60 },
          { kind: 'lesson', title: 'Video out: sync pulses and pixels', minutes: 18, href: '/learn/fpga/video-out/' },
          { kind: 'practice', title: 'Aim the beam', href: '/practice/aim-the-beam/' },
          { kind: 'lab', title: 'Build it: sync pulses', href: '/capstones/video/sync-timing/', minutes: 40 },
          { kind: 'lab', title: 'Build it: colour bars', href: '/capstones/video/colour-bars/', minutes: 30 },
          { kind: 'lab', title: 'Build it: a sprite on top', href: '/capstones/video/sprite/', minutes: 45 },
          { kind: 'lab', title: 'Build it: the whole video card', href: '/capstones/video/bouncing-chip/', minutes: 60 },
        ],
      },
      {
        title: 'A computer of your own',
        skills: ['Soft CPUs'],
        items: [
          { kind: 'lesson', title: 'A small soft CPU on the board', minutes: 20 },
          { kind: 'lab', title: 'Build it: a chip around your CPU', href: '/capstones/riscv-soc/soc/', minutes: 60 },
        ],
      },
    ],
  },
  {
    slug: 'chip-design', title: 'Chip design', art: 'wafer', blurb: 'From RTL to GDS with open tools, finishing with a real tapeout on a shared shuttle.', meta: 'After timing',
    units: [
      {
        title: 'From RTL to silicon',
        skills: ['The ASIC flow', 'Synthesis', 'Standard cells', 'Layout layers'],
        items: [
          { kind: 'lesson', title: 'From Verilog to a chip you can hold', href: '/learn/chip-design/verilog-to-chip/', minutes: 12 },
          { kind: 'lesson', title: 'What synthesis turns your code into', href: '/learn/chip-design/what-synthesis-does/', minutes: 12 },
          { kind: 'lesson', title: 'Inside a standard cell', href: '/learn/chip-design/standard-cell/', minutes: 14 },
        ],
      },
      {
        title: 'Your first tapeout',
        skills: ['Tiny Tapeout tiles', 'Pins and I/O', 'Submitting a design'],
        items: [
          { kind: 'lesson', title: 'Make a Tiny Tapeout design', minutes: 20 },
          { kind: 'lab', title: 'Lay out your own Verilog', href: '/silicon/' },
          { kind: 'lab', title: 'Look around inside a finished chip', href: '/silicon/view/' },
        ],
      },
      {
        title: 'Physical design',
        skills: ['Floorplanning', 'Placement', 'Clock trees', 'Routing'],
        items: [{ kind: 'lesson', title: 'Place and route, step by step', minutes: 16 }],
      },
      {
        title: 'Sign-off',
        skills: ['Static timing', 'DRC and LVS'],
        items: [{ kind: 'lesson', title: 'Reading a timing report', href: '/learn/timing/reading-a-timing-report/', minutes: 15 }],
      },
    ],
  },
  {
    slug: 'timing',
    title: 'Timing and synthesis',
    art: 'timing',
    blurb: 'What your code turns into, how fast it can run, and why clocks crossing domains is scary.',
    meta: 'After digital logic',
    units: [
      {
        title: 'Why gates take time',
        skills: ['Gate delay', 'Logical effort', 'Wire delay'],
        items: [
          { kind: 'lesson', title: 'Why gates take time', href: '/learn/timing/why-gates-take-time/', minutes: 12 },
          { kind: 'lesson', title: 'Sizing a path with logical effort', href: '/learn/timing/logical-effort/', minutes: 14 },
          { kind: 'lesson', title: 'Wires are the slow part now', minutes: 10 },
        ],
      },
      {
        title: 'Static timing',
        skills: ['The timing equation', 'Slack', 'Clock skew', 'Pipelining', 'Timing reports', 'SDC constraints'],
        items: [
          { kind: 'lesson', title: 'The timing equation', href: '/learn/timing/the-timing-equation/', minutes: 12 },
          { kind: 'lesson', title: 'Clock skew and jitter', minutes: 12 },
          { kind: 'lesson', title: 'Pipelining: buying speed with latency', href: '/learn/timing/pipelining/', minutes: 12 },
          { kind: 'lesson', title: 'Reading a timing report', href: '/learn/timing/reading-a-timing-report/', minutes: 15 },
          { kind: 'lesson', title: 'Constraints: telling the tool what you meant', minutes: 14 },
        ],
      },
      {
        title: 'Synthesis',
        skills: ['What synthesis does', 'Standard cells', 'Area, timing, power'],
        items: [{ kind: 'lesson', title: 'What synthesis turns your code into', href: '/learn/chip-design/what-synthesis-does/', minutes: 12 }],
      },
      {
        title: 'Metastability and clock domains',
        skills: ['Metastability', 'Synchronizers', 'Multi-bit crossings', 'Async FIFOs'],
        items: [
          { kind: 'lesson', title: "Metastability: the flip-flop that can't decide", href: '/learn/timing/metastability/', minutes: 14 },
          { kind: 'lesson', title: 'The two-flop synchronizer', href: '/learn/timing/synchronizers/', minutes: 14 },
          { kind: 'lesson', title: 'Crossing a bus between clocks', href: '/learn/timing/crossing-a-bus/', minutes: 16 },
        ],
      },
      {
        title: 'Resets',
        skills: ['Sync vs async reset', 'Reset synchronizers'],
        items: [{ kind: 'lesson', title: 'Resets, honestly compared', href: '/learn/timing/resets/', minutes: 12 }],
      },
      {
        title: 'The analog underneath',
        skills: ['Where setup comes from', 'Resolution time', 'Ringing', 'Crosstalk'],
        items: [
          { kind: 'lesson', title: 'Where setup time comes from', href: '/learn/timing/where-setup-comes-from/', minutes: 16 },
          { kind: 'lesson', title: 'Measuring τ in SPICE', href: '/learn/timing/measuring-tau/', minutes: 15 },
          { kind: 'lesson', title: "Ringing and crosstalk: when a 1 isn't clean", href: '/learn/timing/ringing-and-crosstalk/', minutes: 18 },
        ],
      },
    ],
  },
  {
    slug: 'pcb', title: 'PCB design', art: 'board', blurb: 'Schematics, layout, power and bring-up in KiCad. Design a board and order it.', meta: 'No prerequisites',
    units: [
      {
        title: 'Reading a board',
        skills: ['Board layers', 'Footprints and pads', 'Traces and vias'],
        items: [
          { kind: 'lesson', title: 'Read a real board', href: '/learn/pcb/read-a-board/', minutes: 12 },
          { kind: 'lesson', title: 'From schematic to layout', minutes: 12 },
        ],
      },
      {
        title: 'Schematics in KiCad',
        skills: ['Symbols and nets', 'Reading datasheets'],
        items: [{ kind: 'lesson', title: 'Draw your first schematic', minutes: 15 }],
      },
      {
        title: 'Layout',
        skills: ['Placing parts', 'Routing a board', 'Power and decoupling'],
        items: [{ kind: 'lesson', title: 'Where decoupling capacitors go, and why', minutes: 12 }],
      },
      {
        title: 'Making it real',
        skills: ['Gerbers and ordering', 'Bring-up'],
        items: [{ kind: 'lesson', title: 'Order a board and bring it up', minutes: 15 }],
      },
    ],
  },
  {
    slug: 'rf', title: 'RF basics', art: 'rf', blurb: 'Transmission lines, the Smith chart and matching, with calculators you can play with.', meta: 'After PCB design',
    units: [
      {
        title: 'Waves on wires',
        skills: ['Reflections', 'Characteristic impedance', 'Termination'],
        items: [
          { kind: 'lesson', title: 'Why a wire talks back', href: '/learn/rf/reflections/', minutes: 14 },
          { kind: 'lesson', title: 'Termination in practice', minutes: 10 },
        ],
      },
      {
        title: 'The Smith chart',
        skills: ['Reading the Smith chart', 'Matching networks'],
        items: [{ kind: 'lesson', title: 'The Smith chart without fear', minutes: 16 }],
      },
      {
        title: 'Filters and frequency',
        skills: ['RC and LC filters', 'Bode plots'],
        items: [{ kind: 'lesson', title: 'Your first filter, in SPICE', minutes: 12 }],
      },
    ],
  },
  {
    slug: 'firmware', title: 'Embedded firmware', art: 'mcu', blurb: 'Bare-metal C, registers, interrupts and drivers. Simulated boards included.', meta: 'No prerequisites',
    units: [
      {
        title: 'Talking to hardware',
        skills: ['Memory-mapped I/O', 'Bits and masks', 'Inputs and pull-ups'],
        items: [
          { kind: 'lesson', title: 'Registers are just memory', href: '/learn/firmware/registers-are-memory/', minutes: 12 },
          { kind: 'practice', title: 'Set one bit, leave the rest alone' },
        ],
      },
      {
        title: 'Time and interrupts',
        skills: ['Timers', 'Interrupts'],
        items: [{ kind: 'lesson', title: 'Blink without waiting', minutes: 14 }],
      },
      {
        title: 'Serial buses',
        skills: ['UART', 'SPI', 'I2C'],
        items: [{ kind: 'lesson', title: 'Send a byte over UART', minutes: 14 }],
      },
      {
        title: '32-bit microcontrollers',
        skills: ['RP2040 basics', 'DMA'],
        items: [{ kind: 'lesson', title: 'The same blink on an RP2040', minutes: 14 }],
      },
    ],
  },
];

// units: skill names from the courses above, so each one links to where it's taught and fills in as you pass it.
// planned: the ones no course teaches yet. They're shown, but not counted. (tests/courses.test.js) The same goes for
// a unit whose part of its course isn't written, without listing it here.
export const roadmaps = [
  {
    id: 'rtl', name: 'RTL design', planned: ['Low power'], what: 'Writes the logic inside chips and FPGAs: datapaths, state machines, interfaces.',
    projects: [{ name: 'UART transmitter and receiver', href: '/capstones/serial-console/' }, { name: 'A 5-stage RISC-V core', href: '/capstones/riscv-pipeline/' }, { name: 'Your own Tiny Tapeout design' }],
    interview: 'FIFOs, clock-domain crossing, FSM coding and timing questions come up most.',
    stages: [
      { name: 'Foundations', units: ['Logic gates', 'Truth tables', 'Combinational circuits'] },
      { name: 'Memory and state', units: ['The D flip-flop', 'Counters', 'States and transitions'] },
      { name: 'Verilog for design', units: ['Modules and ports', 'always blocks', 'Parameters'] },
      { name: 'Making it real', units: ['What synthesis does', 'The timing equation', 'Synchronizers'] },
      { name: 'Systems', units: ['Bus protocols', 'CPU pipelines', 'Low power'] },
    ],
  },
  {
    id: 'dv', name: 'Verification', what: 'Proves a design works before it is built, using testbenches, coverage and formal tools.',
    projects: [{ name: 'A scoreboard testbench for a FIFO', href: '/learn/verification/scoreboard-a-fifo/' }, { name: 'UVM environment for an APB slave' }, { name: 'Formal proof of an arbiter' }],
    interview: 'SystemVerilog OOP, constrained random, coverage and debugging a failing test.',
    stages: [
      { name: 'Foundations', units: ['Logic gates', 'The D flip-flop'] },
      { name: 'Testbench basics', units: ['Self-checking tests', 'cocotb basics'] },
      { name: 'SystemVerilog', units: ['Classes', 'Constrained random', 'SVA basics'] },
      { name: 'UVM', units: ['Sequences and agents', 'Reference models', 'Covergroups and bins'] },
      { name: 'Formal', units: ['Properties', 'SymbiYosys'] },
    ],
  },
  {
    id: 'pd', name: 'Physical design', what: 'Turns a netlist into a real layout: placement, routing and timing closure.',
    projects: [{ name: 'Run RTL to GDS with OpenLane' }, { name: 'Close timing on a small core' }],
    interview: 'Setup and hold, clock trees, congestion and reading timing reports.',
    stages: [
      { name: 'Foundations', units: ['Logic gates', 'CMOS gates'] },
      { name: 'Synthesis', units: ['Standard cells', 'Synthesis'] },
      { name: 'Layout', units: ['Floorplanning', 'Placement', 'Routing'] },
      { name: 'Sign-off', units: ['Static timing', 'DRC and LVS'] },
    ],
  },
  {
    id: 'fpga', name: 'FPGA', what: 'Builds systems on programmable chips, from video pipelines to soft CPUs.',
    projects: [{ name: 'A picture on a screen, from your own logic', href: '/capstones/video/' }, { name: 'RISC-V soft core with peripherals', href: '/capstones/riscv-soc/' }],
    interview: 'Resource usage, timing constraints and debugging on real hardware.',
    stages: [
      { name: 'Foundations', units: ['Logic gates', 'The D flip-flop'] },
      { name: 'Verilog', units: ['Modules and ports', 'always blocks'] },
      { name: 'Toolchain', units: ['Open toolchain', 'Lookup tables', 'The FPGA build flow', 'Pin constraints', 'Clock enables'] },
      { name: 'Systems', units: ['UART transmitter', 'Video timing', 'Soft CPUs'] },
    ],
  },
  {
    id: 'hw', name: 'Hardware (PCB)', planned: ['Ohm and Kirchhoff'], what: 'Designs the boards chips live on: schematics, layout, power and bring-up.',
    projects: [{ name: 'A USB-powered microcontroller board' }, { name: 'RF front-end with a bias tee' }],
    interview: 'Decoupling, impedance, power budgets and how you debug a dead board.',
    stages: [
      { name: 'Circuits', units: ['Ohm and Kirchhoff', 'RC and LC filters'] },
      { name: 'Schematics', units: ['Symbols and nets', 'Reading datasheets'] },
      { name: 'Layout', units: ['Traces and vias', 'Power and decoupling'] },
      { name: 'Advanced', units: ['Characteristic impedance', 'Bring-up'] },
    ],
  },
  {
    id: 'fw', name: 'Embedded', planned: ['RTOS basics', 'Low power'], what: 'Writes the code that runs directly on microcontrollers and talks to hardware.',
    projects: [{ name: 'Bare-metal drivers for UART, SPI, I2C' }, { name: 'A small RTOS-based sensor node' }],
    interview: 'Pointers, volatile, interrupts and memory-mapped registers.',
    stages: [
      { name: 'C for hardware', units: ['Bits and masks'] },
      { name: 'Bare metal', units: ['Memory-mapped I/O', 'Interrupts'] },
      { name: 'Drivers', units: ['UART', 'SPI', 'I2C'] },
      { name: 'Systems', units: ['DMA', 'RTOS basics', 'Low power'] },
    ],
  },
];

/** Stable id for a skill name, used as the localStorage key. */
export const skillId = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
