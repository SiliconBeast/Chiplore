# Chiplore curriculum

The full map of what Chiplore teaches, written from scratch for this project. Other sites were used only as a checklist of topics people expect to find; no structure, wording or examples were copied from them. Sources we actually lean on are in [resources.md](resources.md), and the voice rules are in [writing-lessons.md](writing-lessons.md).

## The spine

Every course hangs off one ladder. A lesson should be able to say which rung it stands on and which rung it explains from.

```
physics  →  transistor  →  gate  →  register  →  RTL  →  block  →  system  →  silicon
(charge)    (a switch)     (logic)  (memory)     (code)  (IP)     (SoC)       (bring-up)
```

Each lesson answers two questions before anything else:

1. **Why does this exist?** What problem was someone trying to solve?
2. **What breaks without it?** Show the failure first, then the fix.

And each core idea gets three layers, in this order:

| Layer | What it is | How it shows up |
| --- | --- | --- |
| Intuition | A picture or a thing to drag | Figure, `<Hook kind="explorable">`, a story |
| The rule | The exact statement, with maths when it helps | KaTeX, a truth table, a timing equation |
| In real silicon | How shipping chips and tools actually do it | `<InSilicon>`, with a cited source |

## Hooks for other parts of the site

Lessons leave named slots that other contributors fill:

- `<Hook kind="explorable" id="...">`: drag-to-learn figures (src/components/explorables/).
- `<Hook kind="sim" id="...">`: real HDL or SPICE runs (Yosys/DigitalJS, Verilator, ngspice WASM).
- `<Hook kind="problem" id="...">`: graded problems from the problem bank.

When the real component lands, replace the Hook line with it. The id stays the same.

Explorable ids already agreed: `setup-hold-window`, `critical-path`, `clock-skew`, `pipeline`, `metastability-resolve`, `two-flop-sync`, `gray-crossing`.

## Status key

- **live**: the lesson is on the site.
- **next**: being written now.
- blank: planned.

---

## 0. Foundations (folded into the first units of each course)

Short refreshers a learner can jump into from any course.

- Charge, current, voltage and why a wire is not instant (RC as the first model of delay)
- Ohm, Kirchhoff and the voltage divider
- Capacitors as buckets, the RC time constant $\tau = RC$
- Number systems: binary, hex, two's complement (live: digital-logic unit 1, "Binary numbers"); fixed point still to write
- Logarithms and decibels for engineers

## 1. Digital logic and Verilog (course `digital-logic`)

**Unit 1. Bits and gates**
1. What a logic gate really is — live
2. Binary numbers: place value, hex, two's complement — live
3. Truth tables and Boolean algebra — live
4. From transistor to gate: CMOS inverter, NAND, NOR, why NAND is cheap — live
5. Karnaugh maps and why tools do this for you now — live
6. Multiplexers, decoders, encoders — live
7. Practice: Two-way switch, a 2-to-1 multiplexer (from the problem bank) — live

**Unit 2. Flip-flops and clocks**
1. Clocks and edges — live
2. The D flip-flop — live
3. Practice: draw the waveform — live
4. Lab: rising-edge detector — live
5. Setup and hold, gently — live
6. Latches vs flip-flops, and how a flip-flop is two latches back to back — live
7. Registers, shift registers, counters — live

**Unit 3. State machines**
1. Your first state machine — live
2. Moore vs Mealy, and when the difference bites
3. State encoding: binary, one-hot, Gray
4. Lab: traffic light, then a UART receiver

**Unit 4. Verilog for design**
1. Modules, wires and regs — live
2. `always` blocks and what hardware they become
3. Blocking vs non-blocking: the one rule that saves you — live
4. Parameters, generate, and writing one module for many widths
5. Inferred latches: the bug synthesis hands you quietly (covered inside "Modules, wires and regs")

