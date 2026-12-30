# Problem bank and judge

Graded Verilog problems at `/practice/`. A learner writes a module, presses **Run checks**, and the judge runs their design and a hidden reference side by side, in the browser, with the same stimulus. Every output is compared cycle by cycle. No server, no account.

```
learner's code ─┐                                   ┌─ checks: pass / fail per phase
                ├─ lint ─ Yosys (src/sim) ─ ports ─ simulate ─ compare ─┤  first failing cycle, inputs, values
reference ──────┘                                   └─ mistake pattern: "one clock late", "inverted", ...
```

## Files

| path | what |
|---|---|
| `src/content/problems/<track>/<slug>.md` | one problem: frontmatter + statement |
| `src/content.config.ts` | the `problems` schema (the build fails on a bad problem) |
| `src/data/tracks.js` | track titles, blurbs, topic filters |
| `src/lib/judge/index.js` | `judge(problem, code, sim)`: the whole pipeline |
| `src/lib/judge/stimulus.js` | phases to input vectors, seeded |
| `src/lib/judge/compare.js` | cycle compare, don't-cares, mistake patterns |
| `src/lib/judge/explain.js` | friendly rewrites of Yosys messages, plus our own lint |
| `src/lib/judge/waves.js` | the "yours vs expected" wave rows |
| `src/pages/practice/` | the bank and the problem page |
| `src/scripts/practice-store.js` | solved problems and code drafts, in localStorage |
| `tests/judge/` | every problem's reference and starter, common mistakes, unit tests |

The judge doesn't own a simulator. It calls the shared runtime in `src/sim/` (see [sim-runtime.md](sim-runtime.md)), which is passed in, so the page can load Yosys lazily and tests can run it in Node.

## How grading works

1. **Lint** the source with a few regex checks. A wrong module name stops here, everything else is a nudge (blocking `=` in a clocked block, `<=` in a combinational one, `initial`, `#delays`).
2. **Elaborate** with Yosys. Errors and warnings are rewritten into plain language (`explain.js`); the raw Yosys text stays one click away.
3. **Check ports** against the problem's table: missing, extra, wrong direction, wrong width, each with the fix spelled out.
4. **Simulate** both designs with identical inputs. Grading uses `trace.cycles` (one sample per cycle, just before the clock edge, HDLBits convention).
5. **Compare** each checked phase. An `x` in the reference is a don't-care. The first mismatch is reported with its cycle, time, expected and actual value, and the inputs at that moment.
6. **Diagnose** the failing output over the whole phase: all-`x`, one or two cycles late, one cycle early, inverted, bit-reversed, stuck, off by one, matching a different output (swapped), or, with no clock, two inputs the wrong way round (crossed). Each has a default sentence; a problem can override it with its own (`mistakes:`).

The reference runs in the learner's browser, so a determined person can read it. That's fine for an open-source site; the debrief shows it anyway once you've solved the problem.

## Writing a problem

Copy an existing file in the same track. Everything except the statement lives in frontmatter:

```yaml
---
title: Decade counter              # what the learner sees
topic: a mod-10 counter in Verilog # optional: what people search for, if the title doesn't say it (docs/findability.md)
track: sequential                  # combinational | sequential | fsm | arbiters | memory | cdc
order: 2                           # position in the track. 2.5 fits between 2 and 3
difficulty: easy                   # warmup | easy | medium | hard
tags: [interview, counter]         # 'interview' puts it in the interview filter
top: dec_count                     # module name the learner must keep
clock: clk                         # omit for combinational problems
oneClock: true                     # optional: refuse a design with a flip-flop on any other clock
summary: One line for the list.
ports:                             # the table on the page, and what the judge checks
  - { name: clk, dir: in, about: "Clock" }
  - { name: q, dir: out, width: 4, about: "Current digit, 0 to 9" }
starter: |                         # what the editor opens with; must build and must fail
  module dec_count (...);
  endmodule
solution: |                        # the reference; must pass its own checks
  ...
hints: ["...", "..."]              # revealed one at a time
phases:                            # run in order, one simulation; each is a named check
  - { name: "Reset", cycles: 2, set: { rst: 1, en: 0 } }
  - { name: "Counts 0 to 9 and wraps", cycles: 25, set: { rst: 0, en: 1 } }
  - { name: "Random soak", cycles: 150, set: { rst: { p: 0.03 }, en: { p: 0.7 } } }
compare: [q, carry]                # optional: only these outputs are graded
dontcare: { dout: { when: empty, is: 1 } }   # optional: ignore an output while another has a value
mistakes:                          # optional: replace a pattern's default sentence
  late: "carry comes a cycle late. Make it plain logic on q and en."
why: "Why interviewers ask it."
debrief: |                         # shown after solving, with the reference
  What the solution teaches, in a paragraph or two.
learn: { title: "The D flip-flop", href: "/learn/digital-logic/d-flip-flop/" }
skills: ["Counters"]                # signal-lock skills a solve counts towards (default: the track's)
boardClock: hz10                   # optional: the clock "Run it on a real board" starts with, from clockModes() in src/fpga/boards.js
---

The statement, in Markdown. Say exactly what happens on reset, when outputs are checked, and what is not checked.
```

Input values in `set`:

