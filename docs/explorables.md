# Explorables

Interactive figures that teach by letting you break things. They live in
`src/components/explorables/` and drop into any MDX lesson. The timing ones are also on one page at
[`/explorables/`](../src/pages/explorables.astro).

| Component | Use it in a lesson | What the learner finds out |
| --- | --- | --- |
| `SetupHold.astro` | `<SetupHold />` | Data that changes inside the setup/hold window gives a late or random answer. "Clock it 20 times" shows the same input disagreeing with itself. |
| `MetaResolve.astro` | `<MetaResolve />` | Metastable flip-flops resolve exponentially: the survivors fall on a straight line on a log plot, and its slope is τ. |
| `SyncMTBF.astro` | `<SyncMTBF />` | Why the two-flop synchronizer exists. One extra flop moves the failure time from seconds to longer than the universe. |
| `GrayCrossing.astro` | `<GrayCrossing />` | A multi-bit value sampled mid-change reads as a number nobody sent. Gray code makes every step flip one bit, so it can't. |
| `TimingPath.astro` | `<TimingPath />` | Setup and hold slack on a timeline and as an STA report, in the layout OpenSTA prints. |
| `TimingPath.astro` | `<TimingPath focus="skew" />` | Same figure, opened on clock skew: a late capture clock helps setup and breaks hold. |
| `Pipeline.astro` | `<Pipeline />` | Registers raise the clock and the latency at once; unbalanced stages waste time; overhead caps the gain. |
| `FlopSpice.astro` | `<FlopSpice />` | A 20-transistor flip-flop in ngspice. Clock-to-q against data arrival, the 10% push-out setup time, the knife edge, negative hold. Supply presets. |
| `LatchSpice.astro` | `<LatchSpice />` | Cross-coupled inverters released µV off balance. log(gap) is a straight line with slope 1/τ; smaller starts run parallel. τ = C/g_m, so load and supply change it. |
| `RingSpice.astro` | `<RingSpice />` | Driver, bond wire and pin as an RLC. Dashed formula vs ngspice; red circles mark extra rising edges (double clocking). Series R, L and edge rate. |
| `CrosstalkSpice.astro` | `<CrosstalkSpice />` | Two coupled traces as a ladder in ngspice. Near-end vs far-end crosstalk against spacing, length, edge rate, and outer layer vs between planes. |
| `ByteReader.astro` | `<ByteReader />` | Eight bits as jumps along a number line. Switch between unsigned and signed and the answer moves by 256 while no bit changes; flip and add 1 negates; adding 1 at the top wraps. Digital logic unit 1. |
| `GateSwitches.astro` | `<GateSwitches gate="nand" />` | An inverter, NAND and NOR as switches. Which transistors close, which rail the output reaches, and why a NOR rises slowly. Digital logic unit 1. |
| `KMap.astro` | `<KMap />` | An editable four-variable Karnaugh map with don't-cares. The loops and the expression are the exact minimum; pick a term to see which letters cancel. Digital logic unit 1. |
| `MuxInside.astro` | `<MuxInside />` | A 4-to-1 mux is a decoder, four ANDs and an OR. Changes on unselected inputs stop at their gate. Digital logic unit 1. |
| `TwoLatches.astro` | `<TwoLatches />` | One latch against two back to back. Scrub time, redraw d, and see why only the pair acts on the edge. Digital logic unit 2. |
| `FourFlops.astro` | `<FourFlops />` | The same four flip-flops as a register, a shift register and a counter. Only the wiring into d changes. Digital logic unit 2. |
| `TraceBack.astro` | `<TraceBack />` | A failing test walked back to its bug, one signal and one clock at a time. Registers hold a mistake; right inputs with a wrong output is the bug. Verification unit 9. |
| `CpuBench.astro` | `<CpuBench />` | Our single-cycle RISC-V CPU, running a program a clock at a time, with every value on the datapath. Programs can be edited. Computer architecture unit 1; see [cpu-course.md](cpu-course.md). |
| `InstructionBits.astro` | `<InstructionBits />` | An instruction's 32 bits, coloured by field, with a wire from each immediate bit to where it lands. Computer architecture unit 1. |
| `ClockBudget.astro` | `<ClockBudget />` | How much of the clock each kind of instruction uses, with sliders for the memory and the ALU. The slowest one sets the clock. Computer architecture unit 1. |
| `StageBudget.astro` | `<StageBudget />` | The same delays cut into five stages. The slowest stage and one register set the clock. Computer architecture unit 2. |
| `PipeBench.astro` | `<PipeBench program="chain" compare />` | A program on the pipelined CPU: instructions down, clocks across, with forwarding, waits and thrown-away instructions. `compare` adds a switch that turns forwarding off. |
| `BranchGuess.astro` | `<BranchGuess />` | Four branch predictors on the branches our programs really run, or on a pattern the learner types. |
| `WalkView.astro` | `<WalkView />` | 64 numbers added up along the rows or down the columns, with 1, 2, 4 or 8 words fetched at a time. Computer architecture unit 3. |
| `CacheBench.astro` | `<CacheBench program="pair" ways policy prompt="..." />` | A program and its cache, one load or store at a time. `ways` adds a menu for two ways, `policy` one for write-back. |
| `HandshakeView.astro` | `<HandshakeView />` | Six letters over a valid/ready pair, with a menu for how each side behaves. Computer architecture unit 4. |
| `BusView.astro` | `<BusView bus="apb" prompt="..." />` | Transfers signal by signal: `apb` with a device as slow as you like, `axi` with four words read three ways, and a store. |
| `SocBench.astro` | `<SocBench program="ticks" prompt="..." />` | A program that gets interrupted, one instruction or interrupt at a time. |
| `CBench.astro` | `<CBench program="total" level={2} prompt="..." />` | A C program beside the instructions gcc made of it, with the registers and the stack. Computer architecture unit 5. |
| `ByteLanes.astro` | `<ByteLanes op="lb" prompt="..." />` | Bytes on their way between a register and a word of memory. Computer architecture unit 5. |
| `MandelC.astro` | `<MandelC prompt="..." />` | Eight million clocks of compiled C in a worker, and where they went. Computer architecture unit 5. |
| `WideBench.astro` | `<WideBench program="sort" cpu="two" knobs="guess slow rename" on="guess" prompt="..." />` | A program on a CPU that starts one, two or four instructions per clock, in order or not. `knobs` picks the switches, `on` and `off` how they start. Computer architecture unit 6. |
| `RenameView.astro` | `<RenameView program="reuse" />` | Register renaming, one instruction at a time, with the table of names. |
| `WidthLimits.astro` | `<WidthLimits />` | Instructions per clock against width, for four programs. Worked out at build time. |
| `fpga/LutLab.astro` | `<LutLab />` | 16 stored bits and four inputs that pick one. Any function costs the same. FPGA unit 1; see [fpga-course.md](fpga-course.md). |
| `fpga/ChipView.astro` | `<ChipView />` | Three real designs on an iCE40UP5K, where nextpnr put them: tiles, cells, wires, the slowest path. |
| `fpga/BuildWalk.astro` | `<BuildWalk />` | One signal from Verilog to cells, to a place, to its own stored bits, to its share of the delay. |
| `fpga/VirtualBoard.astro` | `<VirtualBoard />` | A drawn iCEBreaker or Tang Nano 9K that runs the learner's Verilog behind the learner's pin file. |
| `fpga/LateClock.astro` | `<LateClock />` | A copy on a home-made clock reads numbers the counter never held. With an enable it can't. |
| `fpga/SerialFrame.astro` | `<SerialFrame />` | One letter on a wire, and where a receiver looks. Speed the sender up and the looks slide into the wrong bits. |
| `fpga/SerialTerminal.astro` | `<SerialTerminal />` | A terminal wired to the learner's rx and tx, at three speeds. |
| `fpga/Beam.astro` | `<Beam />` | A whole frame to scale, blanking and all. Drag the beam and read both syncs. |
| `fpga/Screen.astro` | `<Screen />` | A monitor that works out the picture from the learner's hsync, vsync and rgb. |

