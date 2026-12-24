# The Lab: an open bench

`/lab/` is a circuit board you can put anything on. Parts come from a tray, copper routes itself, and one of the parts is a chip that runs your own Verilog. There's no task, no right answer and no score: the graded version of almost anything is in the problem bank already. A board is saved in the browser and can be sent to somebody as a link.

It opens on a traffic light that's already running. The other boards on the shelf are a tiny synth, a counter you try to stop, a two-bit adder and an empty board.

## Pieces

| file | what it does |
|---|---|
| `src/lib/bench/parts.js` | every part: size, pins, and `f(inputs, memory, part)` for what it does. Also how a chip gets its shape from its ports |
| `src/lib/bench/circuit.js` | `Circuit`: the board, what's joined to what, settling, clocks, free spots, and the routes. No DOM |
| `src/lib/bench/route.js` | the autorouter: A* on two layers, 45° corners, vias |
| `src/lib/bench/boards.js` | the shelf, and what a new chip starts as |
| `src/lib/bench/share.js` | a board to a link and back. `clean()` rebuilds a board from anything untrusted |
| `src/lib/bench/view3d.js` | the 3D view: board, copper, camera |
| `src/lib/bench/models.js`, `looks.js` | the 3D parts, and the materials, shapes and light they're made from |
| `src/lib/bench/flat.js` | the same bench from above on a plain canvas, for browsers without a GPU |
| `src/lib/bench/silk.js` | the print on the board, used by both views |
| `src/scripts/bench.js` | the page: pointer, keyboard, code panel, undo, saving, sharing, sound |
| `src/pages/lab.astro` | markup, styles, and compiling the shelf at build time |

## How it runs

Every frame, `circuit.tick(dt)` moves the clocks. Each clock edge settles on its own, so a slow frame never skips one. Settling works in rounds: every part computes from the old values, then all of them change together. That makes a shared clock edge fair (two flip-flops in a row are a shift register, not a race) and gives each part one step of delay, so a gated clock can still glitch, like a real one. If 60 rounds aren't enough, something feeds back into itself and the page says so.

Your chips are compiled by Yosys and run by the site's simulator ([sim-runtime.md](sim-runtime.md)), one `Simulator` per chip. Two things differ from the lesson benches, and both are what a real board does:

- Flip-flops with no starting value power up at 0, as on an FPGA, not X.
- A wire nobody drives reads as 0. A lamp has no third state.

Ports can be up to 16 bits wide, 13 on each side. `inout` ports and memories aren't supported, and say so.

The shelf's chips and the new-chip starter are compiled when the site is built, so nothing is fetched to look around. Yosys (about 85 MB, once) starts loading when you click into the code, and **Run** (or Ctrl+Enter) puts the code on the chip. Until then the old one keeps running. If the new one has different ports, wires that no longer fit rest until the port comes back.

## Two views, one bench

The page never draws. It changes the circuit and calls the view: `parts()`, `wires()`, `silk()`, `ring()`, `hold()`, `frame()`, and `at(x, y)` for "what spot on the board is under this pixel". `view3d.js` and `flat.js` have the same methods, so everything works in both, and most browser tests run on the flat one. The rules for picking are the ones in [figures3d.md](figures3d.md): no WebGL2, a software renderer or data saver means flat; `?3d=on` and `?3d=off` override; losing the GPU halfway swaps to flat with the circuit still running.

What makes the 3D look like hardware, if you add a part:

- One cell is 0.1 inch. Take sizes from a real part.
- Build still pieces with `still(key, build, w, d)`: they're merged per material and shared by every copy, so a part is a handful of draw calls. Only what moves or lights up belongs to one part.
- `moulded()` for plastic packages (they lean in from a seam at the middle), `turned()` for anything round, `leg()` and `fillet()` for pins and their solder.
- Shared materials are in `materials()`. Metals need something to reflect, which is what `studio()` is (shared with the other scenes, in `src/lib/dive/surface.js`): two window panes, a strip light, and a little of the site's green.
- Every part gets a soft dark patch under it (`contact()`). Without it, parts look pasted on.
- A lit lamp is emissive, plus a `halo()` on the board. No real point lights: they'd cost every material on every frame.

The view only draws when something moved, and lowers its resolution if frames take too long.

## Adding a part or a board

A part needs an entry in `PARTS` and `TRAY`, a model in `models.js` and a drawing in `flat.js`. A board is an entry in `SHELF`: give every part an `id`, a cell and a type, and list the wires as `'from.pin>to.pin'`. `tests/bench/` checks that nothing overlaps and no copper is shorted; add a test that the board does what its line of text says.

## Links and saving

A link is `/lab/#board=…`: the board as JSON, deflated, base64url. The part after `#` never reaches a server. It holds source code, not compiled chips, so a board with somebody's own Verilog waits for **Run** unless Yosys is already loaded. `unpack()` stops at 200,000 characters and keeps only fields it knows, because a link can come from anyone.

The board you last changed is in `localStorage` under `chiplore:bench`, with its compiled chips so it starts at once. If you change a second one, the first moves to `chiplore:bench:before` and shows up as *Your last board*.

## Keys

With the board focused: arrows go from part to part, Enter presses or flips, Shift and an arrow moves the part, W starts a wire (arrows choose, Enter joins, Escape drops it), Delete removes, Ctrl+Z undoes. What changed is read out. With a mouse: drag from pin to pin, scroll to zoom, right-drag to turn the board, double-click bare board to put the camera back.
