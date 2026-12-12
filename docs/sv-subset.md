# SystemVerilog in the browser: what runs and why

The SystemVerilog lessons (verification units 4 to 7) let you edit and run real testbench code with classes, `randomize()`, covergroups, assertions and mailboxes, all inside the page. Nothing is sent to a server and nothing is fetched from a CDN.

## Why there's no full SystemVerilog simulator here

We looked for an open simulator that could run class-based SystemVerilog in WebAssembly (December 2026):

| tool | in the browser? | runs classes / randomize / covergroups / SVA? |
|---|---|---|
| **Verilator** 5.x (`verilator-wasm` on npm) | Yes, the front end and linter. It produces C++, which would then need a C++ compiler in the page. | Classes, yes. `randomize()` with constraints only partly. Covergroups and most of SVA's sequence language aren't supported. |
| **Icarus Verilog** | Has WASM builds | Very little of the verification subset (no constraints, no covergroups, no SVA). |
| **Yosys** (already used by Chiplore) | Yes (YoWASP) | Synthesis only: no testbench constructs. |
| **Slang** | Could be built to WASM | A complete parser and type checker, not a simulator. |
| Commercial simulators | No | Yes, all of it. |

So a faithful, complete SystemVerilog simulator in the browser doesn't exist yet. Instead, Chiplore uses two pieces together:

1. **Verilator 5.055 (WASM) checks every run first**, in lint mode (`--lint-only --timing`). If your code has a syntax or type error, the message you see comes from a real industry-used tool, and it's the same message you'd get on your own machine. It's self-hosted from `public/engines/verilator/` (about 7 MB).
2. **Chiplore's teaching simulator** (`src/lib/sv/`, MIT) then runs the testbench. It implements the subset below, carefully, and refuses anything else with a plain "not supported here yet" instead of guessing.

This is a teaching subset. It's built to give the same answers as a commercial simulator for everything it accepts, and the tests in `tests/sv/` hold it to that.

## What the teaching simulator runs

**Modules and designs.** One testbench module (`tb`) with `logic`/`bit`/`int`/`byte`/`string` variables, `initial` and `always` blocks, `#delay`, `@(posedge x)`, `@(negedge x)`, `@(x)`, `wait (expr)`, interfaces with ports, and instances of the lab's design under test. The designs (FIFO, valid/ready producer, arbiter) run as JS models that are checked against their Verilog with Yosys on every test run (`tests/sv/designs.test.js`).

**Scheduling.** Blocking writes happen at once; `<=` goes through a nonblocking queue. Design outputs update after the active region, so a process woken by `@(posedge clk)` reads the values from before the edge, as in a real simulator. Assertions and clocked covergroups use sampled (preponed) values.

**Classes.** Properties, methods, constructors (with implicit `super.new()`), `extends`, `virtual` methods (non-virtual methods bind to the handle's type), `this`, `null` handles with a friendly error, `$cast`, parameterised `mailbox #(T)`, and `virtual` interface handles.

**Processes.** `fork`/`join`, `join_any`, `join_none`, `wait fork`, `disable fork`, named events (`->ev`, `@ev`), `mailbox` (`new(n)`, `put`, `get`, `try_get`, `peek`, `num`).

**Data.** Fixed, dynamic (`new[n]`, `new[n](old)`) and associative arrays, queues (`push_back`, `pop_front`, `size`, `delete`, `insert`, ...), list initialisers (`'{1, 2}` and `{1, 2}`), array methods (`sum`, `product`, `min`, `max`, `sort`, `rsort`, `reverse`, `shuffle`, `unique`), enums (`name()`, `next()`), string methods, `foreach`, 4-state values (X) on design signals.

**Randomization.** `rand`, `randc`, constraint blocks, `inside`, `dist` (`:=` and `:/`), implication `->`, `if`/`else` in constraints, `solve ... before`, `soft`, `randomize() with { }`, `rand_mode`, `constraint_mode`, `pre_randomize`/`post_randomize`. Small solution spaces (up to about a million combinations) are enumerated exactly, so the distribution is uniform over legal combinations, as IEEE 1800 asks. Larger ones use a randomised search, which is close to uniform but not exact. When constraints contradict each other, `randomize()` returns 0 and the log names the smallest set of constraints that conflict.

**Coverage.** `covergroup` with a clocking event or `with function sample(...)`, `coverpoint` with explicit bins, ranges, bin arrays (`bins b[] = ...`, `bins b[4] = ...`), `default`, `ignore_bins`, `illegal_bins`, transition bins (`(0 => 1)`), `cross` with `binsof ... intersect`, `option.at_least`, `get_coverage()`, `sample()`.

**Assertions.** `assert`, `assume` and `cover property` with a clock and `disable iff`; named `property` and `sequence` declarations with arguments; `##n`, `##[m:n]`, `##[m:$]`, `[*n]`, `[*m:n]`, `[->n]`, `[=n]`, `and`, `or`, `intersect`, `throughout`, `first_match`, `not`, `|->`, `|=>`; `$rose`, `$fell`, `$stable`, `$changed`, `$past`, `$isunknown`; immediate `assert` with `else`. Every attempt is recorded, so the Assertions tab can draw them.

**System tasks.** `$display`, `$write`, `$monitor`, `$error`, `$warning`, `$fatal`, `$finish`, `$time`, `$urandom`, `$urandom_range`, `$random`, `$clog2`, `$bits` of a value, `$signed`/`$unsigned`, with `%d %h %b %o %s %t %p %f %c` and widths.

## What it doesn't run (yet)

- The UVM library itself (`uvm_component`, phases, the factory, `uvm_config_db`). The UVM-lite lab builds the same structure from plain classes on purpose.
- Clocking blocks, modports, `program` blocks, packages and `import`.
- Synthesizable RTL written in the testbench file. The design under test comes from the lab.
- `covergroup` inheritance and `option.per_instance` reports; `with` clauses on bins.
- Local variables in sequences, `.triggered`/`.matched`, multi-clock properties, `expect`, `checker` blocks.
- `std::randomize()`, `unique` constraints, array reduction methods inside constraints.
- Array methods with a `with (...)` clause (`find`, `find_index`, `sum with`), and `first()`/`next()` on associative arrays.
- DPI, `$readmemh`, file I/O, VCD dumping (the Waves tab replaces it).

Anything here gives an error that says it isn't supported in the browser yet, with the line. Verilator still checks it.

## Limits

A run stops after 1 ms of simulated time, 4 million statements, or 15 seconds of wall time, and a process that loops 400,000 statements without waiting is stopped with an explanation.
