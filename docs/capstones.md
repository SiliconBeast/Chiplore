# Capstones

Bigger builds at `/capstones/`. Each capstone is one real design split into stages. Every stage is graded by the judge in the browser, and the code a learner passes becomes a part of the next stage: stage 4 of the video card instantiates the learner's own `video_timing`, `pattern_gen` and `sprite`. At the end there is something to use: a monitor to watch, a terminal to type into, a filter to listen to.

| capstone | stages | ends with |
|---|---|---|
| **Pixels on a screen** (`video`) | sync timing, colour bars, sprite, the whole card | a monitor that locks onto the learner's syncs and plays the bouncing sprite live |
| **A console over serial** (`serial-console`) | UART transmitter, receiver, command parser, console | a terminal wired to the learner's chip, with its eight LEDs |
| **Quiet the hiss** (`audio-filter`) | round and saturate, moving average, 8-tap FIR, one-multiplier FIR | a scope and speaker, then Yosys counting the gates in both filters |
| **Catch the glitch** (`logic-analyzer`) | trigger, capture buffer, skip to the nth match | a bus with one bad request in it, and the 16 samples the learner's analyzer kept |
| **A synth that plays** (`tiny-synth`) | oscillator, envelope, a player with a tune in ROM | the tune, rendered through the learner's design and played out loud |
| **Across two clocks** (`async-fifo`) | Gray pointer, full and empty, synchronizer, the whole FIFO | two clocks with a speed slider each, and bytes going round the ring between them |
| **Make it turn** (`stepper`) | PWM, step sequencer, a move with a ramp | a motor that turns with the coil outputs, and the speed of every step |
| **What went past on the wire** (`packet-sniffer`) | CRC, frame check, capture | text sent as frames over a noisy line, decoded and marked good or damaged |
| **Life on the video card** (`life`) | one cell, a row, the board, on the screen | a glider on the monitor, drawn by the learner's own video card |
| **A CPU, from the ALU up** (`riscv-cpu`) | ALU, registers, immediate, next pc, control, the CPU | the learner's CPU running real programs a clock at a time, with every value on the wires |
| **Five instructions at once** (`riscv-pipeline`) | pipeline register, five stages, forwarding, hazards, the pipelined CPU | the same programs with five instructions in flight: every forwarded value, wait and thrown-away instruction |
| **A cache for your CPU** (`riscv-cache`) | tags, refill, the cache, a CPU that can wait, the two together | every load and store of a program: which line it looks in, whether it hits, and what the miss costs |
| **A chip around your CPU** (`riscv-soc`) | queue, APB bridge, timer, trap registers, an interruptible CPU, the chip | programs with a handler: who is running, what the timer is waiting for, and the letters on their way out |
| **Run C on your CPU** (`riscv-c`) | byte loads, byte stores, trap causes, all of RV32I | C programs beside the instructions gcc made of them, on the learner's CPU, and the 40 official tests |

The first nine have nothing to do with a CPU, on purpose: they cover what a CPU doesn't (sync timing, clock-tolerant serial, fixed point, area against time, crossing clocks, checking data on a wire). The last five are the build halves of the computer architecture course. See [cpu-course.md](cpu-course.md).

## Files

| path | what |
|---|---|
| `src/data/capstones.js` | the capstones: title, blurb, what it builds, payoff line, skills, art, and `board` (how it runs on real hardware); `refLibrary()`, `stageSlug()` |
| `src/content/capstones/<capstone>/<NN>-<stage>.md` | one stage: the problem format plus `capstone`, `stage`, `payoff` |
| `src/content/capstones/<capstone>/board.v` | the top module that gives the finished design buttons, LEDs and a serial line on a real board |
| `src/data/capstone-boards.js` | hands the pages each `board.v` plus the shared `src/lib/capstone/board_parts.v` |
| `src/scripts/capstone-board.js` | "Run it on a real board": the learner's parts plus `board.v`, sent to `/board/` |
| `src/content.config.ts` | the `capstones` schema (shares the graded fields with `problems`) |
| `src/pages/capstones/` | the list, each capstone's page (block diagram, stages) and the stage workbench |
| `src/components/CapstoneMap.astro` | "How the parts fit": the finished design with its lid off, and a walk through it |
| `src/data/capstone-fit.js`, `src/lib/capstone/fit.js` | what that drawing shows for each capstone; the layout, done by ELK at build time |
| `src/scripts/capstone-stage.js` | the workbench: editor, checks, waves, messages, payoff tab |
| `src/scripts/capstone-store.js` | passed code per stage, and the "mine or ours" parts choice, in localStorage |
| `src/scripts/payoffs/` | the payoff views, one file per `kind`; `src/styles/payoffs.css` styles the newer ones |
| `src/lib/capstone/` | pure helpers: the monitor model (`raster.js`), live stepping and UART encode/decode (`live.js`), scope drawing and audio (`scope.js`), comparison designs (`designs.js`), and one file per newer bench (`analyzer`, `synth`, `fifo`, `motor`, `packet`, `life`) |
| `tests/capstones/` | every stage's reference and starter, the classic mistakes, and checks that the references do what the statements say |
| `e2e/capstones.spec.js` | every stage in the browser, plus the benches (monitor, sprite, receiver slider, terminal, synthesis) |