**Unit 5. Testbenches**
1. Your first testbench — live as the verification course's "What a testbench does" and "Your first cocotb test"
2. Self-checking tests and reference models
3. Reading waveforms like a debugger

**Unit 6. Arithmetic in hardware**
1. Adders: ripple, carry-lookahead, and why the carry chain is the critical path — live
2. Multipliers and shifters
3. Fixed point for DSP

**Unit 7. Your first FPGA**
1. Blink an LED on a real board — live, shared with the FPGA course
2. Pin constraints and clocks on a real board
3. UART transmitter

## The Verilog language (course `verilog`)

Eight units, from a first module to timing checks. Units 1 and 2 are live. The outline, the lab format and the simulator are in [verilog-course.md](verilog-course.md).

## 2. Timing and synthesis (course `timing`)

The course nobody else teaches properly for free. It goes all the way from "why is a gate slow" to reading a sign-off timing report.

**Unit 1. Why gates take time**
1. Why gates take time: RC delay from first principles — live
2. Fan-out, load and logical effort (sizing a path by hand) — live
3. Wires: why interconnect now dominates delay

**Unit 2. Static timing**
1. The timing equation: setup and hold as inequalities — live
2. Critical paths and slack
3. Clock skew and jitter: when they help, when they hurt
4. Pipelining: trading latency for clock speed — live
5. Reading a real OpenSTA report line by line — live
6. Timing constraints (SDC): telling the tool what you meant
7. False paths and multicycle paths, and how they hide real bugs

**Unit 3. Synthesis**
1. What synthesis does to your Verilog
2. Standard cells and the liberty file
3. Area, timing, power: the three-way trade

**Unit 4. Metastability and clock domains**
1. Metastability: the flip-flop that can't decide — live
2. The two-flop synchronizer and MTBF — live
3. Crossing a bus: handshakes, Gray codes and async FIFOs — live
4. CDC bugs that passed simulation (war stories)

**Unit 5. Resets**
1. Synchronous vs asynchronous reset, and reset synchronizers — live
3. Reset domain crossings

**Unit 6. The analog underneath** (transistor-level SPICE in the browser, ngspice WASM)
1. Where setup time comes from: a 20-transistor flip-flop swept in SPICE, the 10% push-out rule — live
2. Measuring τ in SPICE: cross-coupled inverters from a microvolt off balance, τ = C/g_m, why low voltage hurts — live
3. Ringing and crosstalk: package RLC ringing and double clocking, near-end vs far-end crosstalk — live

## 3. Computer architecture (course `computer-architecture`)

All six units are written. How the parts work is in [cpu-course.md](cpu-course.md).

**Unit 1.** A CPU in one clock: the fetch-execute loop, RISC-V instructions, a single-cycle RV32I core built in six stages
**Unit 2.** Five instructions at once: pipelining, hazards, forwarding, stalls, branch prediction, and the pipelined core built in five stages
**Unit 3.** Memory is far away: locality, a direct-mapped cache built in five stages, associativity, write policies
**Unit 4.** Talking to the rest of the chip: ready/valid, APB, AXI, traps and interrupts, and a small chip built in six stages
**Unit 5.** Running compiled code: calling convention, the stack, the rest of RV32I built in four stages, and compiled C on the learner's own core
**Unit 6.** More than one per clock: superscalar, renaming, the reorder buffer, and what they're worth on programs from earlier units

## 4. Verification (course `verification`)

The verification/cocotb thread owns unit 1 (testbench architecture, first cocotb test, UVM drawn out). Theory lessons here go in later units.

**Unit 1.** Why verification is most of the work (the cost of a respin)
**Unit 2.** Testbench structure: stimulus, checker, reference model
**Unit 3.** cocotb: tests in Python
**Unit 4.** SystemVerilog for verification: classes, randomization, constraints
**Unit 5.** Functional coverage: knowing when you're done
**Unit 6.** Assertions (SVA): properties that watch every cycle
**Unit 7.** UVM: agents, sequences, scoreboards, and when it's overkill
**Unit 8.** Formal verification: proofs instead of tests, with SymbiYosys
**Unit 9.** Debugging a failing regression

