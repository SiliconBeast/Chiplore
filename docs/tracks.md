# Hardware tracks beyond digital logic

How the chip design, PCB, RF and firmware courses work: which engines run in the page, where their files come from, their licences, and how to write the next lesson with them.

## What's live

| Course | Starter lesson | Interactive part | Engine |
|---|---|---|---|
| Chip design | `chip-design/verilog-to-chip` | `<FlowStepper />`: RTL → synthesis → floorplan → placement → clock tree → routing → sign-off → GDS and shuttle | Built here (SVG) |
| Chip design | `chip-design/what-synthesis-does` | `<Verilog mode="synth" view="schematic">` from the shared runtime, plus `<SynthGrowth />`: gate counts for `+`, `<` and `*` at 1 to 12 bits, synthesized by Yosys at build time | Yosys (shared `src/sim/`) |
| Chip design | `chip-design/standard-cell` | `<CellLayout />`: inverter layout, layer toggles, flip A and watch which transistor conducts | Built here (SVG) |
| PCB | `pcb/read-a-board` | `<BoardStack />`: the real board's layers pulled apart in 3D. `<BoardView />`: the `.kicad_pcb` in KiCanvas | KiCanvas |
| RF | `rf/reflections` | `<LineBench />`: 50 Ω line, change load and source, animated wave plus ngspice probes at both ends | ngspice (EEcircuit-engine) |
| Firmware | `firmware/registers-are-memory` | `<AvrBench />`: ATmega328P running compiled C; pause and write DDRB/PORTB by hand; button on PD2 | avr8js |

The synthesis lesson uses the shared runtime in `src/sim/` (see `docs/sim-runtime.md`), not a second Yosys. `<SynthGrowth />` runs Yosys in Node during the build, so the page ships only numbers.

## Engines and licences

Everything is self-hosted: no CDN calls, in line with the fonts and the "no tracking" promise. Heavy engines load only when the learner presses a button or scrolls to the component.

