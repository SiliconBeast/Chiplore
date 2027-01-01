# The FPGA course

Course `fpga` in `src/data/courses.js`. Units 1 and 2 are written. Unit 3 has its capstone (the RISC-V chip) and still needs a lesson.

Nobody needs a board to finish them: the figures run the learner's code on a drawn one, and every exercise is graded in the page. With an iCEBreaker or a Tang Nano 9K the same blink goes to [the board page](fpga-boards.md).

| Lesson | Skill | Figure | What earns the skill |
|---|---|---|---|
| What's inside an FPGA | Lookup tables | `LutLab`, `ChipView` | the exercise "Sixteen bits" |
| From Verilog to a chip full of switches | The FPGA build flow | `BuildWalk` | the exercise "Place it yourself" |
| Blink an LED on a real board | Pin constraints | `VirtualBoard` | the exercise "Write the pin file" |
| One clock, many speeds | Clock enables | `LateClock` | the graded problem "Kitchen timer" |
| A UART you can type into | UART | `SerialFrame`, `SerialTerminal` | the exercise "One wire, ten bits", or the serial console project |
| Video out: sync pulses and pixels | Video timing | `Beam`, `Screen` | the exercise "Aim the beam", or the video project |

## Real results, not drawings

`ChipView` and `BuildWalk` show what Yosys and nextpnr did with real designs. `npm run fpga:placements` builds them with the engines the site ships and writes `src/data/placements/*.json`; run it after an engine changes, then read the lessons again, because they quote some of the numbers. `tests/fpga/placements.test.js` builds the two small ones again and checks those quotes.

- `src/fpga/floorplan.js` reads nextpnr's `--write` and `--report` files into a plan: cells, memory blocks, pins, wires and the slowest path. It also knows which kind of tile sits where on both chips, checked against every design we place.
- `src/scripts/die.js` and `components/fpga/Die.astro` draw a plan. The board page uses the same two after a build ("Where it landed").
- nextpnr adds a couple of cells of its own to make a constant 0 and 1. The plan leaves them out, so its count can be one or two below the log's.
- `src/lib/explorables/icebits.js` finds a cell's bits in an iCE40 tile, from the [Project IceStorm documentation](https://prjicestorm.readthedocs.io/en/latest/logic_tile.html).

## The drawn board

`src/lib/fpga/virtual-board.js` runs the netlist from our simulator behind the pins in the learner's pin file (`pinfile.js`), with the real pin numbers and polarity from `boards.js`. The crystal is 1,000 times slower than the real one, and the page says so. `pinfile.js` accepts and refuses the same files as nextpnr: the `.pcf` half is shared with the pin-file exercise, and `tests/fpga/virtual-board.test.js` compares the `.cst` half with the real tool.

What it leaves out: wire delays, bouncing buttons, and brightness when an LED flickers too fast to see (it says that instead).

## The terminal and the monitor

Both run the learner's Verilog all the time, from the moment the page opens. `components/fpga/LiveLab.astro` is their frame (editor, Load, goals), `src/scripts/live-lab.js` runs it, and `src/data/live-labs.js` has the starting code, the goals, and an answer that meets them. To add a third one, write a machine with a `run(clocks)` method, put a lab in that file, and call `mountLiveLab()`.

- **`src/lib/fpga/terminal.js`** has a terminal's own sense of time. Its bits last 104.17 clocks at 115,200 baud, whatever the design counts to, so a wrong count goes wrong the way it does on a desk. Clock and baud rate are both 1,000 times slower than the real ones, so the counts are real.
- **`src/lib/fpga/monitor.js`** sees only `hsync`, `vsync` and `rgb`. It measures the lines and frames and puts pixels where the pulses say. The mode is 640 × 480 with the numbers across divided by 8 (100 clocks a line, 66 lines). It wants active-low syncs, where a real monitor takes both kinds.
- The receiver and transmitter behind the terminal are ours (`SERIAL`). The learner builds their own in the serial console project, and the lesson says so. If they paste a module of theirs with the same name, ours steps aside.
- Goals look at what came back for each letter sent, or at where `x` stands when hsync falls, so that any right answer counts, not only ours.
- `tests/fpga/live-labs.test.js` types at the terminal, meets every goal, and checks what the monitor says about six kinds of broken signal.

Nothing here drives a real monitor yet. That needs a PLL in the board build, a DVI board for the iCEBreaker, and 10-bit packing for the Tang Nano 9K's HDMI socket.

## Adding a lesson

Say what a design costs or how fast it runs only after building it. The first draft of the lookup table exercise said an AND of $n$ wires takes $\lceil (n-1)/3 \rceil$ tables, and Yosys used more than that for most sizes. That is the fewest possible, and it's how the page puts it now.
