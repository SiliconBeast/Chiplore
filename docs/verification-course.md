# Verification course: components and how to extend them

The course follows the outline in `docs/curriculum.md` (section 4). Live lessons so far:

| unit | lesson | interactive part |
|---|---|---|
| 1 Why verification | What a testbench does | `<TestbenchFlow />` |
| 3 cocotb | Your first cocotb test | `<CocoLab lab="dff-first" />`, `<CocoLab lab="counter-reset" />` |
| 3 cocotb | A passing test isn't proof | `<CocoLab lab="decade-bug" />`, `<CocoLab lab="adder-random" />` |
| 4 SystemVerilog | Constrained random, gently | `<ConstraintSpace />`, `<SvLab lab="packet-constraints" />` |
| 5 Coverage | Knowing when you're done | `<SvLab lab="fifo-coverage" />` |
| 6 Assertions | Properties that watch every cycle | `<SvaTimeline />`, `<SvLab lab="handshake-assert" />` |
| 7 UVM | UVM, drawn out | `<UvmMap />` |
| 7 UVM | Scoreboard a FIFO (lab) | `<SvLab lab="fifo-scoreboard" />` |
| 8 Formal verification | Proving instead of testing | `<StateMap />`, `<ProveBench />` |
| 8 Formal verification | What you may assume | `<ProveBench />` |
| 8 Formal verification | The proof that gets stuck | `<ProveBench />`, `<StateMap />` |
| 8 Formal verification | Are these two the same? | `<ProveBench mode="match" />`, `<StateMap />` |
| 8 Formal verification | The state machine in your code | `<Machine />`, `<ProveBench mode="fsm" />` |
| 8 Formal verification | The same proof on your own machine | none, it's about SymbiYosys |
| 9 Debugging | From red test to root cause | `<TraceBack />`, then the [debugging gym](debugging-gym.md) |

Unit 8 and its ten problems are documented in [prove.md](prove.md). The SystemVerilog parts (units 4 to 7) are documented in `docs/sv-course.md`, and what the in-browser SystemVerilog runs is in `docs/sv-subset.md`.

## `<TestbenchFlow />`

Stimulus, driver, design, monitor, reference model and scoreboard, wired left to right. Values travel along the wires as small packets (`src/scripts/wires.js`). Three controls:

- **Step through**: one value, one box at a time, with a sentence per step.
- **Run it**: random pairs stream through and a tally counts checks and mismatches.
- **Plant a bug**: the adder drops a carry for some inputs only, so stepping with 3 + 4 passes and random finds it. That contrast is the lesson.

## `<UvmMap />`

uvm_test, env and agent as nested frames; sequencer, driver, monitor, scoreboard and a 16-bin covergroup inside. The **UVM / cocotb** toggle relabels every part (pixel-decode transition) because the architecture is identical. **Run** streams random items until all 16 bins are gold, then reports how many items it took: a live demonstration of why coverage closure slows down at the end.

## `<TraceBack />`

One failing test on `packet_sum`, walked back from the wrong `total` to the bug. At each stop the learner answers "when did this turn wrong?" (registers only) or "which input was wrong already?". The design, the bug, the stimulus and which signals feed which are in `src/lib/explorables/traceback.js`. Which values are wrong is never typed in: both versions run at build time and get compared, and `trail()` finds the path. If you change the design, the packets or the bug, reread the sentences in `TraceBack.astro` and the lesson, because those do quote numbers. `tests/explorables/traceback.test.js` checks the path, that every stop has exactly one wrong input, and that the lesson's assertion catches the bug.

## `<CocoLab lab="..." />`

An editable cocotb test, the design's Verilog in a second tab, a task, an optional hint, and after Run: pass/fail rows, failure explanation pinned to the line, waveforms with a hover cursor, and the log. See `docs/cocotb-in-the-browser.md` for how it runs.

### Adding a lab

1. If the design is new, add it to `designs` in `src/lib/coco/models.js`: the Verilog the learner reads, plus a `model({ signals, clock, seq, comb })` that behaves the same. Keep X behaviour honest: any unknown input makes the result X.
2. Add the starter to `src/data/coco-labs.js`: `design`, `file`, `task` (HTML allowed), optional `hint`, and `code`.
3. Run `npm run test:coco`. Every starter must run cleanly (pass, unless the point of the lab is a failure you then fix).
4. Once the real Verilog engine (PR #4) is merged, `prototypes/real-cocotb/run-verilog.mjs` checks the model against the Verilog. Results should match.

### Writing the task line

One instruction, something the learner changes and then runs. Make them break things on purpose early: reading a failure before you need to is the skill.
