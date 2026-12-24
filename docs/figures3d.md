# 3D figures in lessons

Some ideas have a third dimension that a flat drawing has to leave out. Those figures get a 3D version you can turn, laid over the flat one:

| figure | lesson | what the third dimension shows |
|---|---|---|
| `BoardStack.astro` | Read a real board | the real KiCad layers as a solid board with its parts on; vias stretch as it comes apart |
| `CellLayout.astro` | Inside a standard cell | which layer sits on which, and where charge goes when the input flips |
| `MaskSteps.astro` | From Verilog to a chip you can hold | the same inverter, printed one mask at a time |
| `Transistor.astro` | From transistor to gate | the channel forming under the gate as its voltage passes the threshold |
| `KMap.astro` | Karnaugh maps | the map rolled into a ring, so opposite edges touch and a loop round the corners is one patch |

The roadmaps page has one too: `RoadClimb.astro` shows the picked role as a climb, one floating step per stage, each with a small working model of what that stage teaches. The last step holds what you'd make. A signal rides the wires up, and each model does its job when the signal gets there, or when you point at it. Picking a step takes you to its stage in the list. The rim and wires are green for stages you've finished and gold for the one up next, and each lamp has the colour of what you've earned in that unit, all read from the list below. Which model stands where is in `src/data/climb.js`: a new role or stage needs a line there, and a test says so if it's missing. `climb.js` builds it, `steps.js` has the geometry, and the models are in `models.js` (shared with the [course icons](art.md)) and `props.js`. Without a GPU you get the same steps with pictures of the models. On a phone it zigzags upwards, and only appears if it can be 3D.

Use 3D only where depth is part of the idea. If the flat drawing already says it, leave it flat.

## How it fits together

- `src/components/Stage3D.astro` holds the flat drawing in its slot. The 3D view lies exactly on top, so nothing on the page moves when it arrives.
- `src/lib/figures3d/mount.js`: `mount3d(host, () => import('./thing.js'), { onReady })` checks for a GPU, waits until the figure is near the screen, loads it, and swaps it in. If anything fails, the drawing stays. The buttons and words belong to the lesson component and drive both versions.
- `src/lib/figures3d/stage.js`: renderer, light, camera, part names, turning by drag or arrow keys. It draws only while something moves and the figure is on screen.
- One file per model: `board.js`, `cell.js`, `transistor.js`, `kmap.js`. Each exports `build(stage)` and returns `{ group, view, labels, update }` plus its own controls.
- `orbit.js`, `torus.js`, `mosfet.js`: plain math, tested in `tests/figures3d/`.
- `src/data/inverter-cell.js`: the inverter's rectangles. The flat and 3D drawings are both made from it.

Colours and a few shapes come from the home page dive (`src/lib/dive/kit.js`), and so do the textures and the light (`surface.js`, see [dive.md](dive.md#materials)). `matte()` and `metal()` in `parts.js` take a `grain`.

## When you get the flat drawing

No WebGL 2, only a software renderer, data saver on, a failed load, or a lost GPU. `?3d=on` skips the check and `?3d=off` forces the drawing. The Karnaugh map only offers **Roll it up** when it can do it. With reduced motion the figures still turn, but changes are instant and charge holds still.

## What's simplified

The transistor also shows the block's own charge (holes in p-type silicon). The gate pushes it away first, and the channel forms after that. The number of dots is chosen to be readable, not a density.

Heights are stretched in all of them, and copper, mask and ink are drawn thicker than life. The transistor uses one number: no channel until the gate is a threshold ($V_t$ = 0.5 V) past the source, then charge grows in proportion. Leakage below the threshold is left out, and the figure says so. The six masks are a cut-down run: real processes use many more, and factories differ in the order of the first few.
