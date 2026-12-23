# The computer architecture course

Learners build a small RISC-V core in stages and step real programs through it. All six units are written. Units 1 to 5 end in something the learner builds. Unit 6 has lessons only.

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

RV32I without `lb`, `lh`, `lbu`, `lhu`, `sb`, `sh`, `fence`, `ecall` and `ebreak`: 31 of the 40 instructions. Byte and half-word access needs shifting and masking around the memory, which hides the shape of the datapath, so it waits for unit 5, where compiled C needs it.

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

## Unit 3: memory is far away

| step | where | what the learner gets |
|---|---|---|
| Why caches work at all | lesson | locality, a walk along the rows against a walk down the columns, and the average-time formula |
| A direct-mapped cache, bit by bit | lesson | byte, word, line and tag, and why there's a valid bit |
| Is it here? | capstone stage 1 | `tag_store`: eight tags, eight valid bits, one comparison |
| Go and get it | capstone stage 2 | `refill`: ask once, collect four words however they arrive |
| The cache | capstone stage 3 | both of those, 32 words, and the rules for a store |
| A CPU that can be told to wait | capstone stage 4 | `wait_cpu`: unit 2's CPU with a `stall` input that stops everything |
| Your CPU, with a cache | capstone stage 5 | the two together, with devices kept out of the cache, then on a board |
| When two addresses fight over one line | lesson | conflict misses, two ways, LRU, and a case where two ways don't help |
| What to do with a store | lesson | write-through against write-back, with a program where each one wins |

The build is the capstone `riscv-cache`. It borrows parts from units 1 and 2 with `uses:`.

### The design

A data cache of 8 lines of 4 words, direct-mapped, write-through, and a store that misses doesn't fetch its line. In an address, bits 3:2 are the word, 6:4 the line and 31:7 the tag. The program memory still answers in the same clock, and the pages say so.

The slow memory gives its first answer on the 20th clock of a request and then a word per clock, with `mem_ack` beside each. A load that misses costs 24 clocks more than a hit: one to notice, 20 for the first word, three for the rest. After the last word the same load simply looks again and hits. A store costs 19 more, hit or miss.

Addresses with bit 12 set are devices. They go out on the `io_` ports in the same clock and never touch the cache. On `stall` the whole pipeline stands still: the pc, all four walls, and `done` and `rd_we` are held back so that an instruction finishes once.

Two ways and write-back exist only in the model. The lessons use them, and no build stage asks for them.

`runCached()` in `cache.js` is the model. Because everything freezes together, a program takes the pipeline's own clocks plus the waits, so the model runs `runPipe()` and adds them up.

| clocks | same-clock memory | no cache | the cache | two ways | write-back |
|---|---|---|---|---|---|
| `rows`, 64 loads along the rows | 558 | 1,774 | 942 | 942 | 942 |
| `cols`, the same down the columns | 558 | 1,774 | 2,094 | 2,094 | 2,094 |
| `pair`, two lists 128 bytes apart | 87 | 391 | 471 | 183 | 471 |
| `sort`, six numbers | 309 | 1,639 | 737 | 737 | 357 |
| `mark`, one store in each of 16 lines | 86 | 390 | 390 | 390 | 654 |

The board program adds up a table along the rows and then down the columns, and prints the clocks for each: 935 and 2,087. The slow memory is a block of Verilog in `board.v` that counts to 20, since neither FPGA has a slow memory inside. It builds to 4,731 of 5,280 cells on the iCEBreaker and 3,235 of 8,640 on the Tang Nano 9K (2026-12-23), and meets timing on both. The iCEBreaker is 90% full, because the cache reads its 32 words without a clock and so they're flip-flops. It has been simulated, not run on a physical board.

## Unit 4: talking to the rest of the chip

