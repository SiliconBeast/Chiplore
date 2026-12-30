# Running designs on real FPGA boards

`/board/` takes a student's Verilog (from the Lab, a solved problem, or typed in) and turns it into a bitstream for a real board, in the browser. `/board/load/` then loads that bitstream over USB. Nothing is uploaded.

Supported boards:

| board | FPGA | clock | bitstream | why this one |
|---|---|---|---|---|
| iCEBreaker (1BitSquared) | Lattice iCE40UP5K | 12 MHz | `chiplore.bin`, 104,090 bytes | the classic open-toolchain teaching board; 7 LEDs, 4 buttons |
| Tang Nano 9K (Sipeed) | Gowin GW1NR-9C | 27 MHz | `chiplore.fs`, about 2 MB of text | cheap and easy to buy; 6 LEDs, 2 buttons |

Pins come from the boards' own published schematics and constraint files ([iCEBreaker](https://github.com/icebreaker-fpga/icebreaker), [Tang Nano 9K](https://wiki.sipeed.com/hardware/en/tang/Tang-Nano-9K/Nano-9K.html)). They live in `src/fpga/boards.js`; the constraint files Chiplore writes are generated, not copied.

## The flow

```
your Verilog ──► check ──► synthesize ──► place & route ──► pack ──► load
                 Yosys     Yosys          nextpnr           icepack     openFPGALoader
                 (ports)   synth_ice40 /  (ice40 or         or          over WebUSB,
                           synth_gowin    himbaechel-gowin) gowin_pack  in its own tab
```

| file | what it does |
|---|---|
| `src/fpga/boards.js` | board definitions: device flags, clock, every LED, button and serial pin, which ones are active-low |
| `src/fpga/wrap.js` | `autoMap()` guesses pins from port names; `makeWrapper()` writes the board top and the `.pcf` / `.cst` |
| `src/fpga/build.js` | `buildForBoard()`: the four stages, with a plain-language `detail` per stage for the page |
| `src/fpga/engines.js`, `fpga.worker.js` | runs nextpnr / icepack / gowin_pack in a Web Worker (in-process under Node for tests) |
| `src/fpga/flash.js` | WebUSB loading with openFPGALoader, cross-origin isolation, error advice |
| `src/fpga/script.js` | the downloadable `build-<board>.sh` that does the same build with OSS CAD Suite |
| `src/fpga/handoff.js` | `sendToBoard()` from other pages; the IndexedDB hand-over of the built bitstream to the loader tab |
| `src/pages/board/index.astro`, `load.astro` | the two pages |

Synthesis uses the site's one Yosys (`runYosys` from `src/sim/index.js`). There is no second Yosys loader.

### The wrapper

The student's module is never edited. `makeWrapper()` writes `chiplore_board.v`, a top module that owns every physical pin and instantiates theirs. It:

- inverts active-low pins, so in the student's design 1 always means "LED on" and "button pressed";
- puts every button and serial input through a two-flop synchronizer (the one from the synchronizer lesson);
- makes the student's clock: the board crystal, a divided clock (460,800, 10 or 2 ticks a second), or one tick per debounced button press;
- offers a power-on reset (high for 8 ticks) for reset ports, inverted automatically for `_n` names;
- puts outputs called `gpio`, `hdr`, `header` or `pmod` on four header pins: PMOD 1A pins 1 to 4 on the iCEBreaker, pins 25 to 28 on the Tang Nano 9K. Unused header pins are left alone;
- drives every unused LED off.

The 460,800 Hz clock is there for serial: 8 ticks a bit is 57600 baud, within 1% on both boards.

The divided and button clocks are clocks made from logic. That is fine for watching LEDs and the page says so; it is not how a real design should be clocked, and the FPGA course will cover clock enables.

## Sending a design from another page

```js
import { sendToBoard } from '../fpga/handoff.js';
sendToBoard({ files: { 'edge_detect.v': code }, top: 'edge_detect', title: 'Rising-edge detector', from: location.pathname, clock: 'hz10' });
```

