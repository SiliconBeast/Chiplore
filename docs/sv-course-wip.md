# SystemVerilog course: work in progress (paused 2026-12-12)

Where this branch stands, so the work can pick up cleanly.

## Done
- `src/lib/sv/`: Chiplore's teaching SystemVerilog simulator (MIT).
  - `lex.js`, `parse.js`: parser for the subset (classes, constraints, covergroups, SVA, interfaces, fork/join, mailboxes).
  - `sim.js`: scheduler (active / NBA / design-output publish, preponed sampling for SVA and clocked covergroups), classes with virtual dispatch, mailboxes, events, `$display` formatting, friendly runtime errors (null handle, hang, X).
  - `solve.js`: randomize() solver (exact uniform enumeration for small spaces, dist, solve-before, soft, randc, conflict explanation).
  - `sva.js`: property engine (##, ##[m:n], [*], [->], [=], and/or/intersect/throughout, |-> |=>, disable iff, $rose/$fell/$stable/$past).
  - `cover.js`: coverpoints, bins (auto, arrays, default, ignore, illegal, transitions), crosses with binsof.
  - `designs.js`: FIFO, FIFO with overwrite bug, valid/ready producer (good and timeout bug), arbiter. Models plus their SV source.
- `src/data/sv-labs.js`: four labs with starters and solutions (packet constraints, FIFO coverage, handshake assertion, FIFO scoreboard UVM-lite).
- Checked by hand: all starters and solutions run; catch-goal labs are quiet on the good design and fail on the bad one.
- Verilator 5.055 WASM (`verilator-wasm` 1.1.1, npm) lints the whole UVM-lite testbench in ~140 ms. Needs a `/dev/null` entry in `files`.

## Next
1. fifo-coverage lab: the 50/50 starter already hits 100%. Swap: starter `push dist {1 := 1, 0 := 3}` (78-94%), solution 1:1 (100% on seeds 1-8).
2. Worker (`src/lib/sv/worker.js`): Verilator lint, then runSV; copy verilator.wasm in `scripts/copy-engines.mjs` to `public/engines/verilator/` with licence files.
3. Components: `SvLab.astro`, explorables `ConstraintSpace` (solve-before 1/17 vs 1/2 demo) and `SvaTimeline`, UVM-lite flow replay from mailbox events.
4. Lessons for verification units 4-7, wire into `src/data/courses.js`.
5. Unit tests in `tests/sv/` (semantics, model vs Yosys equivalence, Verilator lint of every lab), Playwright spec, `docs/sv-subset.md`.
6. PR.