| step | where | what the learner gets |
|---|---|---|
| Ready, valid, and who goes first | lesson | the handshake, what's lost when a sender gives up, and the deadlock when both sides wait |
| Take it when you can | capstone stage 1 | `queue`: four letters, with a handshake on each side |
| Two clocks for a letter | lesson | memory-mapped devices, and APB's setup and access |
| Two clocks to say it | capstone stage 2 | `apb_bridge`: one flip-flop between the CPU and the bus |
| An alarm clock | capstone stage 3 | `timer`: a counter, a number to compare it with, and a wire |
| AXI is five handshakes | lesson | bursts, reads in flight, and why a store has three parts |
| Stopping mid-program and coming back | lesson | traps, saving registers, and what happens if nobody moves the alarm |
| Where was I? | capstone stage 4 | `trap_regs`: `mstatus`, `mie`, `mtvec`, `mepc`, `mcause`, `mip` |
| Stop, and come back | capstone stage 5 | `trap_cpu`: unit 3's `wait_cpu` with one more input, `irq` |
| The whole chip | capstone stage 6 | `soc`: all of it wired up, then on a board |

The build is the capstone `riscv-soc`. It has no cache in it. The CPU with its cache already takes 90% of the iCEBreaker, and unit 4 is about everything that a cache must stay out of.

### The design

| address | device | store | load |
|---|---|---|---|
| `0x1000` | serial port | a letter into the queue, and wait if it's full | bit 0: is there room? |
| `0x1010` | timer | set the count | the count |
| `0x1014` | timer | when to interrupt | the same |
| `0x1020` | LEDs | the low five bits | the same |

Bit 12 of an address means a device. Those go over the bridge and take two clocks or more. The rest is data RAM and answers in the same clock. Only bits 5:4 pick the device, so each one shows up at other addresses too.

`irq` is a level: it's 1 for as long as `count >= compare`. The CPU takes an interrupt in Execute, in place of whatever instruction is there, as if it were a jump. The killed instruction's address goes to `mepc`, everything older finishes, and an empty Execute has to wait for a real instruction, since a bubble has no address to come back to. The handler's first instruction is in Execute 3 clocks later, and `mret` takes 3 to get back.

`csrrw`, `csrrs`, `csrrc`, their immediate forms and `mret` exist only in this unit. The assembler takes them with `assemble(src, { traps: true })`. There are no exceptions: an instruction nobody knows still does nothing. `mtime` and `mtimecmp` are 64 bits in the RISC-V specification, and 32 here.

The hazard unit from unit 2 has never heard of csr instructions. The stage hands it a look-alike `addi` with the same `rs1`, so a learner's own `hazard` works as it is.

`runSoc()` in `soc.js` is the model. A letter keeps the serial line busy for 80 clocks, like `board_tx`.

| program | clocks | interrupts | clocks standing still |
|---|---|---|---|
| `ticks`, count to 150 | 661 (616 without interrupts) | 3 | 10 |
| `mess`, a handler that spoils `x10` | 545, and 326 instead of 5,050 | 2 | |
| `tidy`, the same with a save | 549 | 2 | |
| `stuck`, nobody moves the alarm | never ends | | |
| `wait`, print and wait | 1,028 | 0 | 336 |
| `both`, print from the handler | 989 | 10 | 31 |

The board program looks for primes below 1,000 and prints them. The timer interrupts it every half second and counts on the LEDs. It works in registers only, so there's no data RAM. It builds to 2,500 of 5,280 cells on the iCEBreaker and 3,472 of 8,640 on the Tang Nano 9K (2026-12-23), and meets timing on both. It has been simulated, not run on a physical board.

## Unit 5: running compiled code

| step | where | what the learner gets |
|---|---|---|
| What a C function turns into | lesson | C beside what gcc made of it, a step at a time, with and without optimization |
| One byte at a time | lesson | byte lanes, `lb` against `lbu`, and why a byte store needs four write enables |
| One byte, please | capstone stage 1 | `load_bytes` |
| Change one, keep three | capstone stage 2 | `store_bytes` |
| Who saves what | lesson | the calling convention, the stack growing with each call, `ecall` |
| Stopping on purpose | capstone stage 3 | `cause_regs`: unit 4's trap registers, plus `ecall`, `ebreak` and `mcause` |
| All of RV32I | capstone stage 4 | `rv32i_cpu`: the finished core, C programs, the 40 official tests, then a board |
| From main to your CPU | lesson | what runs before `main`, where things live, and 8 million clocks of software multiplication |

The build is the capstone `riscv-c`. It borrows from units 1, 2 and 4.

### The design

| addresses | what |
|---|---|
| `0x0000` to `0x0fff` | the program |
| `0x1000` to `0x1fff` | devices, as in unit 4 |
| `0x2000` to `0x2fff` | data. The stack starts at `0x3000` and grows down |

