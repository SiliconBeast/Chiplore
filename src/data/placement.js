// The starting quiz at /start/. See docs/placement.md before adding a goal or a question.
//
// goals: what the student wants to do. `noun` reads inside a sentence ("the ___ route"). `route` is the order we'd teach it in, as
//   [course slug, unit title] pairs from src/data/courses.js. Only units with a written lesson
//   belong on a route, because the quiz has to send the student somewhere real.
// questions: two per unit, keyed 'course/Unit title'. `skill` must be one of that unit's skills.
//   Write `answer` as the index of the right option; the page shuffles the options itself.

export const goals = [
  {
    id: 'design',
    noun: 'chip and FPGA design',
    title: 'Design chips or FPGAs',
    body: 'Write the logic: datapaths, state machines, timing.',
    route: [
      ['digital-logic', 'Bits and gates'],
      ['digital-logic', 'Flip-flops and clocks'],
      ['digital-logic', 'State machines'],
      ['digital-logic', 'Verilog for design'],
      ['digital-logic', 'Arithmetic in hardware'],
      ['timing', 'Why gates take time'],
      ['timing', 'Static timing'],
      ['timing', 'Metastability and clock domains'],
      ['timing', 'Resets'],
    ],
  },
  {
    id: 'verify',
    noun: 'verification',
    title: 'Verify designs',
    body: 'Find the bugs before the chip is made: testbenches, cocotb, UVM.',
    route: [
      ['digital-logic', 'Bits and gates'],
      ['digital-logic', 'Flip-flops and clocks'],
      ['digital-logic', 'Verilog for design'],
      ['verification', 'Why verification is most of the work'],
      ['verification', 'cocotb: tests in Python'],
      ['verification', 'UVM'],
    ],
  },
  {
    id: 'layout',
    noun: 'physical design',
    title: 'Turn designs into silicon',
    body: 'Synthesis, standard cells, layout and timing sign-off.',
    route: [
      ['digital-logic', 'Bits and gates'],
      ['digital-logic', 'Flip-flops and clocks'],
      ['timing', 'Why gates take time'],
      ['timing', 'Static timing'],
      ['chip-design', 'From RTL to silicon'],
    ],
  },
  {
    id: 'boards',
    noun: 'board design',
    title: 'Design circuit boards',
    body: 'Read and lay out PCBs, then make signals behave on them.',
    route: [
      ['pcb', 'Reading a board'],
      ['rf', 'Waves on wires'],
    ],
  },
  {
    id: 'firmware',
    noun: 'firmware',
    title: 'Program microcontrollers',
    body: 'Bare-metal C that talks straight to the hardware.',
    route: [
      ['digital-logic', 'Bits and gates'],
      ['firmware', 'Talking to hardware'],
    ],
  },
];

/** How much the student says they've done. `at` is how far along the route the quiz starts, 0 to 1. */
export const backgrounds = [
  { id: 'new', title: 'Nothing yet', body: "Skip the quiz. We'll start at the very first lesson.", at: null },
  { id: 'some', title: 'A class or a few tutorials', body: 'The quiz starts near the beginning and moves up.', at: 0 },
  { id: 'lots', title: 'I do this already', body: 'The quiz starts further in, and steps back if it needs to.', at: 0.5 },
];

