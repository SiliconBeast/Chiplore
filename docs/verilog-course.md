# The Verilog course

`/courses/verilog/` teaches the whole language, one unit at a time. Every example is a complete program with its own testbench, and it runs on the page.

| file | what it does |
|---|---|
| `src/content/lessons/verilog/` | the lessons |
| `src/data/verilog-labs.js` | the labs: code, task, hint, how a run is judged, a solution |
| `src/components/VerilogLab.astro` | the lab on the page. `src/scripts/vlab.js` runs it, `src/scripts/vlab-steps.js` draws the step-through |
| `src/components/explorables/VerilogFig.astro` | the small figures, one file each in `src/scripts/vfigs/` |
| `src/lib/vlog/` | the simulator |
| `scripts/vlog-gates.mjs` | counts the gates behind each operator with Yosys, for the figure in unit 2 |
| `scripts/vlog-icarus.mjs` | records what Icarus Verilog prints, for the tests |
| `tests/vlog/`, `e2e/verilog.spec.js` | the tests |

## The plan

Units 5 to 8 are on the course page as planned lessons. This is what each one has to cover. Clause numbers are IEEE 1800-2023's, which took over plain Verilog (IEEE 1364) in 2009.

1. **Your first modules** (written). Module, ports, testbench, `#`, `$display`, `$finish`. The four values, nets and variables, more than one driver (6). Literals (5.7). Vectors, part-selects, concatenation, replication (11.4.12, 11.5). Instances, named and positional ports, implicit nets, hierarchy (23).
2. **Expressions** (written). Every operator and what it builds (11.4). How the width of an answer is decided, with the lost carry (11.6). Signed numbers, `$signed`, `>>>`, and one unsigned operand spoiling the lot (11.8).
3. **Blocks that wait** (written). `always`, `@`, `wait`, sensitivity lists (9). `if`, `case`, `casez`, `casex`, latches (12). The event queue: active, inactive, nonblocking, monitor (4). Races between `=` and `<=` (10.4). `for`, `while`, `repeat`, `forever`.
4. **State and memory** (written). Registers with sync and async reset and enable. State machines in one, two and three blocks, and registered outputs. Memories, `$readmemh`, read-during-write.
5. **One design, many sizes.** `parameter`, `localparam`, `defparam`, `$clog2` (6.20). `generate` with `for`, `if`, `case` (27). Functions and tasks, `automatic`, side effects (13). `define`, `include`, `ifdef`, `timescale` (22).
6. **Testbenches in plain Verilog.** Clock, reset and driving away from the edge. Comparing with a model, counting errors, `!==`. `$fopen`, `$fscanf`, `$random` with a seed, `$dumpvars` (21). `fork`, `join`, named events, `disable`, `$monitor`, `$strobe`.
7. **Delays and what's underneath.** Inertial delay, rise and fall, delays inside an assignment (10.3). Gate primitives, strengths, tri-state (28). Switches (28.7) and user-defined primitives (29). `specify` and timing checks (30, 31).
8. **What becomes a chip.** The synthesizable subset. Where simulation and synthesis disagree: incomplete sensitivity lists, `x`, `full_case`, initial values. Lint. Older port styles, and what SystemVerilog changed.

## Adding a lab

Add an entry to `src/data/verilog-labs.js` (the top of the file lists the fields) and put `<VerilogLab lab="..." skill="..." />` in a lesson. Then:

1. Break something worth fixing. The starting code has to run, unless the lab is about an error (`broken: true`), and must not pass its own check.
2. Write `check` so that it judges what the circuit does and not how it's written. If a learner could pass by editing the test, use `again(module, top)`, which runs a hidden test on their code.
3. Say in every check sentence what was seen, in words that help. "Four edges should count to 4, and it holds 3."
4. Give a `solution` as a list of replacements.
5. Run `node scripts/vlog-icarus.mjs` with Icarus Verilog installed (`apt install iverilog`, `brew install icarus-verilog`). It records what Icarus prints for the start and the solution. `npm test` holds our simulator to that, without needing Icarus.

A lab that reads a file gets it from `run: { files: { 'heart.hex': '...' } }`. The page shows it under the editor, and hidden tests can read it too.

A lab runs once by itself when it comes near the screen, to fill in the waves. That isn't counted as an attempt. Pressing Run is, with `record(skill, { kind: 'lab', ok })`.

## The simulator

`src/lib/vlog/` is our own event-driven simulator for plain Verilog, in JavaScript, under the site's MIT licence. It's there because the course is about the parts of the language that synthesis throws away: delays, `x` and `z`, the order things happen in, strengths, `fork`, files. Yosys can't run those, and `src/sim/` runs what Yosys built. Icarus Verilog could, but it's GPL and a big download, so it stays on our own machines as the thing we compare with.

| file | job |
|---|---|
| `lex.js`, `parse.js` | text to syntax tree, with the preprocessor |
| `elab.js` | builds the design: parameters, `generate`, ports, gates, primitives |
| `compile.js` | turns expressions and statements into functions |
| `kernel.js` | time, the event queue, nets with several drivers and strengths |
| `system.js`, `text.js` | `$display` and friends, files, formats |
| `value.js` | four-valued arithmetic: two big integers, one bit of each per wire |
| `steps.js` | cuts a recorded run into the sentences of the step-through |
| `worker.js`, `client.js` | runs it off the page's thread, and stops it after 12 seconds |

```js
import { runVerilog } from './src/lib/vlog/index.js';
const r = runVerilog(code, { record: true });   // r.log, r.signals, r.story, r.error, r.warnings
```

The standard lets a simulator start the blocks of a design in any order, and run whatever is ready in any order. We use Icarus Verilog's order, so what a learner sees here is what they'll see at home. That order is odd: blocks waiting for the same signals are last in, first out, so three blocks on one clock run 3 2 1 at the first edge and 1 2 3 at the next. The races lesson shows it. A lesson must never teach that order as if the language promised it.

### How far it goes

We ran it on Icarus Verilog 12's own test suite, which isn't in this repo because it's GPL. Of the 1,760 plain Verilog programs in it, 1,614 print exactly what Icarus prints. What's missing or different:

- `specify` blocks are read, but path delays and `$sdf_annotate` do nothing. This has to be done before unit 7.
- `$countdrivers`, the `$q_` queue tasks, `$fread`, and the `%u` and `%z` formats.
- SystemVerilog. A few words of it work, `src/lib/sv/` is the place for the rest.
- Some corners where Icarus has its own way: `x ? z : z` is `z` there and `x` in the standard, and `$urandom_range` gives a different sequence.
- With no `timescale`, a unit is 1 ns here. In Icarus it's 1 s. That changes nothing except what `%t` and the waves call it.
