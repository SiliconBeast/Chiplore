# Follow the electron

`/electron/` runs `a + b` on the course's pipelined CPU and zooms from the code to the transistors that work it out, without
leaving the page. Every level shows the same moment of the same run.

| Level | What you see |
|---|---|
| Code | the machine code in memory, the add framed |
| CPU | all 11,240 gates of the chip, and which instruction is in which stage |
| Adder | the 288 gates of `+`, with a, b, carry and sum |
| One bit | one column, nine NANDs |
| One gate | the NAND that makes the sum bit: four transistors |
| Transistors | its two NMOS in a row, cut open |

## Where the values come from

Nothing on the page is scripted. The steps are:

1. **Synthesis.** `synth.js` gives the CPU's Verilog to Yosys and gets NAND, NOR, NOT, MUX and flip-flops back. The adder keeps
   its own module and maps to the nine-NAND full adder (`ADDER_MAP`), so its columns can be found again.
2. **The run.** `cpu.js` simulates every gate. A gate takes one step. The clock period is the longest path (93 steps) plus 2.
   The result is a trace: every value of every net, with the step it changed.
3. **Layout.** `place.js` puts the gates in rows, near what they connect to, with the adder as a block of its own.

The reference CPU goes through 1 and 3 when the site is built (`src/pages/riscv/gates.json.js`, about 240 KB before
compression). If you've passed the pipelined CPU capstone, "Run it on the CPU I built" does all three in the browser
with your code. That downloads Yosys, so it only happens when asked.

## Drawing

Everything on screen is worked out from two numbers: the zoom (0 to 5) and the time in steps. Nothing is kept from the
frame before, so the time bar runs backwards as well as forwards. Scrolling sets the zoom, the bar sets the time.

- `path.js`: where each level sits, the camera, which bit to follow, and which stretch of time each level plays.
- `program.js`, `chip.js`, `adder.js`, `nand.js`: the levels. `route.js` wires a column.
- `live.js`: a value travelling along a wire, and thousands of gates in one draw call.
- `bench.js`: gates you drive yourself.
- `story.js`: the words. They're written from the trace, so they fit any a and b, and any CPU.
- `scene.js` puts it together. `src/scripts/electron.js` is the page's behaviour.

The camera math is shared with the home page dive (`src/lib/dive/rig.js`, see [dive.md](dive.md)).

The bit it follows by default is one whose sum falls from 1 to 0 during the add, because then there is current to see in
the NMOS.

## Things to do

- **Adder:** type an add that settles as late as you can. The words say what c would be if the clock ticked at this moment.
  The worst case is 75 steps (`SLOWEST` in `path.js`), when the carry walks through every column.
- **One bit:** flip a, b or the carry, and watch it go through the nine gates.
- **One gate and Transistors:** set the two inputs.

While someone drives, the run is held still at the end of the add's Execute clock, and `bench.js` stands in for the trace. It has the same
functions, so the pictures don't know the difference. "Back to 25 + 17" puts the run back.

## Motion

These rules keep it smooth. Each one fixes something that made the first version stutter.

- **Time never runs far backwards.** Gates flash when they change, so rewinding a clock makes the whole chip strobe. On the
  tour every level carries on where the one above it stopped (`windowOf`), and elsewhere a jump of more than 4 steps is a cut.
- **Time stands still while the camera flies.** The one exception is the way back out at the end.
- **A hop takes as long as it looks.** Chip to adder magnifies 11 times, gate to transistors 1.5 times. `HOPS` weighs
  them, for flights and for scrolling.
- **The camera leads, the page follows.** A flight moves the camera directly and sets the scroll position once it lands. If you scroll and
  stop between two levels, it flies on to the next one.
- **Words don't move.** Sentences that change keep room for their longest version, and words fade out during a flight.
- **Nothing is loaded mid-flight.** Every level is drawn once before the curtain goes up.
- **Shadows are drawn only when something moved**, and only the gates the light reaches are drawn at all.
- **A new canvas size is drawn at once**, because resizing empties the canvas. On a slow machine the picture gets fewer pixels, unless that
  doesn't help.

## What is simplified

- Every gate takes the same time. Wires take none.
- It's a ripple-carry adder. A real CPU would use a faster one.
- The register file is flip-flops, and the memories aren't drawn.
- The layout uses sizes like those of an open 130 nm process, but it's a drawing. The wires between the gates outside the
  adder are left out, and heights are stretched.

## Without 3D

With no GPU, with data saver on, or in a short window, the page shows six pictures of 25 + 17 (`public/electron/`) with the same
words. After changing a level, make them again with `npm run electron:stills` and commit them.

`?3d=on` and `?3d=off` force either one. With reduced motion the levels cut instead of flying, and nothing plays by itself.

## Tests

`tests/electron/` checks the gates against the pipeline model, on every program and every clock. `e2e/electron.spec.js`
drives the page: the pictures, the whole ride down, your own numbers, reduced motion and your own CPU. It draws in software,
so it's slow. The page hasn't been measured on a phone's GPU yet.
