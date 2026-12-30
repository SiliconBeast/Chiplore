# The FPGA course

Course `fpga` in `src/data/courses.js`. Unit 1 is written. Units 2 and 3 have their capstones (serial console, video card, RISC-V chip) and still need lessons.

Nobody needs a board to finish unit 1: the figures run the learner's code on a drawn one, and every exercise is graded in the page. With an iCEBreaker or a Tang Nano 9K the same blink goes to [the board page](fpga-boards.md).

| Lesson | Skill | Figure | What earns the skill |
|---|---|---|---|
| What's inside an FPGA | Lookup tables | `LutLab`, `ChipView` | the exercise "Sixteen bits" |
| From Verilog to a chip full of switches | The FPGA build flow | `BuildWalk` | the exercise "Place it yourself" |
| Blink an LED on a real board | Pin constraints | `VirtualBoard` | the exercise "Write the pin file" |
| One clock, many speeds | Clock enables | `LateClock` | the graded problem "Kitchen timer" |

## Real results, not drawings

`ChipView` and `BuildWalk` show what Yosys and nextpnr did with real designs. `npm run fpga:placements` builds them with the engines the site ships and writes `src/data/placements/*.json`; run it after an engine changes, then read the lessons again, because they quote some of the numbers. `tests/fpga/placements.test.js` builds the two small ones again and checks those quotes.

- `src/fpga/floorplan.js` reads nextpnr's `--write` and `--report` files into a plan: cells, memory blocks, pins, wires and the slowest path. It also knows which kind of tile sits where on both chips, checked against every design we place.
- `src/scripts/die.js` and `components/fpga/Die.astro` draw a plan. The board page uses the same two after a build ("Where it landed").
- nextpnr adds a couple of cells of its own to make a constant 0 and 1. The plan leaves them out, so its count can be one or two below the log's.
- `src/lib/explorables/icebits.js` finds a cell's bits in an iCE40 tile, from the [Project IceStorm documentation](https://prjicestorm.readthedocs.io/en/latest/logic_tile.html).

## The drawn board

`src/lib/fpga/virtual-board.js` runs the netlist from our simulator behind the pins in the learner's pin file (`pinfile.js`), with the real pin numbers and polarity from `boards.js`. The crystal is 1,000 times slower than the real one, and the page says so. `pinfile.js` accepts and refuses the same files as nextpnr: the `.pcf` half is shared with the pin-file exercise, and `tests/fpga/virtual-board.test.js` compares the `.cst` half with the real tool.

What it leaves out: wire delays, bouncing buttons, and brightness when an LED flickers too fast to see (it says that instead).

## Adding a lesson

Say what a design costs or how fast it runs only after building it. The first draft of the lookup table exercise said an AND of $n$ wires takes $\lceil (n-1)/3 \rceil$ tables, and Yosys used more than that for most sizes. That is the fewest possible, and it's how the page puts it now.
