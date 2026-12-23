# The computer architecture course

Learners build a small RISC-V core in stages and step real programs through it. Units 1 and 2 are written. Units 3 to 6 are a plan, on the course page as "coming" items.

## Unit 1: a CPU in one clock

| step | where | what the learner gets |
|---|---|---|
| What a CPU does all day | lesson | our CPU running four programs, a clock at a time |
| Reading a RISC-V instruction | lesson | an instruction's 32 bits, wired to where each one goes |
| ALU, registers, immediate, next pc, control | capstone stages 1 to 5 | a bench for each part, running their own Verilog |
| The whole CPU | capstone stage 6 | their CPU running programs, ours or their own, then on a board |
| The clock waits for the slowest | lesson | why one instruction per clock isn't fast, which sets up unit 2 |

The build half is a capstone, `riscv-cpu`, because the capstone engine already carries a learner's passed parts into the next stage, keeps progress, and sends the result to a board. See [capstones.md](capstones.md). Each later unit's build can be a capstone of its own that borrows stages with `uses:`.

### What the CPU can and can't do

RV32I without `lb`, `lh`, `lbu`, `lhu`, `sb`, `sh`, `fence`, `ecall` and `ebreak`: 31 of the 40 instructions. Byte and half-word access needs shifting and masking around the memory, which hides the shape of the datapath, so it moves to unit 5, where compiled C needs it.

The memories answer in the same clock, which lets one instruction finish per clock. The third lesson says plainly that large memories don't do that.

| addresses | what |
|---|---|
| `0x000` to `0x1ff` | the program, 128 instructions |
| `0x200` to `0x3ff` | data, 128 words |
| `0x1000` | a store prints a character |

A program stops by jumping to itself. The bench sees the pc stay put and ends there.

### How it's graded

`instr` and `mem_rdata` are inputs the judge drives, like any other stimulus, so the shared judge didn't change. Checks compare the pc, the memory port and the register write port with the reference on every clock. Values that nobody uses are masked with `dontcare` (`mem_addr` when `mem_valid` is 0, for example). A failed check prints the instruction in words, because its port says `as: riscv`.

The bench is the closed loop: `computer.js` gives the CPU real memories and runs a program until it stops. It runs the model beside it, and if the learner's CPU differs, it stops at that clock, draws the wrong values in red and says what they mean.

## Unit 2: five instructions at once

| step | where | what the learner gets |
|---|---|---|
| Cutting the path in five | lesson | five stages, a clock set by the slowest one, and what a register costs |
| A register you can stop | capstone stage 1 | `pipe_reg`, with hold and flush |
| Cut it in five | capstone stage 2 | their unit 1 parts between four walls. It runs, and gets most programs wrong |
| Using an answer that isn't written yet | lesson | why forwarding works, and what it costs |
| Forwarding | capstone stage 3 | one block that picks the newest value |
| The load you have to wait for | lesson | the one hazard forwarding can't hide, and reordering |
| Wait, or throw it away | capstone stage 4 | `hazard`: hold, flush_d, flush_x |
| The pipelined CPU | capstone stage 5 | the same programs, right again, then on a board |
| Guessing which way a branch goes | lesson | the CPI formula, and four predictors on the branches of our own programs |

The build is its own capstone, `riscv-pipeline`, which borrows the five parts of unit 1 with `uses:`.

### The design

F, D, E, M, W. The memories still answer in the same clock. Branches and jumps are worked out in Execute, so one that goes throws away two instructions. A load followed by an instruction that reads its register waits one clock. Forwarding goes from Memory and Write back into Execute, and a third check in Decode covers a register that's being written during that clock, so unit 1's register file stays as it was. A bubble is a wall full of zeros, which `control` answers with everything off.

The ports are unit 1's plus `done` and `done_pc`, which say what's in Write back. The judge compares every port on every clock, so the learner's CPU has to wait exactly as long as ours, not only get the right answers. The debrief says that real cores are checked by what finishes instead.