The program memory can't be read as data, so `crt0.S` doesn't copy anything. The data is in RAM when the chip starts. `mem_wstrb` has one bit for each byte. Devices ignore it.

`cause_regs` works out `trap` by itself. A waiting timer wins over an `ecall` in the same clock. An `ecall` doesn't finish, and `mepc` points at it, so the handler adds 4. `fence` does nothing, because everything already happens in order.

Three things aren't modelled, and the pages say so: misaligned half-words and words, illegal instructions, and `mtval`. No check uses them.

`decode`, `disasm` and `assemble` take `{ full: true }` for the new instructions, so earlier units still refuse them.

### The C programs

Everything that gets compiled is in `riscv-c/`. `scripts/riscv-c-programs.mjs` compiles it with `riscv64-unknown-elf-gcc` (13.2.0 for what's checked in) into `src/lib/riscv/compiled.json` and `official.json`. Both are checked in, so the site, the tests and CI need no compiler. Each holds a fingerprint of its sources, and a test fails if somebody edits the C and forgets to compile. After a change:

```
node scripts/riscv-c-programs.mjs
node scripts/riscv-board-rom.mjs
```

| program | what it shows | measured |
|---|---|---|
| `total` | a loop over a list | 176 clocks with `-O0`, 58 with `-O2` |
| `number` | recursion, a stack frame per digit | 4 frames, 80 bytes |
| `shout` | byte loads and stores | |
| `ask` | `ecall` and a handler written in C | |
| `mandel` | software multiplication, and the board program | 8,095,371 clocks, 42,231 multiplications, 94% of the time in `__mulsi3` |

### The official tests

The open question in the plan was how to use the official tests without shipping a toolchain. They're compiled ahead of time too. `riscv-c/official/` has the RV32I tests from [riscv-tests](https://github.com/riscv-software-src/riscv-tests) (BSD, licence beside them), unchanged, with a small `riscv_test.h` of our own that reports through our memory map. We run 40 of them. `fence_i` is left out because our program memory can't be written, and `ma_data` because it needs misaligned accesses. They're instruction tests, and passing them isn't the same as RISC-V certification.

In the browser the learner presses a button in stage 4 and all 40 run on their own Verilog, in 13,232 clocks.

### The board

`mandel` compiled with `-O2`, printing 64 by 24 characters and counting rows on the LEDs. It takes 18 seconds at 460,800 Hz, starts again after about a second, and builds to 2,308 of 5,280 cells on the iCEBreaker and 3,485 of 8,640 on the Tang Nano 9K (2026-12-23). It meets timing on both. The data memory is block RAM read on the falling edge, which is how it answers in the same clock. It has been simulated, not run on a physical board.

## Unit 6: more than one per clock

| lesson | what it's about | figure |
|---|---|---|
| Two at a time | in-order superscalar, IPC, which pairs fit, why forwarding grows with the square of the width | `WideBench` |
| Two results, one name | false dependencies and register renaming | `WideBench`, `RenameView` |
| Start early, finish in order | the reorder buffer, interrupts, wrong guesses, how long the queue should be | `WideBench` |
| Where it stops paying | what width and overtaking are worth on four programs, and Spectre in one paragraph | `WidthLimits` |

There's no build stage. An out-of-order core is far more Verilog than a learner can write in an evening, and the ideas are about time, which a timing model shows better.

### The model

`runWide()` in `wide.js` takes the instructions a program ran and works out when each one is fetched, decoded, started and finished. Options: `width`, `order` (`in` or `out`), `window`, `rename`, `guess` and `slow` (data memory behind unit 3's cache).

- One wide and in order, it gives exactly the clocks of `runPipe()` for every instruction, and with slow memory those of `runCached()` for programs that don't store. The tests hold it to that.
- One load or store per clock and one jump per clock, however wide.
- Out of order, a load waits until every older store has its address. Four cache lines can be on their way at a time, and they arrive one after the other on the bus.
- Stores don't cost anything with slow memory. Unit 3's do.

What's left out, and the pages say so: instructions fetched by mistake aren't followed, only their clocks count. A fetch can start at any address. Out of order costs no extra stages. Nothing is said about how fast the clock is.

| program, two per clock | in order | any order, no renaming | any order |
|---|---|---|---|
| `sort`, guessing | 192 | 172 | 172 |
| `cols`, guessing, slow memory | 1,858 | 1,674 | 553 (441 with 64 places) |

The Mandelbrot program gets 1.53 instructions per clock in order and 1.54 out of order. That's the honest finding of the unit: overtaking pays when something slow is in the way, and otherwise hardly at all. `limits.js` works these numbers out when the site is built, from the first 150,000 clocks of the program. That takes about two seconds.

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
| `src/lib/riscv/cache.js` | the cache model (lines, ways, write policy), programs on it, and the slow memory |
| `src/lib/riscv/cached-design.js` | runs a learner's cache, stallable CPU or both, and finds the first difference |
| `src/lib/riscv/soc.js` | the model of unit 4's chip, what runs a learner's CPU or chip, and the first difference |
| `src/lib/riscv/compiled.js`, `compiled.json`, `official.json` | the compiled C programs and official tests, and which function an address is in |
| `src/lib/riscv/predict.js` | the four branch predictors, and the branches a program runs |
| `src/scripts/cpu-shell.js` | what the benches share: menu, editor, clock controls, listing, registers |
| `src/scripts/pipe-view.js`, `pipe-bench.js` | instructions against clocks, and the bench around it |
| `src/scripts/cache-bench.js` | the cache, one load or store at a time |
| `src/scripts/soc-bench.js` | a program on the chip, one instruction or interrupt at a time |
| `src/lib/riscv/wide.js` | the timing model for wide and out-of-order CPUs, and renaming on paper |
| `src/lib/riscv/narrate-wide.js`, `limits.js` | one clock of it in words, and the numbers for the last figure |
| `src/scripts/wide-bench.js`, `wide-view.js` | the bench around it, and its instructions against clocks |
| `src/scripts/c-bench.js` | C beside its instructions, with registers and the stack |
| `src/scripts/byte-lanes.js` | the four byte lanes, for the lesson and stages 1 and 2 |
| `src/scripts/mandel.worker.js` | runs the Mandelbrot program on the model, off the main thread |
| `src/scripts/bus-wave.js` | signals against clocks, for the bus figures and the bridge's bench |
| `src/lib/explorables/bus.js` | the models behind the handshake, APB and AXI figures |
| `src/components/explorables/WalkView.astro` | rows against columns, with the words in the cache underlined |
| `src/scripts/cpu-bits.js` | the instruction-bits figure |
| `src/scripts/payoffs/cpu.js` | the stage benches of all five capstones |
| `src/pages/riscv/cpu.json.js` | the reference CPU, elaborated when the site is built, so the lesson doesn't have to load Yosys |

`tests/riscv/` checks the assembler against words made by GNU `as`, the model against the reference CPU (all four programs and random code), and every hex word in the stage files against the instruction written beside it. `pipeline.test.js` holds the pipeline model to the reference on every clock, checks that it ends programs the way the single-cycle model does, and pins every clock count the lessons quote. `cache.test.js` does the same for the cache, checks two ways and write-back against a plain list of lines, and runs the board program. `soc.test.js` does it for unit 4's chip, with random programs that are interrupted all the time. `c.test.js` does it for unit 5, runs the official tests on the model and on the reference, and checks that they notice a wrong CPU. `wide.test.js` holds unit 6's model to units 2 and 3, checks its rules on random programs, and pins the lessons' numbers. `tests/capstones/mistakes.test.js` has the classic mistakes, and `e2e/cpu.spec.js` drives the pages.

### Changing the board program

`board.s` is what the CPU runs on a real board. Edit it, then run `node scripts/riscv-board-rom.mjs`, which assembles it into the ROM tables of the first two `board.v` files. The cache has a program of its own, `riscv-cache/board.s`, and so has unit 4's chip. Unit 5's comes from C. The same script does all of them. A test fails if you forget.

It builds to 4,242 of 5,280 cells on the iCEBreaker and 3,149 of 8,640 on the Tang Nano 9K (2026-12-23). The size on the iCEBreaker is mostly the register file: 31 x 32 flip-flops and two wide muxes, because its block RAM can't be read without a clock. Place and route there takes several minutes. It has been simulated, not run on a physical board.
