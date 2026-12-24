# The home page dive

The hero on the home page is one 3D scene. Scroll, and the camera flies from a whole development board into its chip, onto the die, down to rows of standard cells, and stops at one inverter that has been sliced open. Nothing is swapped on the way: the chip on the board already has the die in it, and the die's logic block already has that inverter in it, at true scale.

| level | what's modelled | size |
|---|---|---|
| Board | 66 × 40 mm dev board: traces, USB-C, crystal, button, header, passives, LEDs that follow their net | 1 unit = 10 mm |
| Package | 12 mm plastic body, 48 pins, copper frame, bond wires; the plastic is cut away as you arrive | 2 mm |
| Die | 3 mm die: SRAM, ROM, ADC, PLL, I/O, pad ring | 0.5 mm |
| Cells | rows 2.72 µm tall, as in the open SkyWater 130 nm library, with two layers of routing above | 4 µm |
| Transistor | one inverter, 1.38 × 2.72 µm, 0.15 µm gate, cut through the NMOS | 0.4 µm |

It is a teaching drawing, not a layout you could tape out: heights are stretched so you can see between the layers, and the cells are generated, not copied from a library.

## Files

- `src/components/Dive.astro`: the section, its captions and controls, and the link between scroll and zoom.
- `src/lib/dive/scene.js`: renderer, lights, the frame loop, part names. Loaded with a dynamic `import()`, so three.js never blocks the page.
- `src/lib/dive/rig.js`: the camera path. Plain math, tested in `tests/dive/`. Its functions take an optional list of levels, so
  Follow the electron ([electron.md](electron.md)) flies along its own path with the same math.
- `src/lib/dive/nets.js`: the signals on the wires.
- `src/lib/dive/kit.js`: palette, materials, wires, boxes.
- `surface.js`: what things are made of (textures) and what they reflect. Every 3D scene on the site uses it.
- `section.js`: a transistor sliced open, shared with Follow the electron.
- `board.js`, `package.js`, `die.js`, `cells.js`, `inverter.js`: one builder per level. Everything is made in code. There are no model files or textures to download.

## How the scale works

The trip covers four and a half powers of ten, too much for the GPU's 32-bit numbers in one coordinate system. So each level is modelled in its own units, and every frame `placeLevels()` rescales the world so that the camera is always 10 units from what it's looking at. To add a level, add it to `LEVELS` (its scale, its place in the level above, its resting camera) and give `scene.js` a builder and a range in `SHOWN`.

## Materials

`material({ color, grain: ['mould', { size: 2, bump: 1, rough: 0.3, shade: 0.25 }] })` gives a part a surface. `size` is how much of the model one tile covers. The kinds are `mould` (black epoxy), `brushed`, `plated`, `film` (crystals in metal and polysilicon), `weave` (bare board), `coat` (solder mask), `polished` and `ceramic`.

- Each kind is one 256-pixel tile, worked out in the browser the first time it's needed. It holds height, roughness and shade, so a surface costs one texture read per pixel.
- It's laid on from the side a face points to, so shapes need no UVs. That suits boxes and wires. On a ball you'd see the seams.
- The bumps fade out when they'd be smaller than a pixel, and when you're so close they'd be a blur.
- Keep `bump` near 1. Much more and metal looks like cracked rock.

What's true to life: copper runs under the solder mask, so traces are green and only pads are bare. The lead frame is copper with silver-plated tips. Pads on the die are aluminium, and gold wire lands on them as a ball. A transistor has spacers, shallow extensions under them, silicide, and trenches of glass beside it. Die colours vary by block because real ones come from thin glass over different patterns.

What isn't, and the page says so: metals and polysilicon are all silvery, and the tints (`LAYER` in `kit.js`) are layout colours toned down. The glass between the layers is left out. Heights aren't to scale: in SkyWater's 130 nm process the first wiring layer starts 0.94 µm up, and here it's 0.44 µm. The gate oxide and plug liners are thicker than life.

## Signals

Green means 1. When a net changes, the new value travels along the wire as an edge, and the shader works out from the time and the distance along the wire which side of the edge each point is on. Until something real drives them, the nets flip at random, which is only decoration.

Real values go in the same way:

```js
const dive = window.chiploreDive;       // what createDive() returned
dive.nets('board');                     // ['io0', 'io1', ..., 'usb0', ..., 'led2', 'mem0', ...]
dive.drive('board', { io0: 1, led2: 0 }); // edges leave the chip now; made-up traffic on this level stops
dive.drive('inverter', { a: 1 });       // the output follows by itself
dive.setZoom(2.5);
```

On the home page the scroll position also sets the zoom, so `setZoom` lasts until the next scroll. A page of its own that calls `createDive()` has the zoom to itself.

At the inverter, charge is drawn only while the output is changing. That's true of the real thing, apart from leakage, and it's why CMOS won.

## When it doesn't run

| situation | what you get |
|---|---|
| no JavaScript, no WebGL 2, or only a software renderer | the flat drawing (`Zoom.astro`) |
| data saver on, or a window under 520 px tall | the flat drawing |
| the scene fails to load, or the browser takes the GPU away | the flat drawing comes back |
| reduced motion | the 3D scene, but levels cut instead of flying, nothing pins to the scroll, signals hold still |
| slow frames | resolution drops in steps, then shadows go |

`?dive=on` skips these checks, and `?dive=off` forces the flat drawing. The end-to-end tests use both, because CI has no GPU. The pause button stops the made-up signals, and the scene doesn't draw at all while it's off screen.
