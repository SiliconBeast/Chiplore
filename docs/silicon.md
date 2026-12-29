# From Verilog to a chip layout

`/silicon/` shows a learner how to take their own Verilog to a finished SkyWater 130 nm layout (GDS) on their own GitHub account, for free. `/silicon/view/` opens the result and finds their design in it. Nothing is laid out in the browser, and nothing is sent to a factory.

```
their repository                    GitHub's machine                                    the site
src/ test/ chip.yaml  ── push ──►  Chiplore's recipe (chip/action.yml)  ── chip.json ──►  /silicon/view/
.github/workflows/chip.yml          check · lay out · check · pack
```

## The pieces

| file | what it does |
|---|---|
| `chip/action.yml` | the recipe, a composite action. A learner's workflow is one line: `uses: SiliconBeast/Chiplore/chip@main` |
| `chip/steps/setup.sh` | installs LibreLane and its tools with pip, KLayout, Verilator and Icarus with apt, and the process files with ciel |
| `chip/steps/check.py` | lint in plain words, then the learner's testbench on their Verilog |
| `chip/steps/layout.py` | runs LibreLane, then the same testbench on the finished gates |
| `chip/steps/pack.py` | writes `chip.json` for the viewer, and `layout.png` |
| `chip/steps/publish.sh` | commits the result to a `chip-layout` branch in the learner's repository |
| `chip/steps/report.py` | the run's summary page, with the link to the viewer |
| `chip/base.yaml` | our settings; anything in the learner's `chip.yaml` wins |
| `chip/starter/` | the starter project: an LED that breathes, its testbench, its settings, its workflow |
| [my-chip-template](https://github.com/SiliconBeast/my-chip-template) | the starter as its own template repository, so the guide can offer a one-click copy. Its files are `chip/starter/` plus a README: change both together |
| `chip/examples/cpu/` | the capstone's RISC-V CPU with a testbench. `scripts/chip-example.mjs` copies the Verilog in from the capstone |
| `src/lib/silicon/project.js` | on the guide page: finds the top module and clock, writes `chip.yaml`, makes the zip, builds the GitHub links |
| `src/lib/silicon/stages.js` | the six steps, drawn from a real run |
| `src/lib/silicon/{chip,cells}.js` | reads `chip.json`, names every cell, finds registers and the slowest path |
| `src/lib/silicon/{map,solid}.js` | the viewer's flat map, and the 3D patch |

Other pages hand a design over with `sendToLayout()` in `src/fpga/handoff.js`. Solved problems and the Lab do.

## What we measured

On GitHub's standard `ubuntu-24.04` machine, December 2026:

| design | gates and flip-flops | whole run | result |
|---|---|---|---|
| `breathe`, 50 MHz | 133 | 2 min 2 s to 2 min 22 s, three runs | every check passed |
| RISC-V CPU, 25 MHz | 5,517 | 13 min 8 s | every check passed, and it still adds 1 to 10 on the finished gates |

A failed check still gives a layout to look at; the run ends red and the report says which check it was.

GitHub's standard machines are free for public repositories. Private ones use the plan's included minutes.

## Things that would bite you

- **Verilator and LibreLane's own lint.** The version in Ubuntu can't read the PDK's pad models, so `RUN_LINTER` is off and `check.py` lints instead.
- **The pad library is needed** (`sky130_fd_io`) even though nothing uses it: the PDK's settings name its files.
- **Tiny designs.** Under 1,000 µm² of cells, the automatic floor is too small for the power straps, so `layout.py` sets a 58 × 68 µm die.
- **Delay cells on long wires.** Left alone, OpenROAD mended slow wires with `clkdlybuf` cells, 22 in a row on the CPU's slowest path (about 11 ns). `base.yaml` rules them out. The hold fixes use `dlygate`, which stays.
- **Vias have no owner** in KLayout's reading of a DEF, so `pack.py` gets that from the DEF text.
- **LEF is off** to save time. The one step that reads it is skipped.
- **The starter's workflow follows `@main`.** Changing an input of `chip/action.yml` breaks every learner's repository, so only add optional ones. `.github/workflows/chip.yml` runs the recipe on both examples whenever `chip/` changes, and monthly.

## chip.json, version 1

Distances are nanometres unless said otherwise. `die` and `core` are `[x0, y0, x1, y1]`.

| key | what's in it |
|---|---|
| `layers` | names, bottom to top. Everything else uses the index |
| `masters` | each kind of cell once: `name`, `w`, `h`, `pins` (`{A: [x, y]}`), `gates` (transistor fingers), `shapes` (`{layer: [[x, y, x, y, ...], ...]}`) |
| `insts` | every placed cell: `[name, master, x, y, turn]`. `turn` is KLayout's, 0 to 7. Fillers have no name |
| `nets` | `[name, use, [[cell, pin], ...], rows]`. A row is `[layer, dx, dy, w, h, dx, dy, w, h, ...]` in steps of `grid`, each corner counted from the one before |
| `ports` | `[name, direction]` |
| `checks` | how many problems each check found. `gates` is `true`, `false` or `null` (no testbench), and `gatesWhy` says why |
| `facts` | period, slack, power, wire length, seconds |
| `path` | the slowest path in the slowest conditions (100 °C, 1.6 V, slow transistors): `steps` are `[cell, pin, ns, edge]` |
| `source` | the Verilog, so the viewer can show the line that made a register |

If you change the shape of it, raise `v` and keep reading the old one: files on learners' branches don't update themselves.

A transistor drawn as several fingers is counted once per finger, so the viewer's transistor count is of gates you can see.

## The viewer

- It opens an example, a file, or `?repo=owner/name&at=<commit>`. The site never calls another one by itself, so a link asks first; only the button fetches from `raw.githubusercontent.com`. The address is checked, and nothing from a file is ever put on the page as HTML.
- Without a GPU the 3D button isn't there. Heights in 3D are the process's own (`UP` in `solid.js`).
- `silicon/cpu.json` has its own offline group; the small example comes with the site.

To make the examples again: run the "Chip recipe" workflow, download the two `chip-layout` files, and copy each `chip.json` to `public/silicon/`.

## Licences

The tools run on the learner's GitHub machine. The site ships none of them, only the two `chip.json` files, whose cell shapes come from SkyWater's library (Apache 2.0).

| tool | licence |
|---|---|
| LibreLane, ciel | Apache 2.0 |
| Yosys | ISC |
| OpenROAD | BSD 3-Clause; the packaged build we install says GPL 3.0 or later |
| Magic | MIT style |
| KLayout, and its SKY130 rule deck | GPL 3.0 or later |
| Netgen | GPL 1.0 |
| Verilator | LGPL 3.0 or Artistic 2.0 |
| Icarus Verilog | GPL 2.0 or later |
| SKY130 cells and process files | Apache 2.0 |

## What it isn't

A tapeout. There is no pad ring, no shared-chip slot and no submission. Those cost money and belong to projects such as Tiny Tapeout. Memories are the other limit: every bit is a flip-flop.