| value | meaning |
|---|---|
| `0`, `5`, `0xA5`, `"8'hff"` | constant |
| `random` | uniform over the input's width, seeded |
| `{ p: 0.3 }` | 1-bit: 1 with probability 0.3 |
| `{ seq: [1, 0, 0] }` | repeat this sequence, restarting each phase |
| `{ pick: [3, 5, 9] }` | random choice from the list |
| `count` | previous value + 1 |
| `all` | every combination of all `all` inputs together (a truth table; at most 16 bits) |
| not set | keep the previous phase's value (0 at the start) |

Streams for data-carrying inputs (`uart`, `text`, `tone`, `strobe`), pulses on named cycles (`at`), a second clock (`clock`) and transaction checks (`observe:` events, serial bytes, final values) were added for the capstones and work in problems too. See [capstones.md](capstones.md).

`seed:` at the top level changes the random stream. `check: false` on a phase runs it without grading it (for warm-up stimulus).

Then run:

```
npm run chip:gates                        # gives a new problem its size on Your chip
npm test                                  # all of tests/
PROBLEM=decade-counter node --test tests/judge/problems.test.js
```

`problems.test.js` fails if the reference doesn't build, doesn't pass, if a phase never sees a known output value, or if the starter already passes. Add the classic wrong answers to the `WRONG` table in `mistakes.test.js`, each with the check that has to catch it. A reference always agrees with itself, so also add a model to `truth.test.js`: a few lines of JavaScript that work out the right answer from the inputs alone. Do both: the first draft of the divider problem warned about an overflow that can't happen at that width, and only planting the bug showed it.

### Two clocks, or both edges

The judge drives one clock (`clock:`, 10 ns) and compares outputs once per cycle of it. There are three ways to change that.

**A second clock.** Give the other clock input `{ clock: 14 }` in **every** phase. It runs on its own time, and an edge that would land on a judged-clock edge moves half a nanosecond later, so results never depend on which came first. Judge on the clock that the inputs belong to, use a slower, a faster and a nearly equal ratio, and spell out every register in the statement, because the compare is exact. `cdc/async-fifo.md` is the one to copy.

**One clock and no other.** `oneClock: true` looks at the flip-flops in the learner's netlist before anything runs. If one is clocked by anything but the clock port, the result is `clock-error` and the message names the signal and the line. Say so in the statement. See `sequential/kitchen-timer.md`.

**No judged clock.** Leave `clock:` out and drive the clock as an ordinary input: `clk: { seq: [0, 1] }`. Each "cycle" is then one step, and outputs are compared on every step, so half periods and glitches show. Make each phase a whole number of clock periods (every `seq` restarts per phase), and never change another input on the step where an edge that samples it happens. See `sequential/divide-by-three.md` and `cdc/clock-switch.md`.

Name clock inputs with `clk` in them. The problem page uses that for its "clocked" and "two clocks" labels, and leaves out "Run it on a real board" when there are two.

What a simulator can't show: metastability, and a multi-bit bus sampled halfway through a change. A design that sends binary pointers across clocks passes a data-only check. If the lesson is about that, make the crossing signal an output and check it, as the async FIFO does with `wgray`.

### Good test phases

- Start with reset, then the plain happy path, then each rule from the statement as its own phase with a name that says the rule ("Writes are ignored while full"). The phase name is what a learner reads when they fail it.
- End with a long random soak. It finds the bugs nobody thought of.
- Directed sequences (`seq`) for edge cases: overlapping patterns, back-to-back requests, both inputs at once.
- If an output is meaningless in some state (FIFO `dout` while empty), say so in the statement and add a `dontcare`.

### Voice

Write like a senior engineer explaining it at a whiteboard, not like a textbook or a chatbot.

- Short sentences. Concrete numbers. `req = 8'b0010_0110` gives `idx = 5`.
- Say what goes wrong in real hardware, and why someone would care. One real-world sentence per debrief beats three generic ones.
- No "Let's dive in", "In this problem we will", "It's important to note", "robust", "leverage". No em-dashes. No exclamation marks.
- Hints go from a nudge to nearly the answer. The last hint should still leave one step for the learner.
- Don't claim "asked at Company X" unless you have a public source.

Problems where the learner fixes a broken design, or writes the testbench, live in the debugging gym: see [debugging-gym.md](debugging-gym.md).

## Where new problems can come from

Write originals. These are good places to find *ideas* and check behaviour, not text to copy:

- **Classic interview topics**: arbiters, FIFOs (sync and async), CDC, FSMs, clock dividers, LFSR/CRC, Gray code, valid/ready, skid buffers, debouncers, UART/SPI/I2C, memories, pipelines with hazards.
- **Clifford Cummings' SNUG papers** (sunburst-design.com): async FIFO, CDC, resets, nonblocking assignments. The standard references for the "why" in debriefs.
- **ZipCPU blog** (zipcpu.com): skid buffers, formal verification, AXI handshakes, written for people learning.
- **HDLBits** (hdlbits.01xz.net): the format we're modelled on. Use it to see which concepts beginners stumble on; don't copy its problems.
- **Chipdev.io** and **Verilog interview question lists**: to see which designs show up in interviews.
- **Open cores** (OpenCores, the PULP platform, Alex Forencich's verilog-axis): real implementations of FIFOs, arbiters and stream blocks to compare a reference against.

## Next

- Swap `waves.js` for the shared `WaveView` (src/sim/ui) with marks on failing cycles.
- More problems per skill, so every Registers, FSM and CDC skill has graded practice.
