# The computer architecture course

Learners build a small RISC-V core in stages and step real programs through it. Unit 1 is written. Units 2 to 6 are a plan, on the course page as "coming" items, and wait for a review of unit 1.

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
| `src/scripts/cpu-bits.js` | the instruction-bits figure |
| `src/scripts/payoffs/cpu.js` | the six stage benches |
| `src/pages/riscv/cpu.json.js` | the reference CPU, elaborated when the site is built, so the lesson doesn't have to load Yosys |

`tests/riscv/` checks the assembler against words made by GNU `as`, the model against the reference CPU (all four programs and random code), and every hex word in the stage files against the instruction written beside it. `tests/capstones/mistakes.test.js` has the classic mistakes, and `e2e/cpu.spec.js` drives the pages.

### Changing the board program

`board.s` is what the CPU runs on a real board. Edit it, then run `node scripts/riscv-board-rom.mjs`, which assembles it into the ROM tables in `board.v`. A test fails if you forget.

It builds to 4,242 of 5,280 cells on the iCEBreaker and 3,149 of 8,640 on the Tang Nano 9K (2026-12-23). The size on the iCEBreaker is mostly the register file: 31 x 32 flip-flops and two wide muxes, because its block RAM can't be read without a clock. Place and route there takes several minutes. It has been simulated, not run on a physical board.

## The plan

Each unit ends with something running, and each starts from a problem the unit before it left behind.

**Unit 2. Five instructions at once.** The single-cycle clock has to fit the longest path. Cut it into fetch, decode, execute, memory, write back. Then deal with what breaks: an answer that isn't written yet (forwarding), a load that can't be forwarded in time (one stall), and a branch that goes (throw away what was fetched). Build stages: pipeline registers, forwarding unit, stall and flush, and the pipelined CPU. The view gains a second drawing, instructions against clocks, where a bubble and a forwarded value can be seen. The same four programs run again and the clock counts are compared.

**Unit 3. Memory is far away.** Give the pipeline a memory that takes 20 clocks and watch it crawl. Locality, a direct-mapped cache, conflicts, two ways, write-through against write-back. Build stages: tags and valid bits, the refill state machine, the cache in front of the slow memory. The view shows the lines filling, with a hit counter, for a walk along rows against a walk down columns.

**Unit 4. Talking to the rest of the chip.** Ready and valid, APB, then AXI as five of the same handshake. A timer that interrupts the program, and the few registers needed to come back.

**Unit 5. Running compiled code.** The rest of RV32I, the stack and the calling convention. Build stage: bytes and half-words. Then a C program compiled ahead of time runs on the learner's CPU, in the page and on a board. The open question is how to check it against the official RISC-V architecture tests without shipping a toolchain.

**Unit 6. More than one per clock.** Ideas only, no build: two at a time, renaming, finishing out of order and retiring in order.
