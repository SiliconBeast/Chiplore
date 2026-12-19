# Capstones

Bigger builds at `/capstones/`. Each capstone is one real design split into stages. Every stage is graded by the judge in the browser, and the code a learner passes becomes a part of the next stage: stage 4 of the video card instantiates the learner's own `video_timing`, `pattern_gen` and `sprite`. At the end there is something to use: a monitor to watch, a terminal to type into, a filter to listen to.

| capstone | stages | ends with |
|---|---|---|
| **Pixels on a screen** (`video`) | sync timing, colour bars, sprite, the whole card | a monitor that locks onto the learner's syncs and plays the bouncing sprite live |
| **A console over serial** (`serial-console`) | UART transmitter, receiver, command parser, console | a terminal wired to the learner's chip, with its eight LEDs |
| **Quiet the hiss** (`audio-filter`) | round and saturate, moving average, 8-tap FIR, one-multiplier FIR | a scope and speaker, then Yosys counting the gates in both filters |

Why not a RISC-V CPU: every other course builds one. These three each end in something you can see, hear or talk to, and they cover what a CPU doesn't (sync timing, clock-tolerant serial, fixed point, area against time). A CPU capstone can still be added; see the last section.

## Files

| path | what |
|---|---|
| `src/data/capstones.js` | the capstones: title, blurb, what it builds, payoff line, skills, art; `refLibrary()`, `stageSlug()` |
| `src/content/capstones/<capstone>/<NN>-<stage>.md` | one stage: the problem format plus `capstone`, `stage`, `payoff` |
| `src/content.config.ts` | the `capstones` schema (shares the graded fields with `problems`) |
| `src/pages/capstones/` | the list, each capstone's page (block diagram, stages) and the stage workbench |
| `src/components/CapstoneMap.astro` | the block diagram: one box per stage, dots moving along the wires; layouts per capstone |
| `src/scripts/capstone-stage.js` | the workbench: editor, checks, waves, messages, payoff tab |
| `src/scripts/capstone-store.js` | passed code per stage, and the "mine or ours" parts choice, in localStorage |
| `src/scripts/payoffs/{raster,serial,scope}.js` | the payoff views |
| `src/lib/capstone/` | pure helpers: the monitor model (`raster.js`), live stepping and UART encode/decode (`live.js`), scope drawing and audio (`scope.js`), comparison designs (`designs.js`) |
| `tests/capstones/` | every stage's reference and starter, the classic mistakes, and checks that the references do what the statements say |
| `e2e/capstones.spec.js` | every stage in the browser, plus the benches (monitor, sprite, receiver slider, terminal, synthesis) |

## How a stage is graded

The same judge as the problem bank (`docs/problem-bank.md`), with two additions:

1. **Library files.** `judge(problem, code, sim, { library })` compiles extra files next to the learner's. The page passes the learner's own passing code for every earlier stage, or our reference for stages they haven't passed (or for all of them, if they pick "Use ours"). The reference side always uses `problem.refLibrary`, the earlier references. A module the learner defines again in their own file wins over the library copy.
2. **Transaction checks** (`observe:`), for designs where what comes out matters more than the exact cycle. See below.

Passing a stage stores the code (`chiplore:capstones:v1`), records a `practice` for the stage's skills, and a `lab` on the last stage.

## Writing a stage

Copy a stage from the same capstone. The frontmatter is the problem format (title, top, clock, summary, ports, starter, solution, hints, phases, mistakes, debrief, skills) plus:

```yaml
capstone: serial-console     # slug in src/data/capstones.js
stage: 3                     # 1, 2, 3 ... in order; the file name's NN- matches
payoff: { kind: serial, show: commands }
observe:                     # optional
  events:
    - { on: wr_en, fields: [wr_addr, wr_data] }
```

The starter has to build against the earlier references and fail. Starters for later stages usually instantiate one earlier part, to show how.

### Stream stimulus

Three generators for inputs that carry data, all seeded and all in `src/lib/judge/stimulus.js`. A phase without `cycles` lasts as long as its stream; a phase shorter than its stream is an error.

| value | gives |
|---|---|
| `{ uart: "Hi", baud: 8, gap: 2, lead: 16, stop: 1 }` | a UART line: idle 1, start bit, 8 data bits LSB first, stop bit. `baud` (clocks per bit) may be fractional, to model a sender whose clock is off. `uart: { random: 12 }` sends random bytes |
| `{ text: "W2A5", every: 3 }` | one byte every 3 cycles, held in between |
| `{ tone: [[70, 48], [30, 4]], noise: 12, every: 4, samples: 120 }` | signed samples: sines of the given amplitude and period (in samples), plus noise |
| `{ strobe: in_byte }` | 1 on the cycles where the named stream input gets a new value: the valid that goes with `text` or `tone` |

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

All of them run the learner's design with the Simulator the judge already built (`trace.sim`), through `Live` in `src/lib/capstone/live.js`. Nothing leaves the browser; audio is Web Audio from a generated buffer.

### Voice

The problem bank's voice rules apply. A stage statement says exactly what is checked and when. The debrief says one true thing about real hardware. Check claims: the FIR debrief's cost story is pinned by a test (`tests/capstones/truth.test.js`), because the obvious version of it ("one multiplier is a fraction of the hardware") turned out false for fixed weights.

### Tests

```
npm test                                         # includes tests/capstones/
STAGE=video/03-sprite node --test tests/capstones/stages.test.js
npx playwright test e2e/capstones.spec.js        # after npm run build
```

`stages.test.js` builds every reference against the earlier references and fails the starter. `mistakes.test.js` holds one wrong answer per lesson a stage teaches (active-high sync, sprite wrap-around, sampling at the bit edge, no reply queue, truncating instead of rounding...) and the check that must catch it. `truth.test.js` checks the references from outside: decoded bytes, the FIR impulse response, monitor lock, the cost story.

## Adding a capstone

1. Add it to `src/data/capstones.js`.
2. Write its stages in `src/content/capstones/<slug>/`.
3. Add a layout to `CapstoneMap.astro` (boxes per stage, wires in the direction data flows).
4. If none of the payoffs fit, add one under `src/scripts/payoffs/` and to `PAYOFFS` in `capstone-stage.js`.
5. Add the stages to `e2e/capstones.spec.js`.

Good next ones: a direct-mapped cache in front of a slow memory (hit/miss, refill FSM, hit counter), an SPI flash reader, and yes, a small RISC-V core for people who want it.

## Early capstones (two stages, more to come)

Six capstones were added with their first two stages: logic analyzer, tiny synth, async FIFO, stepper, packet sniffer and Game of Life. They follow the same format with two differences:

- `payoff:` is left out of their stage files. The stage page then has no payoff tab, and passing opens the wave tab instead.
- Their entry in `src/data/capstones.js` has a `more:` line saying what's still to come. The overview page shows it under "Still to come", and `tests/capstones/stages.test.js` accepts two stages for a capstone that has it (three otherwise).

When a capstone gets its payoff view and its remaining stages, add `payoff:` to the stages, drop `more:`, move its e2e entry from `EARLY` to `STAGES` in `e2e/capstones.spec.js`, and add a diagram for it in `src/components/CapstoneMap.astro` (capstones with no diagram simply don't draw one).