The Lab offers it for any chip on the bench; problem pages offer it in the debrief after a solve. Capstones offer it once the last stage passes ([capstones.md](capstones.md#running-a-capstone-on-a-real-board)). A design can have several files: pass them all in `files`, and the page shows a tab for each. `about` is a line or two on what to expect from the board, shown above the code.

## Engines and sizes

All self-hosted under `public/engines/` by `scripts/copy-engines.mjs`, downloaded on the first Build only, no CDN:

| engine | package | licence | shipped |
|---|---|---|---|
| nextpnr-ice40 + icepack | `@yowasp/nextpnr-ice40` | ISC (nextpnr, IceStorm) | 71 MB: chip database for the UP5K only, trimmed from 230 MB |
| nextpnr-himbaechel-gowin + gowin_pack | `@yowasp/nextpnr-himbaechel-gowin` | ISC (nextpnr), MIT (Apycula) | 22 MB: GW1N-9C database only, trimmed from 160 MB |
| numpy, msgspec, micropip wheels | `vendor/pyodide-wheels/` | BSD-3 / BSD-3 / MPL-2.0 | 3.2 MB, see `SOURCE.md` |
| openFPGALoader | `@yowasp/openfpgaloader` | Apache-2.0 (openFPGALoader), ISC (YoWASP port) | 8 MB |

No GPL code is bundled. The build script only links to OSS CAD Suite.

`copy-engines.mjs` patches three things and fails loudly if upstream changes the code it patches:

1. Each nextpnr bundle's resource loader, to fetch one trimmed tarball instead of the split originals.
2. openFPGALoader's pthread `new Worker(...)`, to start from a blob that imports the real file (see below).
3. Wheel checksums are compared with `node_modules/pyodide/pyodide-lock.json`. After a Pyodide upgrade, refresh the wheels as `vendor/pyodide-wheels/SOURCE.md` says.

`gowin_pack` is Python. It runs in the Pyodide the cocotb course already serves (`public/pyodide/`). `withLocalWheels()` in `engines.js` loads numpy and msgspec from our server and installs Apycula with `deps=False`, so nothing reaches PyPI. Apycula's optional `fastcrc` isn't built for Pyodide; it falls back to a pure-Python CRC and prints a warning, which is harmless.

To add a board on an existing family, add it to `boards.js` and, if it uses a different chip, keep that chip's database in the `keep` filter in `copy-engines.mjs`.

## Why loading happens in its own tab

openFPGALoader is compiled with threads, so it needs `SharedArrayBuffer`, which a page only gets when it is cross-origin isolated (COOP + COEP headers). GitHub Pages can't send headers, so `public/board/load/isolate-sw.js`, a service worker scoped to `/board/load/`, adds them. The page reloads itself once the first time.

It is a separate page because isolation is per page and blocks any worker script that comes back without the headers. Yosys and nextpnr workers are served from `/_astro/`, outside that scope, so they could not run on an isolated build page. The loader page runs no workers of its own, and openFPGALoader's thread workers start from blob URLs, which inherit the page's policy.

Offline (docs/offline.md): the board tools are their own `fpga` cache group in `scripts/offline.mjs`, saved on first build or from `/offline/`. `/board/load/` keeps its own, more specific service worker, so that one page is not served offline.

## What we could not test here

The cloud test machine has no USB. The build is tested end to end (unit tests build both boards in Node; `e2e/board.spec.js` builds both in Chromium and checks the loader tab is isolated and ready), and the wrapper is simulated with Chiplore's simulator. The loader page has been run in Chromium without a board: openFPGALoader starts, accepts the board name, and stops at "unable to open ftdi device". It knows the iCEBreaker only as `ice40_generic`, so `loader.board` in `boards.js` is that name, and a test looks both boards' names up in the shipped engine. The USB load itself still needs a first run on a real iCEBreaker and Tang Nano 9K. Known rough edges on real machines, which `explainFlashError()` turns into advice:

- Linux: the `ftdi_sio` kernel driver holds the FTDI interface; `sudo rmmod ftdi_sio` or a udev rule.
- Windows: WebUSB needs the WinUSB driver on interface 0 (Zadig).
- Firefox and Safari have no WebUSB: the page offers the bitstream and build script instead.

## Tests

- After a build the page draws the chip with the design on it ("Where it landed"), from nextpnr's `--write` and `--report` files; see [fpga-course.md](fpga-course.md).
- `tests/fpga/board.test.js`: pin guessing, wrapper errors, the wrapper simulated (active-low inversion, synchronizer delay, power-on reset), build script, tar trimming, report parsing, and a real build for each board.
- `e2e/board.spec.js`: both boards build in the browser with the shipped engines; the loader tab opens isolated; a bad pin map is refused; a chip on the Lab's bench hands its code over.
