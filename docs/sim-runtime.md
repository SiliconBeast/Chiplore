# Sim runtime

Real Verilog and SystemVerilog, run in the learner's browser. Every lesson editor, the Lab, the problem bank, the explorables and the cocotb kernel use this one runtime, so the site downloads one Yosys and simulates one way.

```
your code ──► Yosys (WASM, in a Web Worker) ──► netlist JSON ──► Chiplore simulator ──► trace
                     parse, elaborate,                              0 / 1 / X per bit     waves, VCD,
                     synthesize                                     event driven          schematic colours
```

Everything lives in `src/sim/`. Import from `src/sim/index.js` only.

## Quick start

```js
import { elaborate, simulate } from '../sim/index.js';

const r = await elaborate({ files: { 'dff.v': code }, top: 'dff' });
if (!r.ok) return showErrors(r.diagnostics);      // [{ file, line, col, severity, message }]

const trace = simulate(r, { inputs: { d: [0, 1, 1, 0] } });
trace.cycles[2].values.q;                          // '1'
trace.toVCD();                                     // for download or Surfer
```

## `elaborate({ files, top?, mode?, defines? })`

Runs Yosys over in-memory files and returns:

| field | what it is |
|---|---|
| `ok` | `false` if Yosys reported an error or wrote no netlist |
| `netlist` | Yosys `write_json`, flattened to one module |
| `top` | the top module's name (picked with `-auto-top` if you didn't say) |
| `ports` | `[{ name, direction, width }]` in declaration order |
| `diagnostics` | `[{ file?, line?, col?, severity: 'error' \| 'warning', message }]`, raw Yosys wording |
| `log` | the whole Yosys log, colour codes removed |

Modes:

- `rtl` (default): `proc; flatten; opt; memory`, with enables and sync resets left as muxes. Cells still look like the code (`$add`, `$mux`, `$dff`), which is what schematics in lessons want.
- `opt`: like `rtl` but lets Yosys fold enables and resets into the flops (`$sdffe`, `$adffe`).
- `synth`: `synth -flatten`. Single-bit gates (`$_AND_`, `$_MUX_`, `$_DFF_P_`). Use it for "what does this become" and cell counts.

The simulator runs all three. Warnings worth knowing about (latch inferred, no driver, multiple drivers, reg in a continuous assign, implicit net) come through as `severity: 'warning'`. The friendly rewording lives with the judge in `src/lib/judge/`.

## `simulate(netlistOrResult, opts)`

Runs a cycle-based testbench and returns a trace.

| option | default | meaning |
|---|---|---|
| `clock` | `clk`/`clock`/… if present, else none | clock input; `null` for purely combinational runs |
| `reset` | none | `{ name, active: 0 \| 1, cycles }` holds reset active for the first cycles |
| `inputs` | all inputs 0 | `{ name: [v0, v1, …] }` per cycle (last value repeats), or `(cycle) => ({ … })` |
| `cycles` | longest input array | how many cycles to run |
| `probe` | every named net | which signals to record |
| `period` | 10 | ns per cycle |

Values can be numbers, BigInts, or binary strings MSB first (`'10x1'`, `'x'`).

Timing, with the default 10 ns period:

```
t = 10k        inputs for cycle k applied, clock low, everything settles   ◄── cycles[k] sampled here
t = 10k + 5    clock rises, flip-flops capture
```

So `cycles[k]` holds cycle k's inputs and what the design shows just before edge k. A registered output therefore shows last edge's value, the same convention as HDLBits. Without a clock, each cycle is one input vector and its settled outputs.

The trace:

```js
{
  signals: [{ name, width, direction }],
  steps:   [{ t, values: { name: '0101' | 'x' } }],   // every half cycle, for wave viewers
  cycles:  [{ cycle, t, values }],                     // one sample per cycle, for grading
  period, clock, top,
  // non-enumerable helpers:
  toVCD(), valueAt(name, t), snapshots /* every bit per step, for schematic colouring */, sim
}
```

`diffTraces(got, want, names)` compares two traces cycle by cycle and returns `[{ cycle, t, name, got, want }]`.

## Live simulator (cocotb, explorables)

```js
import { Simulator } from '../sim/index.js';
const sim = new Simulator(r.netlist);
sim.set('clk', 0); sim.set('d', 1); sim.settle();
sim.set('clk', 1); sim.settle();     // returns how many flip-flops fired
sim.get('q');                        // '1'   (getInt for a number, null if any X)
sim.signals();                       // [{ name, width, direction }]
sim.snapshot();                      // Uint8Array of every bit: 0, 1, 2 = X
```

Flip-flops with no reset or initial value start at X, so a missing reset shows up. `new Simulator(netlist, { powerUp: 0 })` starts them at 0 instead, the way an FPGA does; the Lab's bench uses it ([open-bench.md](open-bench.md)).

`set()` only stores the new value; nothing propagates until `settle()`. `getInt()` returns `null` if any bit is X. The cocotb backend (`src/lib/coco/sim-backend.js`) relies on both, and a test pins them.

`settle()` propagates changes and fires every flip-flop whose clock moved in its active direction since the last settle, then repeats until nothing new fires. That handles gated and divided clocks (a ripple counter works). All flip-flops that fire together sample D before any of them update. Latches wait until the rest of the logic has settled, so one that closes in the same instant its data changes keeps the old data.

## Semantics

- Three values per bit: 0, 1, X. `z` becomes X.
- Flip-flops and latches start at X unless the code gives an initial value (`reg q = 0;`). Inputs start at 0 in `simulate`.
- X spreads the way real gates would: `0 & X = 0`, `1 | X = 1`, a mux with X on its select gives the bits both sides agree on. Any X in an arithmetic or compare operand gives an all-X result, like Yosys' own `sim`.
- Async resets, sets and clears act immediately. Sync resets, enables, `$sdffce` ordering and latches follow the Yosys cell library definitions.
- A combinational loop that never settles throws `SimError` with `code: 'comb-loop'`.
- Not supported yet: `initial` blocks with delays (`#10`), `$display` (Yosys turns it into `$print` cells, which are ignored for now), tri-state buses beyond X, multiple clock domains with an exact time relationship. Testbenches are written as stimulus (above) or in cocotb.

## Loading and hosting

- Yosys comes from [YoWASP](https://yowasp.org) (`@yowasp/yosys`, ISC licence). `scripts/copy-engines.mjs` copies its WASM into `public/engines/yosys/` before `dev` and `build`. Nothing is fetched from a third-party CDN.
- The first run downloads about 85 MB (the browser caches it). `onYosysProgress(fn)` reports `{ loaded, done, total }` so the UI can show a progress line, and `preloadYosys()` starts the download early, for example when an editor scrolls into view.
- Set `window.CHIPLORE_YOSYS_URL` to load it from somewhere else.

## Licences

| piece | licence | how it's used |
|---|---|---|
| Chiplore simulator, runtime | MIT | ours |
| YoWASP Yosys | ISC | bundled, runs in a worker |
| elkjs (schematic layout) | EPL-2.0 | unmodified library, loaded on demand |

GPL tools (Icarus Verilog, CircuitJS) are only ever separate pages or iframes, never imported into the site bundle.

## Tests

`npm test` runs `tests/sim/`. Most tests simulate the same design twice, once as word-level `rtl` cells and once as `synth` gates, and require identical outputs. Two independent cell libraries agreeing is a strong check on both.

## Real boards

`src/fpga/` builds the same Verilog for an FPGA board: it calls `runYosys` from here for synthesis, then runs nextpnr and the pack tools in its own worker. See `docs/fpga-boards.md`.