## 5. FPGA design (course `fpga`)

How the parts work is in [fpga-course.md](fpga-course.md).

**Unit 1.** Your design on a real board: lookup tables and cells, the build flow, pins, clock enables — live
**Unit 2.** Talking to the outside world: a UART, then video. The two capstones are there, the lessons aren't yet
**Unit 3.** A computer of your own: a soft CPU with peripherals. The capstone is there, the lesson isn't yet

Still to plan: block RAM, multipliers and PLLs; on-chip debugging.

## 6. Chip design (course `chip-design`)

Shared with the RTL-to-tapeout thread; it owns the lesson files here, this outline follows its units.

**Unit 1.** The MOSFET as a switch, then as a not-quite-switch (threshold, leakage)
**Unit 2.** How a chip is made: lithography, layers, the PDK
**Unit 3.** Standard cells and layout: reading a cell in SKY130
**Unit 4.** RTL to GDS: synthesis, floorplan, placement, clock tree, routing
**Unit 5.** Sign-off: STA, DRC, LVS, antenna, IR drop
**Unit 6.** Design for test: scan chains, ATPG, stuck-at faults, BIST
**Unit 7.** Low-power design: clock gating, power gating, multi-voltage, UPF
**Unit 8.** Analog for digital people: current mirrors, references, why the PLL is analog
**Unit 9.** Packaging, pads and ESD
**Unit 10.** Tapeout on a shared shuttle (Tiny Tapeout), then bring-up
**Unit 11.** Post-silicon bring-up: the first day with your chip (war stories)

## 7. PCB design (course `pcb`)

**Unit 1.** Schematics that other people can read
**Unit 2.** Components: passives, packages, footprints, datasheets
**Unit 3.** Power: regulators, decoupling, where current actually flows
**Unit 4.** Layout: stack-up, return paths, grounding
**Unit 5.** Signal integrity basics: when a trace becomes a transmission line
**Unit 6.** Manufacturing files and ordering
**Unit 7.** Bring-up: the board doesn't work, now what

## 8. RF basics (course `rf`)

**Unit 1.** Waves on wires: the transmission line
**Unit 2.** Impedance, reflection and the Smith chart
**Unit 3.** Matching networks
**Unit 4.** S-parameters
**Unit 5.** Noise and link budgets
**Unit 6.** Antennas, briefly

## 9. Embedded firmware (course `firmware`)

**Unit 1.** C for hardware: bits, pointers, `volatile`
**Unit 2.** Memory-mapped I/O: talking to registers
**Unit 3.** Interrupts and the vector table
**Unit 4.** Drivers: UART, SPI, I2C
**Unit 5.** Timers, PWM, ADCs
**Unit 6.** RTOS basics and low-power modes
**Unit 7.** Bootloaders and the startup code nobody reads

---

## Gap topics (where Chiplore goes deeper than other free sites)

These get extra care, extra diagrams and war stories:

| Topic | Where it lives |
| --- | --- |
| Clock-domain crossing and metastability | timing, unit 4 |
| Reset design | timing, unit 5 |
| Static timing in depth | timing, units 1–2 |
| Low-power design | chip-design, unit 7 |
| DFT and scan | chip-design, unit 6 |
| Formal verification | verification, unit 8 |
| Analog basics for digital people | chip-design, unit 8 |
| Post-silicon bring-up | chip-design, unit 11 |

## Writing order

1. ~~Fill the planned items in digital-logic units 1–2 (the first thing every learner sees).~~ Done.
2. Timing course, units 1, 2 and 4 (the biggest free gap).
3. Digital-logic units 3–5.
4. Resets, then verification units 1–3 alongside the cocotb work.
5. The gap topics in chip-design, coordinated with the tapeout thread.