Import with a relative path from the lesson, for example
`import SetupHold from '../../../components/explorables/SetupHold.astro';`.
Every component works with no props and can appear more than once on a page.

Placeholder ids used by the theory lessons map like this: `setup-hold-window` → `SetupHold`,
`critical-path` → `TimingPath`, `clock-skew` → `TimingPath focus="skew"`,
`metastability-resolve` → `MetaResolve`, `two-flop-sync` → `SyncMTBF`.

## Design rules they follow

These come from the platform brief and apply to any new explorable.

- **Motion teaches or it doesn't happen.** Things move along wires: the change front on
  each bus wire, tokens through pipeline stages, the clock edge down the clock tree, the
  MTBF dot along a log-time wire. No decorative loops.
- **Colour carries meaning only.** Green = captured / met. Amber = the danger window or the
  stage that sets the clock. Red = broken. Blue = a measurement. Everything else is grey.
- **Rows and hairlines.** Controls are rows with a label, a native range and a Doto readout.
  No boxes, no tinted callouts. The narration line uses the 2px coloured rule.
- **Motion tokens** from `global.css` (`fast 120 / base 240 / morph 450 / slow 600 ms`,
  `signal 1.2 s`, ease `cubic-bezier(.2,.8,.2,1)`), exported as `MS` and `ease` in the kit.
- **No Lottie, no Rive, no libraries.** Plain SVG and a few hundred lines of script each.
- **Reduced motion.** Under `prefers-reduced-motion: reduce`, nothing animates: bursts
  draw at once, sweeps jump to the end, the pipeline shows a still snapshot.
- **Accessible.** Every draggable handle drives a native `<input type="range">`, so keyboard
  and screen readers get the same control. The narration line is `aria-live="polite"` and
  also labels the figure. Pipeline gaps are focusable buttons with `aria-pressed`.