## How the parts fit

Each capstone's page draws the finished design as it really is: every part sits inside the module that instantiates it, and the wires carry the names and widths from the Verilog. Thick wires are more than one bit. Dashed parts are code the learner writes in the enclosing stage. Clicking a part lists what goes in and out of it (from the stages' `ports`), and the green button follows one thing through the design, step by step.

To add one, write an entry in `src/data/capstone-fit.js` (the format is at the top of the file) and run `node --test tests/capstones/fit.test.js`. You don't place anything by hand. The test compares the entry with the reference solutions: parts have to be real instances, none may be missing, ports have to exist and point the right way, and every wire between two parts has to be a connection the code makes. It can't check the words or the values in the walk, so work those out from the reference.

List the parts in the order the data goes through them. That's the order they're drawn in, left to right, or top to bottom on a phone. `clk` and `rst` are left out, because they go everywhere.

## How a stage is graded

The same judge as the problem bank (`docs/problem-bank.md`), with two additions:

1. **Library files.** `judge(problem, code, sim, { library })` compiles extra files next to the learner's. The page passes the learner's own passing code for every earlier stage, or our reference for stages they haven't passed (or for all of them, if they pick "Use ours"). The reference side always uses `problem.refLibrary`, the earlier references. A module the learner defines again in their own file wins over the library copy.
2. **Transaction checks** (`observe:`), for designs where what comes out matters more than the exact cycle. See below.

Passing a stage stores the code (`chiplore:capstones:v1`), records a `practice` for the stage's skills, and a `lab` on the last stage.

## Writing a stage

Copy a stage from the same capstone. The frontmatter is the problem format (title, topic, top, clock, summary, ports, starter, solution, hints, phases, mistakes, debrief, skills) plus:

```yaml
capstone: serial-console     # slug in src/data/capstones.js
stage: 3                     # 1, 2, 3 ... in order; the file name's NN- matches
payoff: { kind: serial, show: commands }
observe:                     # optional
  events:
    - { on: wr_en, fields: [wr_addr, wr_data] }
```

A stage can also borrow parts from another capstone with `uses: [video/01-sync-timing]`. The learner's own passing code for that stage is used if they have it, ours if not, exactly like an earlier stage. Life draws on the video card's timing this way.

The starter has to build against the earlier references and fail. Starters for later stages usually instantiate one earlier part, to show how.

### Stream stimulus

Three generators for inputs that carry data, all seeded and all in `src/lib/judge/stimulus.js`. A phase without `cycles` lasts as long as its stream; a phase shorter than its stream is an error.

| value | gives |
|---|---|
| `{ uart: "Hi", baud: 8, gap: 2, lead: 16, stop: 1 }` | a UART line: idle 1, start bit, 8 data bits LSB first, stop bit. `baud` (clocks per bit) may be fractional, to model a sender whose clock is off. `uart: { random: 12 }` sends random bytes |
| `{ text: "W2A5", every: 3 }` | one byte every 3 cycles, held in between |
| `{ tone: [[70, 48], [30, 4]], noise: 12, every: 4, samples: 120 }` | signed samples: sines of the given amplitude and period (in samples), plus noise |
| `{ strobe: in_byte }` | 1 on the cycles where the named stream input gets a new value: the valid that goes with `text` or `tone` |

Two more, for control inputs:

