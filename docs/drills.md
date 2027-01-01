# No-code exercises

Some skills need practice before you can write any Verilog: reading binary, picking gates, wiring transistors, finding slack, reading waves. The no-code exercises ("drills" in the code) cover those. Each one is a page at `/practice/<id>/`, a few short rounds long, checked in the page.

The numbers are new every time (all but "Draw the waveform", which is older). That matters for [mastery](mastery.md): passing again when a skill is due makes it Verified, and that only means something if you can't remember last week's answers.

## The files

| file | what it does |
|---|---|
| `src/data/drills.js` | the list: title, skill, unit, summary, the lesson that teaches it, and the closing words |
| `src/lib/drills/<name>.js` | the rounds and the check. Plain functions, no DOM, so Node can test them |
| `src/lib/drills/random.js` | `rng(seed)` and a few helpers |
| `src/pages/practice/<id>.astro` | the figure, and the script that reads the answer off it |
| `src/components/drills/Drill.astro`, `drill.css` | the frame every drill shares: header, rounds, question, verdict, hint, the end |
| `src/scripts/drill.js` | `mountDrill()`, which runs the rounds and records the pass |
| `src/scripts/drill-circuit.js`, `drill-choices.js` | shared figures: gate circuits, and a list to pick one answer from |

| drill | skill | rules in |
|---|---|---|
| Fill the sockets | Logic gates | `gates.js` |
| Set the switches | Binary and bits | `binary.js` |
| Fill in the table | Truth tables | `tables.js`, `expr.js` |
| Wire up a gate | CMOS gates | `wiregate.js` |
| Make it smaller | Boolean algebra | `boolean.js`, `expr.js` |
| Draw the waveform | The D flip-flop | its own page (older than the rest, one fixed waveform) |
| Three paths, one clock | Setup and hold | `timing.js` |
| Read the waves | Reading waveforms | `waves.js` |
| Who said that? | Open toolchain | `toolchain.js` |
| Write the pin file | Pin constraints | `pins.js` |
| Sixteen bits (FPGA) | Lookup tables | `lookup.js` |
| Place it yourself (FPGA) | The FPGA build flow | `placing.js` |
| One wire, ten bits (FPGA) | UART | `wire.js` |
| Aim the beam (FPGA) | Video timing | `beam.js` |

## Adding one

1. **Write the rules** in `src/lib/drills/<name>.js`. Export `makers()`, a list of functions, one per round. Each takes a random number function and returns a round: at least `{ ask, hint }`, both HTML, plus whatever the figure and the check need. Export `check(round, answer)`, which returns `{ ok, say }`. Add `blank: true` when there's nothing to grade yet, so an empty answer isn't counted as a try.
2. **Say something useful when it's wrong.** Work out what the student probably did (forgot the setup time, counted both ends, read it unsigned) and answer that. "Wrong, try again" isn't a reply.
3. **Add it to `drills.js`** (with `course: '...'` when it isn't digital logic) and to its unit in `src/data/courses.js`, with the same title. Point the lesson's `next` at it.
4. **Make the page.** `<Drill id="...">` with the figure inside, then `mountDrill({ makers, check, show, read, mark })`. The comment at the top of `src/scripts/drill.js` explains each one. With `again: true`, a round that wasn't right first time comes back at the end with new numbers.
5. **Test it.** Add a block to `tests/drills/drills.test.js`: it deals every round 300 times, so an odd deal (two right options, a table that's all zeros) shows up there. Add how to solve it to `SOLVE` in `e2e/drills.spec.js`, which then walks it from start to finish on a laptop and on a 320 px phone.

`?seed=7` on any drill's address deals the same rounds every time. Handy for a screenshot or a bug report.

## The FPGA ones

- **Sixteen bits** says how many cells a design takes. `tests/drills/fpga.test.js` builds every design it asks about and compares. It asks for the *fewest* tables a wide gate needs, because Yosys often uses one or two more than that, and only for sizes where Yosys does reach it (`WIDTHS`).
- **Place it yourself** deals a small board, works out the best placement by trying them, and sets the clock at or just above it, so every board can be solved. The delays are round numbers close to an iCE40's. Cells move by dragging, by tapping the cell and then a tile, or with the arrow keys.

## Things to get right

- **Everything works from the keyboard and with a thumb.** Parts of an SVG that you click are `role="button"` with a `tabindex`, a label that says what's there, and Enter and Space.
- **Colours keep their meaning.** Green is right or live, red is only for wrong, amber is a hint, blue is an input.
- **Real messages only.** The tool messages in `toolchain.js` and `pins.js` were copied from Yosys, nextpnr, icepack and openFPGALoader. `tests/drills/messages.test.js` runs the first three on the broken designs and fails if the words have changed. The openFPGALoader one comes from its USB page with no board plugged in, so it isn't re-run: look at it again when its version changes.