- **The narration is the lesson.** Each figure has a line under it that says what the
  current state means, in plain words, and nudges toward the next thing to try.
- **Phones.** Below 640 px the figure scrolls sideways at a readable size rather than
  shrinking its labels to 6 px.

## The kit

`src/lib/explorables/kit.js`, shared by every figure:

- `el(tag, attrs, parent)`, `pts(points)` — build SVG.
- `dragToRange(svg, handle, range, toValue)` — a pointer drag on an SVG handle sets a range
  input, which stays the single source of truth.
- `frames(root, tick)` — a rAF loop that sleeps when the figure is off screen.
- `tween(ms, set, done)` — one eased animation; instant under reduced motion.
- `still()`, `MS`, `ease`, `clamp`, `lerp`, `rng(seed)`, `humanTime(seconds)`.

`src/components/explorables/xp.css` holds the frame: `.xp`, `.xp-ctrl`, `.xp-stats`,
`.xp-seg`, `.xp-say`, `.xp-report`, plus SVG classes `.wire .sig .edge .meas .good .warn .bad .handle`.

## Models and their honesty

The numbers are chosen to teach, not to match a datasheet. What each one assumes:

- **SetupHold.** tsu 1.2, th 0.6, clk→q 0.8 ns (props). Inside the window the output
  starts near ½ with a head start that shrinks toward the window's middle, plus noise, and
  grows as e^(t/τ) with τ = 0.32 ns. Real windows are tens of picoseconds.
- **MetaResolve.** Each capture gets a uniform random head start in (−½, ½). That makes the
  fraction still undecided after t exactly e^(−t/τ), which is the textbook result
  (Ginosar 2011) and what measurements show.
- **SyncMTBF.** MTBF = e^(t_r/τ) / (T_w · f_clk · f_data), T_w = 30 ps. Settling time
  t_r: one flop = 15% of the period (logic eats the rest); N flops = (N−1)·(T − 60 ps).
- **GrayCrossing.** Fixed per-bit delays of 0.62, 1.18, 0.35, 0.90 ns. It shows skew
  between bits, not metastability, which is the point: a synchronizer per bit doesn't fix it.
- **TimingPath.** clk→q 0.25, setup 0.15, hold 0.08, fastest path 0.20 ns; ideal clock
  except for the skew you add. The report mirrors OpenSTA's `report_checks` layout.
- **Pipeline.** Eight blocks totalling 11.4 ns; 0.40 ns per register. "Place them evenly"
  brute-forces the best positions for the current register count.
- **GateSwitches.** Transistors are perfect switches (`src/lib/explorables/cmos.js`). No resistance,
  leakage or threshold drop; the lesson text covers those.
- **KMap.** Exact two-level minimum by search (`src/lib/explorables/kmap.js`): fewest terms, then
  fewest letters. Where several answers tie, it shows one.
- **TwoLatches.** Zero delay, 16 steps, four per clock. A d that changes in the same step as the
  rising edge is too late for that edge.

## Adding one

1. Copy the smallest existing component as a start (`GrayCrossing.astro` is a good one).
2. Wrap it in `<figure class="xp" data-yourname>` with a caption row, a one-line prompt
   that asks a question, the SVG, controls, readouts and an `xp-say` line.
3. Put state in range inputs or `aria-pressed` buttons; render everything from that state.
4. Write the narration for every state the learner can reach. Say what happened and why,
   then what to try. Write like you'd explain it at a whiteboard: short sentences, no
   "Let's dive in", no "crucial", no exclamation marks.
5. Check: keyboard only, reduced motion, 390 px wide, no console errors.
6. Add it to the table above, and to `src/pages/explorables.astro` if it's about timing.
7. Put any logic worth testing in `src/lib/explorables/` as plain functions and test it in `tests/explorables/`.

## Ideas for the next ones

- **Pulse across clocks:** a one-cycle pulse from a fast domain vanishes in a slow one;
  fix it with a toggle + synchronizer + edge detect.
- **Async FIFO:** read and write pointers in Gray code, full/empty flags, what happens when
  they are compared too early.
- **Clock jitter and the eye:** pile up edges to make an eye diagram (ties into mastery).
- **Retiming:** drag logic across a register and watch both stages' delays change.
- **Hold fixing:** insert delay buffers on a short path until hold passes without breaking setup.
- **PVT corners:** one path, slow/typical/fast corners, and why sign-off checks all of them.
- **Reset synchronizer:** asynchronous assert, synchronous de-assert.

See [`timing-resources.md`](timing-resources.md) for the reading behind all of these.

## The SPICE explorables

`FlopSpice`, `LatchSpice`, `RingSpice` and `CrosstalkSpice` run real transient simulations in
ngspice (WebAssembly, in a worker, via `src/lib/engines/spice.js`). Details, the netlists and how
their numbers are checked are in [analog.md](analog.md).
