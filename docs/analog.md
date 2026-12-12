# The analog underneath (timing unit 6)

Three lessons that show digital designers the analog behaviour behind numbers they normally take
on trust, each built around a transistor- or circuit-level simulation running in **ngspice** in the
browser.

| Lesson | Explorable | Teaches |
| --- | --- | --- |
| `timing/where-setup-comes-from` | `FlopSpice` | Setup time is a point on the clock-to-q vs data-arrival curve (10% push-out). Knife edge, negative hold, supply dependence. |
| `timing/measuring-tau` | `LatchSpice` | Exponential resolution of a cross-coupled pair, τ = C/g_m measured from a log-scale slope, why low voltage makes τ (and MTBF) much worse. |
| `timing/ringing-and-crosstalk` | `RingSpice`, `CrosstalkSpice` | Package RLC ringing and double clocking, series damping; near-end vs far-end crosstalk, and why FEXT cancels between planes. |

They extend, rather than repeat, the behavioural explorables (`SetupHold`, `MetaResolve`,
`SyncMTBF`) and the RF course's `LineBench` (reflections on a single line).

## Where things live

- `src/lib/analog/circuits.js`: every netlist and measurement, as plain functions with no DOM.
  The components and the tests call the same code.
- `src/lib/analog/scope.js`: plot boxes, axes, a one-job-at-a-time ngspice runner, node colours.
- `src/components/explorables/{FlopSpice,LatchSpice,RingSpice,CrosstalkSpice}.astro`.
- `src/data/analog.json`: precomputed curves (flip-flop clock-to-q sweeps and latch decision
  times at 1.8 / 1.4 / 1.1 V, plus one thinned default waveform each) so the figures show something
  real before the ~6 MB engine loads. **Generated**: `npm run analog:data`
  (`scripts/analog-data.mjs`, about 10 s). Re-run it after changing any netlist.
- `scripts/spice-node.mjs`: runs a netlist in Node with the same engine (`eecircuit-engine`) and
  the same output shape as the browser worker.
- `tests/analog/circuits.test.js`: runs the netlists and checks the physical claims the lessons
  make (setup curve rises toward the knife edge, decision time linear in log ΔV, τ grows at low
  supply, series R kills ringing, FEXT cancels in stripline and scales with edge rate, NEXT does
  not depend on length). Part of `npm test`.

## Model honesty

The transistors are SPICE **level 1** with made-up but sensible parameters for a generic 150 nm-ish
process (`MODELS()` in circuits.js); the lessons say so in their InSilicon blocks. The shapes are
real, the picoseconds belong to the toy process. If someone wants to swap in SKY130 BSIM models,
the netlists are the only thing that changes, then regenerate `analog.json` and update the
numbers quoted in the three MDX files.

## Numerical notes

- The latch starts from `.ic` without `uic`, so ngspice holds the nodes at the requested split
  during the operating point. With `uic` both nodes get kicked to ~1.4 V by gate-drain coupling as
  the supply appears.
- Microvolt starts need tight tolerances (`reltol=1e-7`); ngspice occasionally aborts a step, so
  `latchNetlist({ loose: true })` is the retry. Below about 1 nV the simulator runs out of digits.
- The flip-flop sweep keeps only points that get slower as data gets later; right at the knife
  edge (gaps under ~0.003 ps) the solver's own noise is bigger than the effect.
- Crosstalk uses a ladder of coupled L/C pieces (`xtPieces`: each piece's delay at most a sixth of
  the edge), 20 to 120 pieces. Too few pieces smears fast edges and makes far-end noise look
  smaller than it is.

## Mastery

Skills in `src/data/courses.js` (timing, unit "The analog underneath"): `where-setup-comes-from`
(practice: catch the data within 0.5 ps of the knife edge), `resolution-time` (practice: four
different starting imbalances), `ringing` (practice: a damped run in ngspice with a series
resistor), `crosstalk` (practice: see far-end-dominant, near-end-dominant and stripline cases).
