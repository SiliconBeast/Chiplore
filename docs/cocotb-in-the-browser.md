# cocotb in the browser

Status, design and findings for running cocotb testbenches in a web page with no server. This is also the evidence base for the GSoC 2027 proposal (cocotb in the browser, under FOSSi). Last updated December 2026.

## TL;DR

1. **The site already runs cocotb-style tests in the browser.** Lessons in the Verification course embed `<CocoLab>`: edit a Python test, press Run, get pass/fail, friendly failure messages, waveforms and the log. Python is Pyodide in a Web Worker. Tests use real cocotb 2.0 syntax.
2. **Unmodified upstream cocotb 2.0.1 also runs inside Pyodide.** cocotb is pure Python except one compiled module, `cocotb.simulator` (the GPI binding). Replacing that single module with a ~300-line pure-Python shim (`prototypes/real-cocotb/simulator.py`) is enough to run cocotb's own regression manager, scheduler, triggers, `Clock` and handles. All four lesson labs pass with identical results and timing.
3. **It also runs on real Verilog.** With the sim runtime from PR #4 (Yosys WASM + Chiplore's event engine), the same upstream cocotb runs against the lessons' Verilog source, elaborated in WebAssembly. Same results as the hand-written models.

So the hard part of the GSoC idea is de-risked. The proposal can promise a working, upstream-compatible "browser GPI" rather than a research question.

## What runs where

```
lesson page                       Web Worker
┌────────────────────┐  code    ┌────────────────────────────────────────────┐
│ CocoLab.astro      │ ───────► │ Pyodide (CPython 3.14 in WASM, self-hosted) │
│  editor, results,  │          │   cocotb kernel  (src/lib/coco/py/cocotb)   │
│  waves, log        │ ◄─────── │        │  six calls                         │
└────────────────────┘  JSON    │        ▼                                    │
                                │   design backend (JS)                       │
                                │     models.js       hand-written, today     │
                                │     sim-backend.js  real Verilog (PR #4)    │
                                └────────────────────────────────────────────┘
```

- **Pyodide** 314.0.8 (`pyodide` npm package, CPython 3.14). `scripts/pyodide-assets.mjs` copies the five runtime files (about 12 MB, 9.2 MB of it the WASM) into `public/pyodide/` on every dev start and build. Nothing comes from a CDN.
- **Worker** (`src/lib/coco/worker.js`). Python runs off the main thread, so a test stuck in `while True:` with no `await` can't freeze the page. The client (`client.js`) gives a run 12 s, then terminates the worker and explains the likely cause.
- **Download only on intent.** Python starts loading the first time the learner points at or focuses a lab, not on page load.

## The backend contract

Everything design-specific sits behind six calls. The Python side never knows how the design is evaluated.

| call | does |
|---|---|
| `signals()` | `[{ name, width, dir }]`, dir is `in`, `out` or `reg` |
| `reset()` | fresh design, every flop X |
| `set(name, v)` | queue a value (`undefined` = X) |
| `commit()` | put queued values on the nets **without settling**; return `[[name, old, new]]` for inputs that changed |
| `update(changes)` | settle: flops fire on their clock edge, logic propagates; return what changed |
| `get(name)` | current value, `undefined` if any bit is X |

Splitting `commit` from `update` is what makes cocotb's timing come out right. Coroutines woken by `RisingEdge(dut.clk)` run between the two, so they read register values from before the edge, exactly as they do on a VPI simulator. Writes made at that point land after the flops have sampled.

`sim-backend.js` implements the contract over the PR #4 `Simulator` (`set` without `settle`, then `settle()` and diff). It takes a factory so each test gets a fresh design.

## The teaching kernel (what lessons use today)

`src/lib/coco/py/cocotb/` is a small cocotb written for teaching. Same public API, different goals: every error is written for someone on day one.

Supported: `@cocotb.test()` (incl. `skip`, `expect_fail`), `cocotb.start_soon`, `cocotb.start` (with a deprecation warning), `Task` (`await`, `cancel`, `done`, `result`), `Clock(sig, period, unit).start()/stop()`, `Timer` (fs to sec, rejects `Timer(0)` like 2.0), `RisingEdge`, `FallingEdge`, `ValueChange`/`Edge`, `ClockCycles`, `ReadOnly`, `ReadWrite`, `NextTimeStep`, `First`, `Combine`, `with_timeout`, `dut.<sig>.value` get/set, `LogicArray`/`Logic` (int, str, compare, `to_signed`, `is_resolvable`), `dut._log`, `cocotb.log`, `pass_test`.

What it adds over stock cocotb, all aimed at beginners:

- `assert dut.q.value == expected` failures report both sides (`dut.count.value was 3, expected was 7`) without pytest, by re-evaluating the assert's operands in the failing frame.
- Stuck tests are diagnosed: "The test is waiting for a change on dut.clk, but nothing is driving it... start the clock first."
- Writes during `ReadOnly()`, values that don't fit (`2` into a 1-bit signal), typos in signal names (lists the real ones), `int()` of an X value ("the design hasn't been reset"), `units=` instead of 2.0's `unit=`: each gets one plain sentence.
- Every signal is traced; results carry the trace for the waveform view.

