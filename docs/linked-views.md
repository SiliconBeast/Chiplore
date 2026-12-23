# Linked views: code, waves, schematic

Every runnable Verilog block on Chiplore shows three views of one design, and they point at each other:

- **Hover a line of code** and the nets and cells it produced light up in the waves and the schematic.
- **Click a signal name in the waves** and its source lines get a green band in the editor, its wire turns green in the schematic, and every other row dims.
- **Hover or click a wire or cell in the schematic** for the same thing in reverse.
- **Drag across the waves** (or focus the plot and use the arrow keys) to move the time cursor. The value of every signal at that moment appears beside its name, schematic wires take their value (green 1, dim 0, red X), and a short pulse runs along each wire that just changed, from driver to load.

Escape clears the selection.

## Using it in a lesson

```mdx
import Verilog from '../../../components/sim/Verilog.astro';

<Verilog
  file="counter.v"
  code={`module counter(input clk, input rst, output reg [3:0] n);
  always @(posedge clk) if (rst) n <= 0; else n <= n + 1;
endmodule`}
  sim={{ reset: { name: 'rst', cycles: 1 }, cycles: 12 }}
  order={['clk', 'rst', 'n']}
  cursor={45}
/>
```

| prop | meaning |
|---|---|
| `code`, `file`, `top` | the design; `top` is found automatically if there's one module |
| `mode` | `rtl` (default, word-level cells), `opt`, or `synth` (gates) |
| `sim` | options for `simulate()`: `clock`, `reset`, `inputs`, `timed`, `cycles`, `period`, `probe` (see sim-runtime.md) |
| `order`, `labels`, `colors` | wave rows: which, what to call them, what colour |
| `cursor` | where the time cursor starts, in ns |
| `view` | which tab opens first: `waves` or `schematic` |

The design is compiled **at build time**, so the page ships its netlist and shows real waves and a real schematic straight away. The build fails if the code doesn't compile, so a broken example never reaches learners. Yosys (about 85 MB, cached after the first time) downloads only when the learner focuses the editor or presses Run.

Lesson-specific words go in the default slot and listen for results:

```js
root.addEventListener('sim:result', (e) => {
  const { ok, code, trace, netlist, diagnostics } = e.detail;
});
```

`src/components/TryIt.astro` does exactly this for the D flip-flop lesson.

## Pages that grade (Lab, problem bank)

Use `<Verilog manual variant="lab" extraTab={{ id: 'tests', label: 'Tests' }}>`, put the test list in `slot="pane"` and a Submit button in `slot="actions"`, then mount it yourself with a `decorate` hook:

```js
import { mountBench } from '../sim/ui/bench.js';
const api = mountBench(root, cfg, startNetlist, {
  decorate(trace) {
    // grade here, then add rows and mismatch brackets to the wave view
    return { trace: withExpectedRow, marks: [{ t0, t1 }], order, labels, colors };
  },
});
```

`decorate` can also return `from` and `to` (ns) to open on part of a long run. A second hook, `diagnostics(list, code)`, rewrites the build messages before they're shown.

Two more settings go in `cfg`: `radix` (`{ name: 'bin' | 'dec' | 'hex' }`), and `pickRows`, which makes a click in the plot select that row's signal as well as the time. The wave view itself (`api.waves`) has `setWindow(from, to)` to move along the run and `setTrail([{ name, t }])` to ring the moment each signal went wrong and join the rings in order. The debugging gym uses all of these ([debugging-gym.md](debugging-gym.md)).

`src/pages/lab.astro` is the worked example: the reference answer is compiled at build time (only its netlist ships), both designs run on the same stimulus, and the wave view shows "your pulse" against "expected" with red brackets where they differ.

## Pieces

| file | what it does |
|---|---|
| `src/sim/ui/link.js` | `Link`: selection, hover and time cursor shared by the views. Resolves anything (a net, bits, a cell, a source line) to the same `{ nets, bits, lines, cells }` using Yosys `src` attributes |
| `src/sim/ui/waves.js` | `WaveView`: pixel-space SVG, buses with values, X hatched in red, clock-edge hairlines, draw-in animation over 1.2 s (the `signal` motion token) |
| `src/sim/ui/schematic.js` | `buildGraph` (netlist → ELK graph) and `SchematicView`: gate symbols in the site's line style, wires coloured by value, pulses on change |
| `src/sim/ui/bench.js` | glue: editor, Run (Ctrl+Enter), diagnostics rows that jump to the line, tabs, VCD download |
| `src/components/sim/Verilog.astro` | markup, styles and build-time compile |

Layout is [ELK](https://eclipse.dev/elk/) (`elkjs`, EPL-2.0, used unmodified as a library), loaded only when a schematic is first shown.

## Design rules it follows

- Rows and hairlines, no boxes. Errors and warnings are rows with a 2px red or amber rule, never tinted panels.
- Colour carries meaning only: blue inputs, green outputs and 1s, red X and errors, purple operators, green flip-flops.
- Motion moves along wires: the pulse travels driver to load in 450 ms (`--morph`), waves draw left to right in 1.2 s. Both switch off under `prefers-reduced-motion`.
- Keyboard: every signal name is a button, the plot is a slider with arrow keys, errors are buttons that jump to their line.

## Surfer

[Surfer](https://surfer-project.org) is a full waveform viewer (zoom, search, many signals). It appears as a fourth tab, **Surfer**, next to Waves and Schematic, and shows the same run.

- `scripts/fetch-surfer.mjs` runs in the deploy workflow (and in PR CI) and copies Surfer's web build into `public/engines/surfer/`. It tries the pre-compiled `pages_build` artifact the Surfer README points to, then falls back to copying the files `app.surfer-project.org` serves.
- If the fetch fails, the site still builds; the tab stays hidden and "Download .vcd" remains.
- The bench loads Surfer in a same-origin iframe and sends `{ command: 'LoadUrl', url }` with a `blob:` URL of the run's VCD (Surfer's documented `postMessage` API, `surfer/assets/integration.js`).
- Licence: EUPL-1.2. Surfer stays a separate program in its own iframe and folder, with `LICENSE-EUPL-1.2.txt` and `SOURCE.md` (source link, fetch date, our changes) next to it. Our only changes to its `index.html`: the GoatCounter analytics script is removed, because Chiplore makes no third-party calls, and the setup hook tells the parent page when Surfer has loaded.
- Not run on `npm run dev`. To try it locally: `node scripts/fetch-surfer.mjs && npm run dev`.