export const questions = {
  'digital-logic/Bits and gates': [
    {
      id: 'bin-1011',
      skill: 'Binary and bits',
      q: 'What is the 4-bit binary number 1011 in decimal?',
      options: ['11', '13', '9', '1011'],
      answer: 0,
      why: 'Read it from the right: 1, 2, 4, 8. The bits that are set give 8 + 2 + 1 = 11.',
    },
    {
      id: 'absorb',
      skill: 'Boolean algebra',
      q: 'Which of these always gives the same result as a & (a | b)?',
      options: ['a', 'b', 'a & b', 'a | b'],
      answer: 0,
      why: 'If a is 0, the AND is 0. If a is 1, (a | b) is 1, so the AND is 1. Either way you get a, and b never matters.',
    },
  ],
  'digital-logic/Flip-flops and clocks': [
    {
      id: 'dff-when',
      skill: 'The D flip-flop',
      q: 'A D flip-flop updates on rising clock edges. d goes from 0 to 1 halfway between two rising edges. When does q become 1?',
      options: ['Straight away', 'At the next rising edge', 'At the next falling edge', 'When d goes back to 0'],
      answer: 1,
      why: 'A flip-flop ignores d between edges. It samples d on the rising edge and only then copies it to q.',
    },
    {
      id: 'count-wrap',
      skill: 'Counters',
      q: 'A 3-bit counter starts at 0 and adds 1 on every rising edge. What does it read after 10 edges?',
      options: ['2', '10', '7', '0'],
      answer: 0,
      why: 'Three bits only reach 7. The eighth edge wraps it back to 0, so 10 edges leave it at 10 − 8 = 2.',
    },
  ],
  'digital-logic/State machines': [
    {
      id: 'moore',
      skill: 'Moore vs Mealy',
      q: 'In a Moore machine, what do the outputs depend on?',
      options: ['Only the current state', 'The current state and the current inputs', 'Only the current inputs', 'The output from the cycle before'],
      answer: 0,
      why: "Moore outputs come from the state alone, so they only change on a clock edge. Mealy outputs can also react to inputs inside a cycle.",
    },
    {
      id: 'encode-5',
      skill: 'Encoding states',
      q: 'A state machine has 5 states. How many flip-flops hold the state with binary encoding, and with one-hot?',
      options: ['3 binary, 5 one-hot', '5 binary, 3 one-hot', '2 binary, 5 one-hot', '3 binary, 32 one-hot'],
      answer: 0,
      why: 'Two bits only name 4 states, so binary needs 3. One-hot spends one flip-flop per state, so 5.',
    },
  ],
  'digital-logic/Verilog for design': [
    {
      id: 'nb-swap',
      skill: 'Blocking vs non-blocking',
      q: 'What does this do on each rising edge?',
      code: 'always @(posedge clk) begin\n  a <= b;\n  b <= a;\nend',
      options: ['a and b swap', 'Both end up with the old value of b', 'Both end up with the old value of a', "It won't compile"],
      answer: 0,
      why: 'Non-blocking assignments all read their right-hand sides first and update together at the end, like two flip-flops wired in a loop.',
    },
    {
      id: 'latch',
      skill: 'always blocks',
      q: 'What does synthesis build for y here?',
      code: 'always @(*) begin\n  if (sel) y = a;\nend',
      options: ['A latch, because y has no value when sel is 0', 'A 2-to-1 multiplexer', 'A flip-flop clocked by sel', 'Nothing, y is optimised away'],
      answer: 0,
      why: "When sel is 0 the block doesn't say what y is, so the hardware has to remember the old value. Remembering without a clock is a latch. Add an else, or a default at the top.",
    },
  ],
  'digital-logic/Arithmetic in hardware': [
    {
      id: 'add-width',
      skill: 'Adders',
      q: 'You add two 8-bit unsigned numbers. How many bits might the answer need?',
      options: ['9', '8', '16', '7'],
      answer: 0,
      why: 'The biggest case is 255 + 255 = 510, which needs 9 bits. That ninth bit is the carry out.',
    },
    {
      id: 'ripple',
      skill: 'Adders',
      q: 'Why does a ripple-carry adder get slow as it gets wider?',
      options: ['Each bit waits for the carry from the bit below it', 'It needs one clock cycle per bit', 'It uses more flip-flops than other adders', 'XOR gates are slower than AND gates'],
      answer: 0,
      why: 'The top bit cannot settle until the carry has walked up through every bit under it, so the delay grows with the width.',
    },
  ],
  'timing/Why gates take time': [
    {
      id: 'fanout',
      skill: 'Gate delay',
      q: 'An inverter that drove one other inverter now drives four. What happens to its delay?',
      options: ['It gets longer, because there is more capacitance to charge', 'It stays the same', 'It gets shorter', 'Only the four inverters slow down'],
      answer: 0,
      why: 'Every input it drives is a small capacitor. Four of them take about four times the charge, through the same transistors.',
    },
    {
      id: 'nand-nor',
      skill: 'Logical effort',
      q: 'In CMOS, why is a 2-input NAND usually faster than a 2-input NOR of the same size?',
      options: ['The NOR puts its PMOS transistors in series, and PMOS are the weaker ones', 'The NAND has fewer transistors', 'NOR gates cannot be built in CMOS', 'The NAND switches without charging anything'],
      answer: 0,
      why: 'Both use four transistors. The NOR stacks two PMOS, which already conduct less than NMOS, so it needs much bigger transistors to drive as hard. That is a higher logical effort.',
    },
  ],
  'timing/Static timing': [
    {
      id: 'fmax',
      skill: 'The timing equation',
      q: 'Clock-to-q is 0.2 ns, setup time is 0.1 ns, and the slowest logic between two flip-flops takes 4.7 ns. What is the fastest clock that works?',
      options: ['200 MHz', '213 MHz', '250 MHz', 'It depends on the hold time'],
      answer: 0,
      why: 'The path needs 0.2 + 4.7 + 0.1 = 5.0 ns between edges, and 1 / 5 ns is 200 MHz. Forgetting clock-to-q and setup gives the tempting 213 MHz.',
    },
    {
      id: 'pipe',
      skill: 'Pipelining',
      q: 'You split a long logic path in half with a register in the middle. What happens?',
      options: ['The clock can run nearly twice as fast, and results come out one cycle later', 'Same clock, but results come out sooner', 'Faster clock and no extra delay', 'Nothing changes'],
      answer: 0,
      why: 'Each half only has to fit in one period, so the period can almost halve. The price is a cycle of latency, and a little time for the extra register.',
    },
  ],
  'timing/Metastability and clock domains': [
    {
      id: 'sync-1bit',
      skill: 'Synchronizers',
      q: 'A 1-bit signal arrives from a different clock domain. What is the usual safe way to use it?',
      options: ['Pass it through two flip-flops on the receiving clock first', "Use it directly, it's only one bit", 'Add a buffer so it arrives faster', 'Sample it on both clock edges'],
      answer: 0,
      why: 'The first flip-flop may go metastable. The second gives it a whole cycle to settle before anything else looks at it.',
    },
    {
      id: 'bus-cross',
      skill: 'Multi-bit crossings',
      q: 'Why not send an 8-bit binary counter between clocks by giving every bit its own two-flop synchronizer?',
      options: ['Bits can land on different cycles, so the receiver can see a value the counter never had', 'Synthesis refuses to synchronize more than one bit', 'It uses too many flip-flops', 'Metastability only happens to counters'],
      answer: 0,
      why: 'Going from 7 to 8 flips four bits at once. If some arrive a cycle late, the receiver might read 15 or 0. Gray code, where one bit changes per step, avoids that.',
    },
  ],
  'timing/Resets': [
    {
      id: 'sync-async',
      skill: 'Sync vs async reset',
      q: 'What is the difference between a synchronous and an asynchronous reset?',
      options: ['A synchronous reset waits for a clock edge, an asynchronous one acts straight away', 'There is no difference in hardware', 'An asynchronous reset needs the clock running', 'Only asynchronous resets work on FPGAs'],
      answer: 0,
      why: 'A synchronous reset is just another input to the logic in front of the flip-flop. An asynchronous one goes to a special pin that forces the output, clock or no clock.',
    },
    {
      id: 'reset-release',
      skill: 'Reset synchronizers',
      q: 'An asynchronous reset can be applied at any moment. Which part of it needs care?',
      options: ['Letting go of it close to a clock edge', 'Applying it while the clock is running', 'Holding it for more than one cycle', 'Nothing, that is the point of asynchronous'],
      answer: 0,
      why: 'If reset lets go near an edge, some flip-flops leave reset on this cycle and some on the next. A reset synchronizer applies reset at once but releases it on a clean edge.',
    },
  ],
  'verification/Why verification is most of the work': [
    {
      id: 'self-check',
      skill: 'Testbench anatomy',
      q: 'What makes a testbench self-checking?',
      options: ['It compares the outputs with expected values and reports pass or fail itself', 'It draws waveforms for you to look at', 'It runs without a simulator', 'It writes the design for you'],
      answer: 0,
      why: 'Looking at waves works once. A testbench that knows the right answer can rerun after every change and tell you the moment something breaks.',
    },
    {
      id: 'dut',
      skill: 'Testbench anatomy',
      q: 'In a testbench, what is the DUT?',
      options: ['The design under test, the thing being checked', 'The clock generator', 'The file that stores the expected results', 'A test that is known to fail'],
      answer: 0,
      why: 'Everything else in the testbench, the stimulus, the checkers and the clock, exists to poke the DUT and judge what it does.',
    },
  ],
  'verification/cocotb: tests in Python': [
    {
      id: 'await-edge',
      skill: 'cocotb basics',
      q: 'In a cocotb test, what does the second line do?',
      code: 'dut.d.value = 1\nawait RisingEdge(dut.clk)',
      options: ['Pauses the test until clk next rises in the simulation', 'Waits for one second of real time', 'Makes clk rise', 'Checks that clk has risen and fails if not'],
      answer: 0,
      why: 'The test is a coroutine. await hands control back to the simulator, which runs until the edge happens, then picks the test up again.',
    },
    {
      id: 'pass-proof',
      skill: 'Finding bugs',
      q: 'All 20 of your tests pass. What does that tell you?',
      options: ['The design works for the cases those 20 tests tried, and no more', 'The design has no bugs', 'The design is ready to make', 'The tests must be too easy'],
      answer: 0,
      why: 'Tests only see what they poke. Coverage and random stimulus are how you find out what they never tried.',
    },
  ],
  'verification/UVM': [
    {
      id: 'uvm-driver',
      skill: 'UVM architecture',
      q: 'In UVM, which part turns a transaction into wiggles on the DUT pins?',
      options: ['The driver', 'The monitor', 'The scoreboard', 'The sequence'],
      answer: 0,
      why: 'Sequences say what to send, the driver says how to send it on the wires. Keeping them apart lets you reuse one sequence on different interfaces.',
    },
    {
      id: 'uvm-monitor',
      skill: 'Sequences and agents',
      q: 'What does a monitor do in a UVM agent?',
      options: ['Watches the pins and turns what it sees back into transactions, without driving anything', 'Drives stimulus into the DUT', 'Decides whether the test passed', 'Picks random sequences to run'],
      answer: 0,
      why: 'Because it only watches, the same monitor works whether this agent is driving the bus or just listening to someone else.',
    },
  ],
  'chip-design/From RTL to silicon': [
    {
      id: 'flow-order',
      skill: 'The ASIC flow',
      q: 'In what order do these steps happen?',
      options: ['Synthesis, placement, routing', 'Placement, synthesis, routing', 'Routing, placement, synthesis', 'Synthesis, routing, placement'],
      answer: 0,
      why: 'Synthesis turns code into a list of cells. Placement decides where each cell sits. Routing then draws the wires between them.',
    },
    {
      id: 'std-cell',
      skill: 'Standard cells',
      q: 'What is a standard cell?',
      options: ['A ready-drawn layout of a small gate or flip-flop, made to tile into rows', 'One bit of an SRAM', 'A spare area of the chip kept for testing', 'The package the chip ships in'],
      answer: 0,
      why: 'Every cell in a library is the same height, with power rails in the same place, so the tools can line thousands of them up like bricks.',
    },
  ],
  'pcb/Reading a board': [
    {
      id: 'via',
      skill: 'Traces and vias',
      q: 'What is a via?',
      options: ['A plated hole that connects copper on different layers', 'A pad for a surface-mount part', 'A gap cut in the ground plane', 'A test point for a probe'],
      answer: 0,
      why: 'A trace on the top layer can only reach the bottom layer by going through the board, and a via is the copper-lined hole it goes through.',
    },
    {
      id: 'footprint',
      skill: 'Footprints and pads',
      q: 'What is a footprint?',
      options: ['The pads and outline that match one part’s physical package', 'The total area of the board', 'The symbol for a part in the schematic', 'The logo printed on the board'],
      answer: 0,
      why: 'The schematic symbol says how a part connects. The footprint says where its metal legs land, so the same chip in two packages has two footprints.',
    },
  ],
  'rf/Waves on wires': [
    {
      id: 'matched',
      skill: 'Termination',
      q: 'A 50 Ω line ends in a 50 Ω resistor. How much of a signal reflects back?',
      options: ['None of it', 'All of it', 'About half', 'It depends on the length of the line'],
      answer: 0,
      why: 'When the load matches the line, it soaks up the wave exactly the way more line would. There is nothing for the wave to bounce off.',
    },
    {
      id: 'open-end',
      skill: 'Reflections',
      q: 'A line is left open at the far end, and a voltage step travels down it. What does the voltage at the open end do when the step arrives?',
      options: ['Jumps to twice the size of the step, because the reflection adds to it', 'Stays at zero', 'Matches the step exactly', 'Goes negative'],
      answer: 0,
      why: 'No current can flow into an open end, so the wave reflects with the same sign. Arriving and reflected waves add, giving double.',
    },
  ],
  'firmware/Talking to hardware': [
    {
      id: 'set-bit',
      skill: 'Bits and masks',
      q: 'Which line of C sets bit 3 of REG and leaves every other bit alone?',
      options: ['REG |= (1 << 3);', 'REG = (1 << 3);', 'REG &= (1 << 3);', 'REG ^= 3;'],
      answer: 0,
      mono: true,
      why: 'OR with a mask that has only bit 3 set. Bits ORed with 0 keep their value. Plain = would wipe the other seven bits.',
    },
    {
      id: 'volatile',
      skill: 'Memory-mapped I/O',
      q: 'Why is a pointer to a hardware register declared volatile?',
      options: ['So the compiler really reads and writes it every time, because the hardware can change it', 'So it is stored in faster memory', 'So nothing can change it', 'So two threads can share it safely'],
      answer: 0,
      why: 'Without volatile, the compiler may read a status register once and reuse the old value forever, because as far as it knows nothing else touches that memory.',
    },
  ],
};