Known differences from upstream:

- Each test gets a fresh design. Upstream runs all tests in one simulation, so state carries over (the counter lab's second test starts at 15 ns upstream, 0 ns here).
- 1 ps fixed precision; no `round_mode`.
- No hierarchy below the top, no arrays, no `Force`/`Freeze`/`Release`, no `cocotb.parametrize`.

## Upstream cocotb in Pyodide (prototype)

```
pip download cocotb==2.0.1 --no-deps -d /tmp/whl
node prototypes/real-cocotb/run.mjs /tmp/whl/cocotb-2.0.1-*.whl            # JS models
node prototypes/real-cocotb/run-verilog.mjs /tmp/whl/cocotb-2.0.1-*.whl    # real Verilog, needs src/sim (PR #4)
```

How it works:

1. Take the `.py` files from the official wheel. Skip `cocotb/libs/*.so` and `simulator.*.so`.
2. Drop in `simulator.py`: GPI handle objects (`gpi_sim_hdl` with `get_signal_val_binstr`, `set_signal_val_int`, `get_handle_by_name`, `iterate`...), callback registration (`register_timed_callback`, `register_value_change_callback`, `register_rwsynch_callback`, `register_readonly_callback`, `register_nextstep_callback`, all one-shot as in 2.0), sim time, and a scheduler loop that fires them in VPI region order.
3. Call cocotb's normal entry points in the order `pygpi.entry` would: `cocotb.logging._configure`, `cocotb._init.init_package_from_simulation`, `cocotb._init.run_regression`, then run the loop until cocotb calls `stop_simulator()`.

Output is cocotb's own, including the regression summary table and `results.xml`:

```
    50.00ns INFO     cocotb.regression   test_dut.q_follows_d passed
    ** TESTS=1 PASS=1 FAIL=0 SKIP=0                 50.00     0.01   5555.52  **
```

Measured in Node 22 on the four labs: 5 to 40 ms of wall time per test, 5,000 to 30,000 simulated ns per second. Fine for teaching; a long regression would want the engine's hot loop in WASM.

Not covered by the shim yet: `GpiClock` (cocotb uses its Python clock unless `COCOTB_TRUST_INERTIAL_WRITES` is set, so this doesn't bite), force/release actions, arrays and generate blocks, VHDL types, `package_iterate`, multiple tops. pytest assertion rewriting would work if pytest were loaded with micropip.

## Prior art and how this differs

| project | what it is | relation |
|---|---|---|
| [cocotb](https://www.cocotb.org/) 2.0 (Sept 2025, 2.0.1 Nov 2025, BSD-3) | the real thing; Python talks to simulators through the GPI in C++ | the prototype runs its unmodified Python |
| [WebSim](https://github.com/infinity9753/websim) (MIT) | browser HDL simulator; loads Pyodide for cocotb-*style* Python testbenches, its own clean-room reimplementation of the API | closest prior work. It reimplements the API; the shim approach runs upstream cocotb itself, so cocotb's own fixes and features carry over |
| [EDA Playground](https://www.edaplayground.com/) | cocotb with real simulators, server-side | needs an account and a server; we need none |
| Antmicro's Verilator/UVM browser demos, [8bitworkshop](https://8bitworkshop.com/) | Verilog in WASM | simulation only, no cocotb |

## What this means for the GSoC proposal

The original draft framed browser cocotb as "port the GPI to WebAssembly". The prototype shows a cheaper, more maintainable route:

1. **Upstream a pluggable GPI for pure-Python backends.** Make `cocotb.simulator` replaceable by a Python implementation (an entry point or env var), with the region ordering documented and tested. The shim here is the reference implementation.
2. **Ship a `cocotb-browser` package** (pure Python + a tiny JS bridge) that runs in Pyodide against any JS simulator that meets the six-call contract. Provide adapters for at least one open engine (Chiplore's, and DigitalJS as a second).
3. **Run cocotb's own test suite under it** to measure coverage of the GPI surface, and fix what fails.
4. **Stretch:** compile Icarus `vvp` to WASM with its VPI enabled and load the real `libcocotbvpi_icarus` as an Emscripten side module, for full VPI fidelity. Keep it a separate, GPL-isolated artifact.

Risks worth naming in the proposal: Pyodide's 12 MB first load; the shim's region ordering must match VPI closely enough for cocotb's write scheduler (it does for every lab here, but force/release and `ReadWrite` corner cases need cocotb's own tests to prove); upstream maintainers' appetite for a non-C GPI.

## Files

| path | what |
|---|---|
| `src/lib/coco/py/cocotb/` | teaching kernel (Python) |
| `src/lib/coco/models.js` | hand-written design models + the backend contract |
| `src/lib/coco/sim-backend.js` | adapter to the real Verilog engine |
| `src/lib/coco/worker.js`, `client.js` | Pyodide worker and main-thread client |
| `src/lib/coco/waves.js` | waveform renderer with hover cursor |
| `src/components/CocoLab.astro`, `src/data/coco-labs.js` | the lab UI and its starter tests |
| `prototypes/real-cocotb/` | upstream cocotb in Pyodide |
| `scripts/coco-test.mjs` | `npm run test:coco`: runs every lab starter under Node |
