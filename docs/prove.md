# Prove it: formal verification in the browser

`/prove/` does three things a test can't do:

- **Prove it.** Write what must always be true. The answer is "always true, on every clock of every run", or the shortest run that breaks it, as waves.
- **Same or different.** Give it two circuits with the same ports. Either they agree on every input forever, or you see the inputs where they don't.
- **See the state machine.** The machine in your code, drawn, with a warning for a state nothing leads to and one with no way out. You can walk it with switches.

There are ten problems, a free bench for your own code (`/prove/bench/`, with `#prove`, `#match` and `#fsm`), and six lessons in unit 8 of the verification course.

## Files

| path | what |
|---|---|
| `src/lib/formal/netlist.js` | Verilog plus rules to one netlist, with the rules taken out and listed |
| `src/lib/formal/prove.js` | asks Yosys' SAT solver, one question at a time |
| `src/lib/formal/replay.js` | runs the solver's answer through our own simulator |
| `src/lib/formal/explore.js` | walks through every state of a small design: the map, and the tests' second opinion |
| `src/lib/formal/map.js`, `explore.worker.js` | the same, off the main thread |
| `src/lib/formal/equiv.js` | puts two designs side by side, with one rule per output |
| `src/lib/formal/fsm.js` | reads the state machine out of a design |
| `src/lib/formal/sby.js` | the same proof as a file for SymbiYosys |
| `src/lib/formal/check.js` | one press of the button, and the judge for each kind of problem |
| `src/lib/formal/figure.js` | the same engine at build time, for lesson figures |
| `src/lib/formal/ui/` | the map and the machine drawing |
| `src/components/prove/` | `ProveBench` (bench), `StateMap` and `Machine` (lesson figures) |
| `src/scripts/prove-bench.js`, `src/styles/prove.css` | the bench's script and looks |
| `src/content/proofs/<slug>.md` | one problem |
| `src/data/prove-examples.js`, `prove-lessons.js` | starting points of the bench, designs in the lessons |

## How a proof goes

1. The rules are pasted in just before the module's `endmodule`, so they see every signal inside it. Line numbers of both files survive.
2. Yosys turns each rule into a `$check` cell. `lower()` replaces those with plain cells that look at the values just before the clock edge, so one step of the solver is one clock.
3. `sat -tempinduct` proves by induction. The start: no run of `k` clocks from the real beginning breaks a rule. The step: `k` good clocks in a row, from any state, are followed by another good one. SymbiYosys' `prove` mode does the same.
4. Asserts go in together, since one can help another. One that breaks or gets stuck drops out and the rest are asked again.
5. A counterexample is replayed in our own simulator, and the waves show that replay. If the solver were wrong, you'd see a run where nothing breaks.

| verdict | means |
|---|---|
| `proved` | true on every clock of every run. With `idle`, the `if` around it is never true, so it says nothing |
| `broken` | there's a run that breaks it. No shorter one exists |
| `open` | true for the first 20 clocks, not proven after. The run starts in a state the design may never be in |
| `reached` | a cover that can happen, with the shortest way there |
| `never` | a cover that is proven impossible |

### The first clock is a flip-flop, and it has to be

Yosys' induction only looks at runs that never visit a state twice. That's fine as long as everything that matters is part of the state. `$initstate` isn't. With it, a run that comes back to whatever the registers woke up with gets skipped, and a false rule comes out as proven: `n != 7` on a 3-bit counter, for one. So `toJSON()` writes "this is the first clock" as a flip-flop that starts at 1. Don't change it back. "A run may come back to the state the design woke up in" in `tests/formal/engine.test.js` guards it.

## What it can't do

- One clock, one edge, no latches. Memories have to be small enough to become registers.
- `assert`, `assume` and `cover` in the short form, with `$past`, `$rose`, `$fell` and `$stable`. Open-source Yosys has no `assert property`, `|->` or `##1`; `dialect()` in `check.js` says so in words.
- 20 seconds, then it stops and says to make the registers narrower.
- The map draws up to 14 bits of state (`MOST`). The proof goes further than the map.
- State machines: registers of up to 6 bits, 64 states.

Rules nearly always start with `initial assume (rst);` and check under `if (!rst)`, because before the first reset a register can hold anything.

## Adding a problem

One file in `src/content/proofs/`. The schema, with a note on each field, is in `src/content.config.ts`.

| `kind` | given | the learner writes | solved when |
|---|---|---|---|
| `reach` | design | rules | the solver's run ends with `goal.signal` high, and nothing in `goal.never` happened on the way |
| `fix` | rules | design | every assert is proven, every cover reached |
| `rules` | design | rules | proven on the design, with no assume added, and each of `bugs` breaks one |
| `help` | design with a claim | rules | the claim is proven, and so is everything added |
| `match` | `left.v` | `right.v` | every output is the same, with at most `maxGates` gates if set |
| `fsm` | nothing | design | all `states` can be reached and left, and the `arrows` are there |

Then:

1. `node --test tests/formal/problems.test.js` checks that the starter compiles and isn't solved, and that your solution passes in under 8 seconds.
2. `npm run chip:gates` gives it a size on [Your chip](your-chip.md).
3. If it belongs to a lesson, add it to unit 8 in `src/data/courses.js`.

Write `skills` as `["Properties"]`, with the quotes: `tests/courses.test.js` reads it.

Hints, debrief and solution stay out of the search index ([search.md](search.md)). They are in the page source for anyone who looks.

## Lesson figures

```mdx
<StateMap title="…" design={L.dial} rules={L.dialRules} show="broken" />
<Machine title="…" design={L.gate} />
<ProveBench lesson code={L.dial} code2={L.dialRules} />
```

The first two are worked out while the site is built, so they need no download. Designs live in `src/data/prove-lessons.js`. The text quotes numbers from them (18 clocks, 160 of 1,024 states): change a design and `tests/formal/engine.test.js` tells you which ones moved.

## Checked against

- **The explorer**, which shares no code with the solver. On random state machines and on every problem small enough, both give the same verdict and the same shortest run.
- **SymbiYosys** with z3, by hand on 2026-12-27, on the exported counter example: same verdicts, same clock.
