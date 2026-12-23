# SystemVerilog lessons: components and how to add a lab

Verification units 4 to 7. What runs underneath is described in `docs/sv-subset.md`.

| unit | lesson | interactive parts |
|---|---|---|
| 4 SystemVerilog | Constrained random, gently (`constrained-random`) | `<ConstraintSpace />`, `<SvLab lab="packet-constraints" />` |
| 5 Coverage | Knowing when you're done (`knowing-when-youre-done`) | `<SvLab lab="fifo-coverage" />` |
| 6 Assertions | Properties that watch every cycle (`properties-that-watch-every-cycle`) | `<SvaTimeline />`, `<SvLab lab="handshake-assert" />` |
| 7 UVM | Scoreboard a FIFO (`scoreboard-a-fifo`) | `<SvLab lab="fifo-scoreboard" />` with the mailbox replay |

## How a run works

`SvLab.astro` → `src/lib/sv/client.js` → Web Worker `src/lib/sv/worker.js`:

1. The worker loads Verilator (`public/engines/verilator/index.mjs` and `verilator.wasm`, copied from `node_modules/verilator-wasm` by `scripts/copy-engines.mjs`) and lints the testbench plus the design's SV source. Errors stop the run and are shown as "Verilator says", pinned to the line.
2. If Verilator passes, `runSV()` (`src/lib/sv/sim.js`) runs the testbench against each design the goal names. A `catch` goal runs it twice: on the correct design and on the broken one.
3. The worker posts back `{ check, runs }`. The client stops a run after 15 s and terminates the worker.

Instead of `designs` (names of JS models), a run can pass `duts`: designs Yosys has already built, as `[{ id, top, clock, netlist }]`, plus their Verilog in `verilog` for the lint. The debugging gym runs a testbench against its broken copies this way ([debugging-gym.md](debugging-gym.md)).

If Verilator can't load (for example an old browser without enough memory), the lab still runs and says the code wasn't checked first.

## `<SvLab lab="..." skill="..." />`

File tabs (testbench, read-only design), editor with SV highlighting, task and hint, then after Run: the verdict rows, any problem box, and result tabs:

- **Log**: `$display` and errors, each with its time.
- **Values** (`plot` labs): a scatter of every randomized object, red where the spec check failed.
- **Coverage**: one row per coverpoint, a grid per two-way cross, and the closure curve. Bins fill in the order they were first hit each time the tab opens.
- **Assertions**: one row per assertion; each attempt is a line from the tick it started to the tick it was decided (green pass, red fail, amber unfinished, grey dot vacuous).
- **Waves**: the design's ports, up to 1600 ns.
- **Replay** (`flow` labs): the UVM-lite diagram; the first eight transactions travel through the real mailbox events of the run, with a sentence per step, and scoreboard errors turn the scoreboard red.

Passing records mastery for `skill` (`record(skill, { kind: 'lab', ok })`).

## `<ConstraintSpace />`

A 16 × 16 grid of `(addr, len)` pairs. Three constraints toggle on and off; legal squares are outlined in green. **randomize() once / 200 times** call the real `solve()` from `src/lib/sv/solve.js` and drop gold dots, while the histogram shows that low addresses come up more often (uniform over pairs, not per variable). The second part draws `zero -> len == 0` 1000 times with and without `solve zero before len` (about 1 in 17 against about half).

## `<SvaTimeline />`

An editable property over a hand-drawn `req`/`gnt` waveform (16 ticks). Click a cell to flip it. Each tick starts an attempt; attempts are drawn as threads with pass, fail, vacuous and unfinished marks, and **Play tick by tick** shows them start and resolve. Uses `parsePropertySpec`, the same `Checker` as the labs, and the small evaluator in `src/lib/sv/expr.js`.

## Adding a lab

1. If it needs a new design, add it to `src/lib/sv/designs.js`: `verilog` (what learners read, synthesizable SV) and `make()` (a JS model built with `model()` from `src/lib/coco/models.js`). `tests/sv/designs.test.js` checks the model against the Verilog with Yosys automatically.
2. Add an entry to `src/data/sv-labs.js`: `file`, `design`, `goal` (`{kind:'clean'}`, `{kind:'coverage', min}` or `{kind:'catch', good, bad}`), `show` (result tabs), `task`, `hint`, `code` (starter) and `solution`.
3. Put `<SvLab lab="your-id" skill="..." />` in a lesson. The skill must be one of the unit's skills in `src/data/courses.js`.
4. `npm test` checks that the starter misses the goal, the solution meets it on several seeds, and Verilator accepts both. `e2e/sv.spec.js` runs each lab in a real browser.

Write the starter so its failure teaches something: the coverage starter pushes too rarely to fill the FIFO, the scoreboard starter only prints, the handshake starter has a TODO where the key property goes.
