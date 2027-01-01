// The no-code exercises: short rounds, new numbers every time, graded in the page. See docs/drills.md.
// Each one is a page at /practice/<id>/ and passes one skill. `skill` is a name from courses.js.
//   unit: which unit of its course. course: the course's slug, digital-logic when left out.
//   learn: the lesson that teaches it.   after: one or two sentences for the end, once it's passed.

export const drills = [
  {
    id: 'fill-the-sockets', title: 'Fill the sockets', skill: 'Logic gates', unit: 1,
    summary: 'The wires are in and the gates are missing. Pick the ones that make the lamp behave.',
    learn: { title: 'What a logic gate really is', href: '/learn/digital-logic/logic-gates/' },
    after: 'The last one has a name. Two bits in, their sum out on two wires: that is a <b>half adder</b>, and a 64-bit adder is a long row of circuits not much bigger than it.',
  },
  {
    id: 'set-the-switches', title: 'Set the switches', skill: 'Binary and bits', unit: 1,
    summary: 'Put a number on eight wires, then read one back. Some of them are negative.',
    learn: { title: 'Binary numbers', href: '/learn/digital-logic/binary-numbers/' },
    after: 'The wires never knew which numbers were negative. You did. That is why a design has to say <b>signed</b> somewhere, and why forgetting it is such a common bug.',
  },
  {
    id: 'fill-in-the-table', title: 'Fill in the table', skill: 'Truth tables', unit: 1,
    summary: 'A sentence, an expression and a circuit. Work out all eight rows of each.',
    learn: { title: 'Truth tables and Boolean algebra', href: '/learn/digital-logic/truth-tables/' },
    after: 'Three ways of describing a circuit, and one way to check them all. When two people disagree about what a block does, writing the table usually ends the argument.',
  },
  {
    id: 'wire-up-a-gate', title: 'Wire up a gate', skill: 'CMOS gates', unit: 1,
    summary: 'Place the transistors so the output always reaches one rail, and never both.',
    learn: { title: 'From transistor to gate', href: '/learn/digital-logic/transistor-to-gate/' },
    after: 'That last gate does an AND and an OR in one go with six transistors. Made from a NAND, an inverter and a NOR it would take ten. Real libraries are full of cells like it.',
  },
  {
    id: 'make-it-smaller', title: 'Make it smaller', skill: 'Boolean algebra', unit: 1,
    summary: 'Same truth table, fewer letters. Three expressions to shrink.',
    learn: { title: 'Karnaugh maps', href: '/learn/digital-logic/karnaugh-maps/' },
    after: 'Synthesis tools make these moves millions of times a minute. You still need them to read what the tool built, and to see that two expressions are the same one.',
  },
  {
    id: 'draw-the-waveform', title: 'Draw the waveform', skill: 'The D flip-flop', unit: 2,
    summary: 'Click the clock cycles to predict what a flip-flop does.',
    learn: { title: 'The D flip-flop', href: '/learn/digital-logic/d-flip-flop/' },
  },
  {
    id: 'three-paths', title: 'Three paths, one clock', skill: 'Setup and hold', unit: 2,
    summary: 'Find the slack, fix a path that is too fast, then set the quickest clock that still works.',
    learn: { title: 'Setup and hold, gently', href: '/learn/digital-logic/setup-and-hold/' },
    after: 'A timing tool does these same sums for every path in the chip, millions of them, and prints the worst first. The timing course shows you <a href="/learn/timing/reading-a-timing-report/">what that report looks like</a>.',
  },
  {
    id: 'read-the-waves', title: 'Read the waves', skill: 'Reading waveforms', unit: 5,
    summary: 'Measure a delay, follow a handshake, and find the clock where a counter goes wrong.',
    learn: { title: 'Registers, shift registers and counters', href: '/learn/digital-logic/registers-and-counters/' },
    after: 'You looked at the edges and ignored the rest. That is most of reading waves. The <a href="/gym/">debugging gym</a> has bigger ones, with the code beside them.',
  },
  {
    id: 'who-said-that', title: 'Who said that?', skill: 'Open toolchain', unit: 7,
    summary: 'Four tools stand between your Verilog and a lit LED. Put them in order, then work out which one is complaining.',
    learn: { title: 'What synthesis turns your code into', href: '/learn/chip-design/what-synthesis-does/' },
    after: 'Every one of those messages is real: we broke a small design on purpose and copied what the tools printed. The <a href="/board/">board page</a> runs the same tools on your own code, in this browser.',
  },
  {
    id: 'write-the-pin-file', title: 'Write the pin file', skill: 'Pin constraints', unit: 7,
    summary: 'Tell the tools which pin is the button and which is the LED. Then fix somebody else\'s file.',
    learn: { title: 'What synthesis turns your code into', href: '/learn/chip-design/what-synthesis-does/' },
    after: 'Other chips write it differently. Gowin parts, like the one on the Tang Nano 9K, say <code>IO_LOC "led" 10;</code>. The job is the same: one line per wire that leaves the chip.',
  },
  {
    id: 'sixteen-bits', title: 'Sixteen bits', skill: 'Lookup tables', course: 'fpga', unit: 1,
    summary: 'Program a lookup table by hand, read one back, then work out how many a design needs.',
    learn: { title: 'What\'s inside an FPGA', href: '/learn/fpga/inside-an-fpga/' },
    after: 'That\'s how you read a resource report. When a design takes twice the cells you guessed, one of two things happened: something didn\'t fit in four inputs, or a flip-flop couldn\'t share.',
  },
  {
    id: 'place-it-yourself', title: 'Place it yourself', skill: 'The FPGA build flow', course: 'fpga', unit: 1,
    summary: 'Do nextpnr\'s job by hand: move cells round a chip until the slowest path beats the clock.',
    learn: { title: 'From Verilog to a chip full of switches', href: '/learn/fpga/from-verilog-to-bits/' },
    after: 'You moved three cells. The computer in our <a href="/capstones/riscv-soc/">RISC-V project</a> has about 2,500, and nextpnr has them all placed and wired in under a minute. When it still misses the clock, the fix is usually a flip-flop in the middle of the long path.',
  },
  {
    id: 'one-wire', title: 'One wire, ten bits', skill: 'UART', course: 'fpga', unit: 2,
    summary: 'Put a letter on a serial wire by hand, read one back, and find the count that gets the speed right.',
    learn: { title: 'A UART you can type into', href: '/learn/fpga/uart/' },
    after: 'Next time a terminal shows rubbish, you know what to do: look at one byte on the wire, find the start bit, and measure how long it lasts.',
  },
  {
    id: 'aim-the-beam', title: 'Aim the beam', skill: 'Video timing', course: 'fpga', unit: 2,
    summary: 'Read a timing table, write the sync pulse, and work out what went wrong with a picture.',
    learn: { title: 'Video out: sync pulses and pixels', href: '/learn/fpga/video-out/' },
    after: 'The tables were made up, and that\'s fine. Real ones work the same way: four numbers across, four numbers down, and a clock.',
  },
];