| Engine | Licence | How it ships | Size |
|---|---|---|---|
| [avr8js](https://github.com/wokwi/avr8js) 0.21 | MIT | npm dependency, dynamic import in `src/lib/engines/avr.js` | ~30 KB |
| [EEcircuit-engine](https://github.com/eelab-dev/EEcircuit-engine) 1.9 (ngspice in WASM) | MIT; ngspice itself is modified BSD | npm dependency, runs in a Web Worker (`src/lib/engines/spice.worker.js`) | 20 MB raw, about 6 MB gzipped, fetched once on first Simulate |
| [KiCanvas](https://github.com/theacodes/kicanvas) | MIT | Built from source and vendored in `public/vendor/kicanvas/` (commit in `VERSION`, licence alongside) | ~480 KB |
| Yosys via [YoWASP](https://yowasp.org/) | ISC | Owned by the real-Verilog runtime (`src/sim/`) | |

GPL tools (Icarus Verilog, CircuitJS) stay out of the bundle. Link to them, or open them in their own tab.

Rejected for now: embedding the Tiny Tapeout GDS viewer or gdsjam (the lessons link to Tiny Tapeout's own viewer instead, which is always current), and SiliWiz embedding (Apache-2.0 and a great fit, but it's a whole app; lessons link to it).

## Rebuilding generated files

- **Firmware**: `firmware/avr/*.c` → `public/firmware/avr/*.hex` with `firmware/avr/build.sh` (needs `gcc-avr` and `avr-libc`). The `.c` files are copied next to the hex so the lesson shows the exact source that was compiled.
- **The Blinky board**: `python3 boards/blinky/make_board.py` with KiCad 7's Python. It writes `boards/blinky/blinky.kicad_pcb`, copies it to `public/boards/`, and exports one SVG per layer into `src/data/boards/blinky-layers.json` for `<BoardStack />`. The board passes KiCad's DRC (the only remaining messages are "library not in this configuration", because the script loads footprints by path).
- **KiCanvas**: clone `theacodes/kicanvas`, `npm ci`, `node scripts/build.js`, copy `build/kicanvas.js` and `LICENSE.md` into `public/vendor/kicanvas/`, and update `VERSION`. Then re-apply the patches described in `public/vendor/kicanvas/VERSION.md` (self-hosted fonts and the icon fix by hand, then `node scripts/patch-kicanvas-theme.mjs` for the board colours).

## Board colours in KiCanvas

KiCanvas ships two themes (Witch Hazel and KiCad), neither in the site palette, so boards draw in Chiplore's own theme: `public/vendor/kicanvas/chiplore-theme.js`. Edit colours there; no rebuild of KiCanvas needed.

| Layer | Colour | Why |
|---|---|---|
| Background | `#0D131C` | Site ground |
| Top copper, through-hole pads | `#E7A93A` gold | Same as top copper in `<BoardStack />` on the same lesson |
| Bottom copper | `#2F4C80` deep blue | Copper layers overlap in a flat view, and two golds can't be told apart. Dark enough that Blinky's full ground pour reads as ground, not as the subject |
| Inner copper | palette green, purple, amber, cyan, white, blue in turn | Not on Blinky, but other boards may add them |
| Silkscreen | `#E7EAF0` front, `#A9B2C1` back | Same as `<BoardStack />` |
| Solder mask | PCB green `#1E7A52`, see-through | Same as `<BoardStack />`; copper stays readable under it |
| Board edge | `#3FBF86` | The site's PCB green |
| Fab, courtyard, user layers, grid | quiet greys | A beginner doesn't need them; colour only carries meaning |
| DRC/ERC errors | `#F0697F` | Red only for errors (checked by `tests/kicanvas-theme.test.js`) |

Schematics get matching colours (green wires, blue references, purple global labels) for when a lesson shows a `.kicad_sch`.

Two things to know: `<kicanvas-embed theme="...">` does not reach KiCanvas's inner viewer, so the patch makes Chiplore the default theme rather than relying on the attribute (a reader can still pick Witch Hazel or KiCad in the viewer's settings, which KiCanvas remembers). And upstream never set the WebGL clear colour from the theme, so every theme's ground was black; the patch fixes that too. The viewer's buttons and panels are themed separately, with CSS variables in `src/components/BoardView.astro`.

## Using the components in a lesson

```mdx
import AvrBench from '../../../components/AvrBench.astro';
<AvrBench programs={['blink', 'count']} start="count" />

import LineBench from '../../../components/LineBench.astro';
<LineBench />

import BoardStack from '../../../components/BoardStack.astro';
import BoardView from '../../../components/BoardView.astro';
<BoardStack board="blinky" />
<BoardView src="/boards/blinky.kicad_pcb" label="Chiplore Blinky" />
```

To add a firmware program, drop `name.c` in `firmware/avr/`, run `build.sh`, and pass `name` in `programs`. The bench knows PORTB (six LEDs on PB0 to PB5) and PD2 (a button to ground).

To run a different circuit in SPICE, import `runSpice(netlist)` from `src/lib/engines/spice.js`. It returns `{ type, names, data }`, where `data['v(out)']` is an array of numbers (transient) or `[re, im]` pairs (AC). EEcircuit-engine also ships SkyWater 130, GF180 and FreePDK45 transistor models, which is how a future lesson can put a real sky130 inverter on a scope.

## Known rough edges

- KiCanvas has no public "fit to board" option, so `<BoardView />` reaches into its viewer after load to call `zoom_to_board()`. If a future KiCanvas renames that, the viewer just opens on the full sheet. KiCanvas also requests a stray `$$:0:$$` URL on load, which 404s harmlessly.
- `<CellLayout />` is simplified and not to scale on purpose. The lesson says so and points to the real `sky130_fd_sc_hd__inv_1`.
- The AVR bench runs on the main thread at real time (16 MHz takes about a quarter of one core). It stops when scrolled out of view.

## Where content for the planned lessons can come from

Each planned item in `src/data/courses.js` has a matching row in `docs/resources.md` when one exists. For these tracks the most useful open sources are the SkyWater PDK docs, the OpenROAD and LibreLane docs, Tiny Tapeout's guides, the KiCad docs, the ngspice manual, and the ATmega328P and RP2040 datasheets. Read, close, then write in our own words.