| value | gives |
|---|---|
| `{ at: [0, 9] }` | 1 on those cycles of the phase, 0 on the rest. Easier to read than a long `seq` of zeros |
| `{ clock: 14 }` | a second clock with a 14 ns period (the judged clock's is 10 ns; fractions are fine). It runs on its own time, and an edge that would land exactly on a judged-clock edge moves half a nanosecond later, so the result never depends on which came first |

### Transaction checks

```yaml
observe:
  events: [{ on: valid, fields: [data, frame_err] }]   # the fields, every cycle `on` is 1
  serial: [{ line: tx, baud: 8 }]                      # bytes decoded off a UART line
  final:  [leds]                                       # the value on the phase's last cycle
```

Outputs named here leave the cycle-by-cycle compare. Each phase compares the events that happen inside it, in order, so give a phase enough idle time at the end for the last reply to finish. Failures read as sentences: "tx should carry '5' 'A' '\n'. Yours carried '5' '\n'."

### Payoffs

| `payoff` | view |
|---|---|
| `{ kind: raster, mode: sync }` | the monitor. It only sees hsync, vsync, de and rgb, locks onto the falling sync edges and places pixels by time since the edge, so a wrong porch moves the picture. `frames: N` adds "Play it live" after a pass |
| `{ kind: raster, mode: xy }` | paints every (x, y) from the last check, blanking included; colour in the blanking is outlined in red |
| `{ kind: raster, mode: sprite }` | runs the learner's sprite block live over the colour bars; click or use the arrow keys to move it |
| `{ kind: serial, line: tx, baud: 8 }` | decodes the tx line, and sends any word through the learner's transmitter with a bit-by-bit drawing of the first frame |
| `{ kind: serial, show: events }` | sends a word into the learner's receiver with a clock-error slider, next to ours |
| `{ kind: serial, show: commands }` | feeds a typed line to the parser and lists the pulses |
| `{ kind: serial, show: terminal }` | a terminal on the learner's rx and tx, and LEDs on `leds`; opens after a pass |
| `{ kind: scope, show: transfer }` | sweeps a combinational block's input, full range and zoomed |
| `{ kind: scope, input: x, every: 4 }` | input and output of a filter, and one second of audio rendered through the learner's design. `synth: [a, b]` adds a cell count of both, plus `fir8_loadable` |

| `{ kind: raster, mode: sync, live: "..." }` | the monitor again, with the capstone's own line of text while it plays live (Life uses it) |
| `{ kind: analyzer, show: trigger / capture / skip }` | probe waves to click on; a bus and the 16 samples kept; the same with a glitch to find |
| `{ kind: synth, show: tone / note / tune }` | pitch slider and speaker; one note's envelope; the whole tune, with each pitch measured off the samples |
| `{ kind: fifo, show: gray / flags / sync / bridge }` | what a late sample could read; a ring worked by hand; a pointer crossing over; the whole FIFO between two clocks |
| `{ kind: motor, show: pwm / steps / move }` | duty and a lamp; a motor stepped by hand; a whole move with its speed curve |
| `{ kind: packet, show: crc / frame / decoder }` | flip a data bit; flip any bit of a frame; send text over a noisy line |
| `{ kind: life, show: cell / row / board }` | nine cells; a board stepped by the learner's row; the learner's own board |
| `{ kind: cpu, show: alu / regs / imm / next / control / cpu }` | ten answers at once; a register file clocked by hand; an instruction's bits; every branch for two values; the datapath lit by their signals; whole programs |
| `{ kind: cpu, show: conveyor / bare / forward / hazard / pipe }` | four pipeline registers in a row; programs on five stages with no hazard handling; which of three values gets picked; what two neighbouring instructions do to each other; programs on the finished pipeline |
| `{ kind: cpu, show: tags / refill / cache / wait / cached }` | look an address up or fill its line; one miss clock by clock; a program's loads and stores on the cache alone; a CPU stopped more and more often; programs on the CPU and cache together |
| `{ kind: cpu, show: queue / bridge / timer / csr / trap / soc }` | push and take letters; two bus transfers signal by signal; set an alarm; an interrupt and the way back by hand; programs on the interruptible CPU; programs on the whole chip |
| `{ kind: cpu, show: loadb / storeb / cause / rv32i }` | a byte on its way out of a word; four lanes and which of them write; an `ecall`, an `ebreak` or the timer by hand; compiled C and the official tests |

All of them run the learner's design with the Simulator the judge already built (`trace.sim`), through `Live` in `src/lib/capstone/live.js`. Nothing leaves the browser; audio is Web Audio from a generated buffer.

### Voice

The problem bank's voice rules apply. A stage statement says exactly what is checked and when. The debrief says one true thing about real hardware. Check claims: the FIR debrief's cost story is pinned by a test (`tests/capstones/truth.test.js`), because the obvious version of it ("one multiplier is a fraction of the hardware") turned out false for fixed weights.

### Tests

```
npm test                                         # includes tests/capstones/
STAGE=video/03-sprite node --test tests/capstones/stages.test.js
npx playwright test e2e/capstones.spec.js        # after npm run build
```

`stages.test.js` builds every reference against the earlier references and fails the starter. `mistakes.test.js` holds one wrong answer per lesson a stage teaches (active-high sync, sprite wrap-around, sampling at the bit edge, no reply queue, truncating instead of rounding...) and the check that must catch it. `truth.test.js` checks the references from outside: decoded bytes, the FIR impulse response, monitor lock, the cost story. `payoffs.test.js` does the same for the newer benches: the tune really is Ode to Joy when you measure its pitch, a move really takes the steps asked for, a glider comes home after 32 generations.

## Running a capstone on a real board

Passing the last stage shows "Run it on a real board", there and on the capstone's own page. It sends the learner's parts, the last stage and a small top module to `/board/` ([fpga-boards.md](fpga-boards.md)), where they get a file tab each.

`board.v` is that top module. It turns what the design needs into what a board has: at most five or six LEDs, two buttons (a third, `slow`, is optional because the Tang Nano 9K only has two), a serial line and four header pins. All ten run from the board page's 460,800 Hz clock, which is 8 ticks per bit at 57600 baud. The wrapper wires ports by name, so use these: `clk`, `rst`, `led`, `tx`, `rx`, `gpio`; any other input gets a button.

| capstone | on the board |
|---|---|
| `video`, `life` | the picture in a serial terminal, one letter per pixel, about 4 frames a second |
| `serial-console` | the last stage as it is, no `board.v` |
| `audio-filter` | makes its own noisy tone, and plots input and output down the terminal |
| `logic-analyzer` | samples the buttons 1,800 times a second and prints the 16 samples around a press, bounces included |
| `tiny-synth` | LEDs follow the tune; a 1-bit sigma-delta output on a header pin for an amplified speaker |
| `async-fifo` | a writer on a clock seven times slower, a reader feeding the terminal, and an LED that latches on any wrong byte |
| `stepper` | two buttons, coils on the LEDs and on the header for a ULN2003 driver board |
| `packet-sniffer` | sends itself numbered frames; a button damages them |
| `riscv-cpu` | the CPU says hello and prints a table of squares it works out itself |
| `riscv-pipeline` | the same program on the pipelined CPU |
| `riscv-cache` | the CPU adds up a table along the rows and down the columns, and prints how many clocks each took |
| `riscv-soc` | the CPU looks for primes and prints them, while a timer interrupt counts half seconds on the LEDs |
| `riscv-c` | a compiled C program draws a Mandelbrot set in the terminal and counts rows on the LEDs |

`tests/capstones/boards.test.js` runs the first nine in the simulator (`board.test.js`, `pipeline.test.js`, `cache.test.js`, `soc.test.js` and `c.test.js` in `tests/riscv/` do the CPUs) and reads their serial output. `node scripts/build-capstone-boards.mjs` takes them through place and route to a bitstream for both boards (about four minutes for all; name one or two to be quicker). On 2026-12-22 all 18 builds of the first nine fitted and met timing, the largest being Life at 899 of 5,280 cells on the iCEBreaker and 1,101 of 8,640 on the Tang Nano 9K. The single-cycle CPU, added on 2026-12-23, is much bigger: 4,242 cells and 3,149. The pipelined one is 1,902 and 2,534, because its registers fit in block RAM on the iCEBreaker. With the cache it's 4,731 and 3,235. The chip with interrupts is 2,500 and 3,472. The full RV32I core with its C program is 2,308 and 3,485. All met timing, and the single-cycle iCEBreaker build takes several minutes by itself. **None of them has been run on a physical board yet.**

## Adding a capstone

1. Add it to `src/data/capstones.js`, and give it a place on [Your chip](your-chip.md): its slug in `TREE` in `src/lib/chip/plan.js`, then `npm run chip:gates`.
2. Write its stages in `src/content/capstones/<slug>/`.
3. Add a layout to `CapstoneMap.astro` (boxes per stage, wires in the direction data flows).
4. If none of the payoffs fit, add one under `src/scripts/payoffs/` and to `PAYOFFS` in `capstone-stage.js`.
5. Write a `board.v` and the `board` entry in `capstones.js`, and add a test to `tests/capstones/boards.test.js`.
6. Add the stages to `e2e/capstones.spec.js`.

Good next ones: an SPI flash reader.