`runPipe()` in `pipeline.js` is the model. It has three modes: `forward` is the finished CPU, `wait` has no forwarding and holds instead (the lesson's switch), and `none` is stage 2. The model says who is in which stage, what was forwarded, held and thrown away, and that's what the drawing shows. The learner's design only has to agree at the ports.

### Is it faster?

Measured on 2026-12-23 with a 100 MHz target, so the tools try hard. The boards themselves run the CPU at 460,800 Hz, where none of this matters.

| Tang Nano 9K | single-cycle | pipelined |
|---|---|---|
| logic cells | 2,744 | 2,504 |
| flattened, as the site builds it | 29.6 MHz | 28.2 MHz |
| with the CPU kept apart from its memories (`keep_hierarchy`) | 24.8 MHz | 37.4 MHz |

When everything is flattened, Yosys moves the pc register through the small program ROM, which puts the ROM behind the branch comparison and undoes the cut. Take the better build of each and the clock is a quarter faster, while the sort needs half as many clocks again, so it's slower overall. The memories in our examples are tiny and quick, so the cut doesn't remove much, and Execute holds forwarding, the comparison and the way to the pc. The stage 5 debrief says this to the learner.

On the iCEBreaker the pipelined CPU takes 1,902 of 5,280 cells against 4,242, because a registered read lets the register file move into block RAM. It reached 14.7 MHz against 12.7. As the site builds them, the sizes are 1,902 cells there and 2,534 of 8,640 on the Tang Nano 9K, and both meet timing at 460,800 Hz.

One trap: working out `jump` as `x_next != x_plus4` is shorter to write and puts a second 32-bit comparison behind the first. The reference asks the branch's question directly.

## The parts

| file | what |
|---|---|
| `src/lib/riscv/isa.js` | the instruction table, encode, decode, disassemble, and `step()`, which returns the value on every wire of the datapath |
| `src/lib/riscv/asm.js` | the assembler: labels, `.data`, `.word`, and `li`, `la`, `mv`, `j`, `call`, `ret`, `beqz` and friends. Errors carry a line number |
| `src/lib/riscv/computer.js` | runs a program on the model or on a design, and finds the first difference |
| `src/lib/riscv/programs.js` | the programs in the bench's menu |
| `src/lib/riscv/narrate.js` | one clock in a sentence, and what a wrong value means |
| `src/lib/riscv/budget.js` | delays for the clock lesson. They're example numbers, and the page says so |
| `src/scripts/cpu-datapath.js` | the drawing: which wires are used, and the values on them |
| `src/scripts/cpu-bench.js` | the bench around it: program menu, editor, step, play, registers, memory, console |
| `src/lib/riscv/pipeline.js` | the pipeline model, and the first clock where a design differs from it |
| `src/lib/riscv/narrate-pipe.js` | one clock of the pipeline in words |
| `src/lib/riscv/predict.js` | the four branch predictors, and the branches a program runs |
| `src/scripts/cpu-shell.js` | what both benches share: menu, editor, clock controls, listing, registers |
| `src/scripts/pipe-view.js`, `pipe-bench.js` | instructions against clocks, and the bench around it |
| `src/scripts/cpu-bits.js` | the instruction-bits figure |
| `src/scripts/payoffs/cpu.js` | the stage benches of both capstones |
| `src/pages/riscv/cpu.json.js` | the reference CPU, elaborated when the site is built, so the lesson doesn't have to load Yosys |

`tests/riscv/` checks the assembler against words made by GNU `as`, the model against the reference CPU (all four programs and random code), and every hex word in the stage files against the instruction written beside it. `pipeline.test.js` holds the pipeline model to the reference on every clock, checks that it ends programs the way the single-cycle model does, and pins every clock count the lessons quote. `tests/capstones/mistakes.test.js` has the classic mistakes, and `e2e/cpu.spec.js` drives the pages.

### Changing the board program

`board.s` is what the CPU runs on a real board. Edit it, then run `node scripts/riscv-board-rom.mjs`, which assembles it into the ROM tables of both `board.v` files. A test fails if you forget.

It builds to 4,242 of 5,280 cells on the iCEBreaker and 3,149 of 8,640 on the Tang Nano 9K (2026-12-23). The size on the iCEBreaker is mostly the register file: 31 x 32 flip-flops and two wide muxes, because its block RAM can't be read without a clock. Place and route there takes several minutes. It has been simulated, not run on a physical board.

## The plan

Each unit ends with something running, and each starts from a problem the unit before it left behind.

**Unit 3. Memory is far away.** Give the pipeline a memory that takes 20 clocks and watch it crawl. Locality, a direct-mapped cache, conflicts, two ways, write-through against write-back. Build stages: tags and valid bits, the refill state machine, the cache in front of the slow memory. The view shows the lines filling, with a hit counter, for a walk along rows against a walk down columns.

**Unit 4. Talking to the rest of the chip.** Ready and valid, APB, then AXI as five of the same handshake. A timer that interrupts the program, and the few registers needed to come back.

**Unit 5. Running compiled code.** The rest of RV32I, the stack and the calling convention. Build stage: bytes and half-words. Then a C program compiled ahead of time runs on the learner's CPU, in the page and on a board. The open question is how to check it against the official RISC-V architecture tests without shipping a toolchain.

**Unit 6. More than one per clock.** Ideas only, no build: two at a time, renaming, finishing out of order and retiring in order.
