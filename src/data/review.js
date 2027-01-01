// Review cards: short recall questions that relock a drifting skill.
// Keyed by skill id (skillId() of the name in courses.js). Two to five cards per skill is plenty;
// the review page picks one you haven't seen most recently.
//
// Write them like a friend quizzing you before an exam: one idea per card, no trick wording,
// and a `why` that teaches something even when you got it right. See docs/mastery.md.

export const cards = {
  'binary-and-bits': [
    {
      q: 'How many different values can 6 bits hold?',
      options: ['64', '63', '12', '36'],
      answer: 0,
      why: 'Each bit doubles the count: 2 to the 6th is 64. The biggest number is 63, because one of the 64 patterns is zero.',
    },
    {
      q: 'What is 0011 1100 in hex?',
      options: ['3C', '60', 'C3', '3A'],
      answer: 0,
      why: 'Split into fours and swap each group: 0011 is 3, and 1100 is 8 + 4 = 12, which is C. 60 is the same number in decimal.',
    },
    {
      q: 'How do you negate a two\'s complement number?',
      options: ['Flip every bit', 'Set the top bit', 'Flip every bit, then add 1', 'Reverse the order of the bits'],
      answer: 2,
      why: 'A number plus its flipped copy is all ones, which is -1. One more gets you to 0, so flip and add 1 is the opposite.',
    },
    {
      q: 'An 8-bit signed value is 127 and you add 1. What does it hold now?',
      options: ['128', '0', '-128', '-127'],
      answer: 2,
      why: 'The bits go from 0111 1111 to 1000 0000. The top bit is worth -128, and nothing else is set.',
    },
  ],
  'logic-gates': [
    {
      q: 'A NAND gate has inputs A = 1 and B = 1. What comes out?',
      options: ['0', '1', 'It depends on the last value', 'X'],
      answer: 0,
      why: 'NAND is AND with the output flipped. Both inputs high is the one case AND gives 1, so NAND gives 0.',
    },
    {
      q: 'Which single gate type can build every other logic function on its own?',
      options: ['XOR', 'NAND', 'AND', 'Buffer'],
      answer: 1,
      why: 'NAND (and NOR) are "universal". Tie its inputs together and you get NOT; add a NOT after it and you get AND. Standard-cell libraries lean on this.',
    },
    {
      q: 'You want an output that is 1 only when the two inputs differ. Which gate?',
      options: ['OR', 'XNOR', 'XOR', 'NOR'],
      answer: 2,
      why: 'XOR is the "are these different?" gate. That is why it shows up in adders, parity and comparators.',
    },
  ],
  'cmos-gates': [
    {
      q: 'Which input value closes a PMOS transistor?',
      options: ['0', '1', 'Either one', 'It needs a clock edge'],
      answer: 0,
      why: 'A PMOS closes on 0 and an NMOS closes on 1. That is why one input can drive both and always have exactly one of them on.',
    },
    {
      q: 'In a 2-input NAND, how are the two NMOS transistors wired?',
      options: ['In series, between the output and ground', 'In parallel, between the output and ground', 'In series, between VDD and the output', 'In parallel, between VDD and the output'],
      answer: 0,
      why: 'The output should be 0 only when both inputs are 1, so the way to ground must need both switches closed. That means a row.',
    },
    {
      q: 'Why does an AND gate take more transistors than a NAND in CMOS?',
      options: ['A single CMOS stage always inverts, so AND is a NAND plus an inverter', 'AND needs bigger transistors', 'AND has an extra input', 'It does not, they are the same'],
      answer: 0,
      why: 'A 1 on an input closes an NMOS, which pulls the output down. Getting the inversion back out costs two more transistors: 6 against 4.',
    },
  ],
  'boolean-algebra': [
    {
      q: 'What does xy + x(NOT y) simplify to?',
      options: ['x', 'y', 'xy', '1'],
      answer: 0,
      why: 'x is 1 in both terms and y takes both values, so y has no say. A loop on a Karnaugh map is this move, drawn.',
    },
    {
      q: 'Why are Karnaugh map columns labelled 00, 01, 11, 10?',
      options: ['So neighbouring squares differ in exactly one input', 'It is ordinary counting order', 'To put the 1s in the middle', 'So the map fits on a page'],
      answer: 0,
      why: 'Squares that touch can only merge if they differ in one letter. Counting order would put 01 next to 10, which differ in two.',
    },
    {
      q: 'What can you do with a don\'t-care square?',
      options: ['Treat it as 0 or 1, whichever makes the loops bigger', 'Always treat it as 1', 'Always treat it as 0', 'Leave it out of every loop'],
      answer: 0,
      why: 'That input never happens, so either answer is fine. Bigger loops mean fewer letters, and that means fewer gates.',
    },
  ],
  'combinational-circuits': [
    {
      q: 'How many select bits does an 8-to-1 multiplexer need?',
      options: ['3', '8', '4', '1'],
      answer: 0,
      why: 'Three bits can name 2 × 2 × 2 = 8 inputs.',
    },
    {
      q: 'A 3-to-8 decoder gets the input 101. Which outputs are 1?',
      options: ['Only output 5', 'Outputs 0 and 2', 'Every output up to 5', 'Every output except 5'],
      answer: 0,
      why: 'A decoder raises exactly one wire, the one whose number is on the input. That pattern is called one-hot.',
    },
    {
      q: 'What does a priority encoder do that a plain encoder can\'t?',
      options: ['Give a sensible answer when several inputs are 1 at once', 'Remember its last answer', 'Work without a clock', 'Handle more than 8 inputs'],
      answer: 0,
      why: 'A plain encoder mixes the numbers together: inputs 1 and 2 come out as 3. A priority encoder picks one winner, and its valid output says if there was one.',
    },
  ],
  'clocks-and-edges': [
    {
      q: 'A clock runs at 100 MHz. How long is one period?',
      options: ['1 ns', '10 ns', '100 ns', '0.1 ns'],
      answer: 1,
      why: 'Period is 1 / frequency: 1 / 100,000,000 s = 10 ns. Everything in your design has to settle inside that window.',
    },
    {
      q: 'In Verilog, what does @(posedge clk) wait for?',
      options: ['clk to be high', 'clk going from 0 to 1', 'clk going from 1 to 0', 'Any change on clk'],
      answer: 1,
      why: 'posedge is the rising edge, the instant clk goes 0 to 1. Being high is a level, not an edge, and flip-flops only care about the edge.',
    },
    {
      q: 'Why do most designs move data on one clock edge instead of whenever inputs change?',
      options: ['It uses less wire', 'Everything updates together, so you only reason about one moment per cycle', 'Edges are faster than levels', 'Simulators require it'],
      answer: 1,
      why: 'A shared edge gives every flip-flop the same "now". Between edges the logic can glitch all it likes; only the value at the edge counts.',
    },
  ],
  'the-d-flip-flop': [
    {
      q: 'd changes from 0 to 1 halfway between two rising edges. When does q change?',
      options: ['Right away', 'At the next rising edge', 'At the next falling edge', 'Never'],
      answer: 1,
      why: 'A D flip-flop only looks at d on the rising edge. Whatever d does in between is ignored until the next edge samples it.',
    },
    {
      q: 'Which line describes a D flip-flop in Verilog?',
      options: ['assign q = d;', 'always @(posedge clk) q <= d;', 'always @(*) q = d;', 'always @(d) q <= clk;'],
      answer: 1,
      why: 'posedge clk makes it edge-triggered, and <= (non-blocking) is the convention for flops. assign and @(*) describe wires, not storage.',
    },
    {
      q: 'A rising-edge detector computes pulse = sig & ~sig_d. What is sig_d?',
      options: ['sig inverted', 'sig delayed by one clock through a flip-flop', 'The clock divided by two', 'A debounced sig'],
      answer: 1,
      why: 'sig_d is last cycle\'s sig. "High now and low last cycle" is exactly a rising edge, which is why the inverter sits on the delayed copy.',
    },
  ],
  latches: [
    {
      q: 'A latch is open while clk is 1. d changes while clk is 1. What does the output do?',
      options: ['Follows d straight away', 'Waits for the next rising edge', 'Waits for clk to fall, then changes', 'Holds its old value'],
      answer: 0,
      why: 'An open latch is transparent. It only holds once its enable goes to 0.',
    },
    {
      q: 'A rising-edge flip-flop is two latches in a row. When is the first one, the master, open?',
      options: ['While clk is 0', 'While clk is 1', 'All the time', 'Only when q changes'],
      answer: 0,
      why: 'It gathers d while the clock is low and shuts as the clock rises. The second latch then opens, so there is never a straight path from d to q.',
    },
    {
      q: 'Why does a clock-gating cell pass its enable through a latch?',
      options: ['So the enable can\'t move while the clock is high and cut a pulse short', 'To delay the clock by a cycle', 'To store the clock', 'Because AND gates are slow'],
      answer: 0,
      why: 'The latch is only open while the clock is low. If the enable moved while the clock was high, the AND would let out a stub of a pulse.',
    },
  ],
  registers: [
    {
      q: 'What does q <= {q[6:0], din}; build?',
      options: ['An 8-bit shift register', 'An 8-bit counter', 'An adder', 'A 7-bit register that ignores din'],
      answer: 0,
      why: 'Every bit moves up one place and din drops into bit 0. It is eight flip-flops in a chain, with no other logic.',
    },
    {
      q: 'A register\'s enable is 0. How does it keep its value in most designs?',
      options: ['A mux feeds q back to d, so it reloads itself', 'The clock is switched off with an AND gate', 'The reset is held', 'It turns into a latch'],
      answer: 0,
      why: 'if (en) q <= d; leaves the clock alone. "Keep" really means "load what you already hold" on every edge.',
    },
  ],
  counters: [
    {
      q: 'How many different values does a 5-bit counter go through before it repeats?',
      options: ['32', '31', '5', '10'],
      answer: 0,
      why: '2 to the power 5 is 32: the values 0 to 31. The largest value is one less than the number of values.',
    },
    {
      q: 'A counter runs 0, 1, ... up to N, then goes back to 0. How many cycles is one round?',
      options: ['N + 1', 'N', 'N - 1', '2N'],
      answer: 0,
      why: 'Zero takes a cycle too. For a round of 10 you compare with 9.',
    },
    {
      q: 'You need something to happen once every 1000 clocks. What is the clean way?',
      options: ['A counter that makes a one-cycle enable, on the same clock', 'Use the counter\'s top bit as a new clock', 'An AND gate on the clock', 'A chain of 1000 latches'],
      answer: 0,
      why: 'A clock made from logic arrives late and can glitch. With an enable, every flip-flop stays on the one real clock.',
    },
  ],
  'where-setup-comes-from': [
    {
      q: 'Where does a cell library usually put a flip-flop\'s setup time?',
      options: ['At the knife edge, where it stops capturing', 'Where clock-to-q has grown about 10% over its relaxed value', 'At zero, by definition', 'Halfway through the clock period'],
      answer: 1,
      why: 'The 10% push-out point keeps you off the steep part of the curve, where a little jitter becomes a lot of extra delay.',
    },
    {
      q: 'Data arrives after the setup time but before the knife edge. What happens?',
      options: ['The wrong value is captured', 'The right value, but clock-to-q is longer than the library says', 'The flop resets', 'Nothing changes'],
      answer: 1,
      why: 'It still decides correctly, just late. That extra delay is not in your timing report, which is why you must stay out.',
    },
    {
      q: 'Why can a pass-gate flip-flop have a negative hold time?',
      options: ['Its master latch closes slightly before the clock edge\'s midpoint reaches it', 'Hold time is always negative', 'Because the slave latch is open', 'Because of clock skew in the tree'],
      answer: 0,
      why: 'The clock has to pass through an inverter to make its complement, and the master is already mostly shut by the edge midpoint. Data changing a little before the edge cannot get in.',
    },
  ],
  'resolution-time': [
    {
      q: 'A latch starts 10 times closer to balance. Roughly how much longer does it take to decide?',
      options: ['10 times longer', 'About 2.3 τ longer', 'The same time', 'Forever'],
      answer: 1,
      why: 'The gap grows as e^(t/τ), so each factor of 10 costs τ ln 10, about 2.3 τ.',
    },
    {
      q: 'τ for a cross-coupled pair is roughly...',
      options: ['R times C', 'C divided by the transconductance g_m', 'The clock period', 'The setup time'],
      answer: 1,
      why: 'Each inverter pushes current g_m v into the other node\'s capacitance C, so the gap grows at rate g_m / C.',
    },
    {
      q: 'Why does lowering the supply make metastability much worse?',
      options: ['Lower g_m near the balance point, so τ grows', 'More leakage', 'The clock gets faster', 'It does not'],
      answer: 0,
      why: 'At the balance point the gate overdrive is half the supply minus the threshold. It shrinks fast as the supply drops, and τ sits in the exponent of MTBF.',
    },
  ],
  ringing: [
    {
      q: 'A driver, a bond wire and a pin ring at about what frequency?',
      options: ['1 / (2π√(LC))', 'R / L', '1 / RC', 'The clock frequency'],
      answer: 0,
      why: 'It is a series RLC. Energy swaps between the inductor and the pin capacitance at its natural frequency.',
    },
    {
      q: 'Why is ringing on a clock pin especially dangerous?',
      options: ['It wastes power', 'If it swings back through the threshold, the receiver sees extra clock edges', 'It changes the duty cycle a little', 'It is not'],
      answer: 1,
      why: 'A receiver without hysteresis counts every rising crossing. One switch can become two clock edges.',
    },
  ],
  crosstalk: [
    {
      q: 'Far-end crosstalk on an outer-layer trace gets bigger with...',
      options: ['Longer coupled runs and faster edges', 'Slower edges', 'Only tighter spacing', 'Nothing: it is fixed'],
      answer: 0,
      why: 'Far-end noise travels with the aggressor\'s edge and accumulates along the run; it scales roughly with length over rise time.',
    },
    {
      q: 'A trace buried between two planes has almost no far-end crosstalk. Why?',
      options: ['Planes absorb it', 'Inductive and capacitive coupling are equal there and cancel at the far end', 'Inner layers are slower', 'It has no near end'],
      answer: 1,
      why: 'In a uniform dielectric k_L = k_C, and far-end noise is proportional to their difference. Near-end noise is proportional to their sum, so it stays.',
    },
  ],
  'the-fetch-execute-loop': [
    {
      q: 'A loop in a program runs again. What did the CPU do differently from an ordinary instruction?',
      options: ['It loaded pc + imm into the pc instead of pc + 4', 'It copied the loop body in memory', 'It reset itself', 'It switched to a loop mode'],
      answer: 0,
      why: 'A loop is a branch that goes backwards. The pc gets a smaller address, and the CPU fetches from there with no idea it has been there before.',
    },
    {
      q: 'Program A runs 1,000 instructions at CPI 1 with a 10 ns clock. Program B runs 1,000 at CPI 4 with a 2 ns clock. Which finishes first?',
      options: ['A', 'B', 'They tie', 'You need the program to know'],
      answer: 1,
      why: 'A takes 1,000 x 1 x 10 = 10,000 ns. B takes 1,000 x 4 x 2 = 8,000 ns. CPI alone never tells you who wins.',
    },
  ],
  'risc-v-instructions': [
    {
      q: 'You need to add 5,000 to a register. Why won\'t a single addi do?',
      options: ['Its constant is 12 signed bits, so it stops at 2047', 'addi only takes even numbers', 'addi can\'t write the register it reads', 'It would, there is no problem'],
      answer: 0,
      why: 'Twelve signed bits reach from -2048 to 2047. Bigger constants take a lui for the top 20 bits and an addi for the rest.',
    },
    {
      q: 'Bit 30 tells add from sub. Why must control ignore it for addi?',
      options: ['Bit 30 is part of the constant there, and any negative constant sets it', 'addi has no bit 30', 'addi always subtracts', 'It is reserved'],
      answer: 0,
      why: 'In I-type instructions bits 31 to 20 are the constant. Copy bit 30 into the ALU op and addi x1, x1, -1 becomes a subtract of -1. Only the right shifts keep a flag there.',
    },
  ],
  'the-alu': [
    {
      q: 'Why does RISC-V have slt and sltu, but only one add?',
      options: ['Two\'s complement addition gives the same bits either way; comparing doesn\'t', 'Unsigned adds are done in software', 'add checks the sign itself', 'There wasn\'t room for another'],
      answer: 0,
      why: 'The same adder is right for signed and unsigned. But 0xFFFFFFFF is the biggest unsigned number and also -1, so "less than" has two answers.',
    },
    {
      q: 'x5 holds -16. What does shifting it right by 2 with sra give?',
      options: ['-4', '4', '1073741820', '0'],
      answer: 0,
      why: 'sra fills the gap with copies of the sign bit, so it divides by 4 and keeps the sign. srl fills with zeros and gives 1073741820.',
    },
  ],
  'the-register-file': [
    {
      q: 'A register file needs two read ports and one write port. Why?',
      options: ['An instruction like add reads two registers and writes one', 'One read port is a spare', 'For the pc', 'To read upper and lower halves'],
      answer: 0,
      why: 'To do add x3, x1, x2 in one clock, both values have to come out at once. Each read port is its own 32-to-1 mux on the same registers.',
    },
    {
      q: 'What does add x5, x6, x0 do?',
      options: ['Copies x6 into x5', 'Clears x5', 'Swaps x5 and x6', 'Nothing, x0 can\'t be read'],
      answer: 0,
      why: 'x0 always reads as 0, so this is x5 = x6 + 0. It saves having a copy instruction at all. Assemblers spell it with addi and call it mv.',
    },
  ],
  'branches-and-jumps': [
    {
      q: 'What does jal x1, target leave in x1?',
      options: ['pc + 4, the way back', 'The target address', 'The old value of x1', '0'],
      answer: 0,
      why: 'A call has to remember where to come back to. The function returns with jalr x0, 0(x1), which jumps to that address and saves nothing.',
    },
    {
      q: 'x6 holds 0xFFFFFFFF and x7 holds 1. Which of these branches goes?',
      options: ['blt x6, x7', 'bltu x6, x7', 'beq x6, x7', 'bgeu x7, x6'],
      answer: 0,
      why: 'Signed, 0xFFFFFFFF is -1, and -1 is less than 1. Unsigned it is the biggest number there is, so bltu does not go.',
    },
  ],
  'the-single-cycle-datapath': [
    {
      q: 'In a single-cycle CPU, which instruction usually sets the clock period?',
      options: ['lw', 'add', 'jal', 'sw'],
      answer: 0,
      why: 'A load fetches, reads a register, adds, reads the data memory and writes back. It uses every part in a row, and everybody else waits for it.',
    },
    {
      q: 'While an add runs, what is on the output of the data memory?',
      options: ['Some value, which the write-back mux ignores', 'Nothing, it is switched off', 'The result of the add', 'Always 0'],
      answer: 0,
      why: 'Wires always carry something. Control picks the ALU at the write-back mux and keeps the memory\'s write enable off, so whatever the memory says does no harm.',
    },
  ],
  'cpu-pipelines': [
    {
      q: 'What does a five-stage pipeline do to the time one load takes, from start to finish?',
      options: ['Makes it a bit longer', 'Divides it by five', 'Leaves it the same', 'Halves it'],
      answer: 0,
      why: 'Every stage takes as long as the slowest one, plus a register. Single instructions get slower. They finish closer together, and that is the gain.',
    },
    {
      q: 'Why does the destination register number travel all the way to Write back?',
      options: ['By then Decode holds a different instruction', 'To save a comparison', 'So a branch can use it', 'The ALU needs it'],
      answer: 0,
      why: 'The write happens three clocks after Decode. If you take the number from Decode then, it belongs to somebody else.',
    },
  ],
  forwarding: [
    {
      q: 'The instructions in Memory and in Write back both write x5. Which one does Execute take?',
      options: ['Memory', 'Write back', 'The register file', 'Neither, it waits'],
      answer: 0,
      why: 'The one in Memory comes later in the program, so its value is the newer one.',
    },
    {
      q: 'Why must a forwarding unit check for register 0?',
      options: ['A value "written" to x0 is thrown away, so it must not be passed on', 'x0 is slower to read', 'x0 is only for branches', 'It does not have to'],
      answer: 0,
      why: 'nop is addi x0, x0, 0, and jumps often write x0 to say "do not save". Reading x0 has to give 0 whatever is in flight.',
    },
  ],
  stalls: [
    {
      q: 'With forwarding, how long does an add wait when it uses what the lw just above it loaded?',
      options: ['1 clock', 'It does not wait', '2 clocks', '3 clocks'],
      answer: 0,
      why: 'The value comes out of memory at the end of the clock in which the add wanted it. One clock later it can be forwarded from Write back.',
    },
    {
      q: 'While Decode is held for a load, what goes into Execute?',
      options: ['An empty slot, with every enable off', 'The same instruction again', 'The next instruction', 'The load again'],
      answer: 0,
      why: 'If the held instruction also moved on, it would run twice. So the wall into Execute is emptied.',
    },
  ],
  'branch-prediction': [
    {
      q: 'A branch goes 9 times, then does not, over and over. Once warmed up, how many of each 10 does a 1-bit predictor get wrong?',
      options: ['2', '1', '0', '5'],
      answer: 0,
      why: 'It is wrong at the end, and then wrong again at the start because it remembers the end. Two bits only miss the end.',
    },
    {
      q: 'A predictor guesses wrong. What happens to the program?',
      options: ['The same result, a few clocks later', 'It crashes', 'A register may be wrong', 'It starts again'],
      answer: 0,
      why: 'Every guess is checked when the branch is worked out. Wrongly fetched instructions are thrown away before they write anything.',
    },
  ],
  locality: [
    {
      q: 'Why does a cache fetch four words when the program asked for one?',
      options: ['The neighbours are cheap to fetch and likely to be wanted next', 'The CPU can only read four at a time', 'To make the tags longer', 'Memory has no smaller unit'],
      answer: 0,
      why: 'Finding the place is the slow part. The next few words come almost free, and programs tend to walk through memory.',
    },
    {
      q: 'Hits take 1 clock, a miss costs 24 more, and 1 access in 8 misses. What does an access take on average?',
      options: ['4 clocks', '3 clocks', '24 clocks', '12.5 clocks'],
      answer: 0,
      why: '1 + 24/8 = 4. Even a small miss rate hurts when a miss is this dear.',
    },
  ],
  'direct-mapped-caches': [
    {
      q: 'A direct-mapped cache has 8 lines of 16 bytes. Which line does address 0x234 look in?',
      options: ['3', '2', '4', '1'],
      answer: 0,
      why: '0x234 ends in 011 0100. The low four bits pick the byte in the line, and the next three, 011, are the line.',
    },
    {
      q: 'Why does a cache line need a valid bit as well as a tag?',
      options: ['After a reset the tag is junk that might match', 'To count hits', 'To mark changed lines', 'So two tags can share a line'],
      answer: 0,
      why: 'Without it, the first look after a reset could compare with a leftover tag, match, and hand out leftover data.',
    },
  ],
  associativity: [
    {
      q: 'Two lists 128 bytes apart are read in turn, in a direct-mapped cache of 128 bytes. What happens?',
      options: ['Every read misses', 'Every read hits', 'One in four misses', 'Only the first list hits'],
      answer: 0,
      why: 'a[i] and b[i] want the same line, so each throws the other out just before it is needed. A second way ends the fight.',
    },
    {
      q: 'A cache keeps its size but goes from 1 way to 2. What happens to the index?',
      options: ['It gets one bit shorter', 'It gets one bit longer', 'It stays the same', 'It is no longer needed'],
      answer: 0,
      why: 'The same lines make half as many sets, so one bit less picks the set. That bit moves into the tag.',
    },
  ],
  'write-policies': [
    {
      q: 'What does a dirty bit say?',
      options: ['This line is newer than memory', 'This line is empty', 'This line was used last', 'This line failed a check'],
      answer: 0,
      why: 'With write-back a store only changes the cache. The dirty bit remembers that the line has to be saved before it is thrown out.',
    },
    {
      q: 'Why must a "line busy" flag on a device never go through the cache?',
      options: ['The program would keep reading its old copy', 'Devices are faster than caches', 'Its address is too long', 'It would fill the cache'],
      answer: 0,
      why: 'The first load brings in a copy. Every load after that hits, and the flag never seems to change.',
    },
  ],
  'ready-and-valid': [
    {
      q: 'When does data move across a valid/ready pair?',
      options: ['At a clock edge with both at 1', 'As soon as valid goes to 1', 'One clock after ready', 'When ready falls again'],
      answer: 0,
      why: 'Both sides watch the same two wires. An edge with both at 1 is one transfer, and any other edge is none.',
    },
    {
      q: 'Why may a sender not wait for ready before it raises valid?',
      options: ['The receiver may be waiting for valid, and then nothing ever moves', 'Ready is always late', 'Valid has to fall between two items', 'The data would change'],
      answer: 0,
      why: 'The receiver is allowed to wait. If both sides wait for the other, that is a deadlock.',
    },
  ],
  'bus-protocols': [
    {
      q: 'What is the shortest an APB transfer can take?',
      options: ['Two clocks', 'One clock', 'Three clocks', 'It depends on the address'],
      answer: 0,
      why: 'One clock of setup, then at least one of access. The device can stretch access by keeping pready at 0.',
    },
    {
      q: 'Why does AXI have separate channels for the address and the data of a read?',
      options: ['So the next address can go out before the data is back', 'To save wires', 'So the address can be longer', 'To make each read faster'],
      answer: 0,
      why: 'Each read still takes as long. But several can be in flight at once, so more arrives per clock.',
    },
  ],
  'calling-convention': [
    {
      q: 'In a RISC-V C program, where does a function find its first argument, and where does it leave its answer?',
      options: ['Both in a0', 'Both on the stack', 'The argument in a1, the answer in a0', 'The argument in s0, the answer in ra'],
      answer: 0,
      why: 'Arguments go in a0 to a7, and the answer comes back in a0.',
    },
    {
      q: 'A function wants to use s1. What does it owe its caller?',
      options: ['To put the old value back before it returns', 'Nothing, s1 is scratch', 'To pass s1 on as an argument', 'To clear it when it’s done'],
      answer: 0,
      why: 's registers survive a call, because whoever uses one saves the old value first and restores it.',
    },
    {
      q: 'Why does a function that calls another function save ra?',
      options: ['The call writes a new way back into ra', 'ra holds its first argument', 'The hardware clears ra on every jump', 'Because ra is an s register'],
      answer: 0,
      why: 'jal ra puts its own return address there. Without a copy on the stack, the function couldn’t find its way back to its caller.',
    },
  ],
  superscalar: [
    {
      q: 'A CPU can start two instructions per clock, in order. Which pair can go together?',
      options: ['add x5, x1, x2 and add x6, x3, x4', 'add x5, x1, x2 and add x6, x5, x4', 'lw x5, 0(x1) and lw x6, 4(x1), with one way into memory', 'Two branches, with one branch unit'],
      answer: 0,
      why: 'They don’t need each other and don’t fight over the same piece of hardware.',
    },
    {
      q: 'Why does a wrong guess cost more on a wider CPU?',
      options: ['Every lost clock had room for more instructions', 'Branches take longer', 'It guesses wrong more often', 'The cache has to be emptied'],
      answer: 0,
      why: 'Two lost clocks are two lost places one at a time, and eight on a CPU that starts four.',
    },
    {
      q: 'How does the number of forwarding comparators grow when a CPU gets twice as wide?',
      options: ['Four times as many', 'Twice as many', 'It stays the same', 'Eight times as many'],
      answer: 0,
      why: 'Twice the operands, each compared with twice the results.',
    },
  ],
  'out-of-order-execution': [
    {
      q: 'What does register renaming get rid of?',
      options: ['Waiting that comes from two results sharing a name', 'Waiting for a value that isn’t ready', 'Cache misses', 'Wrong guesses'],
      answer: 0,
      why: 'Each result gets a register of its own. An instruction that needs a value still waits for it.',
    },
    {
      q: 'Instructions may start in any order. Why must they finish in program order?',
      options: ['So the CPU can stop at any point as if it had run them one by one', 'So the results are more accurate', 'To save registers', 'Because the memory needs it'],
      answer: 0,
      why: 'Interrupts, traps and wrong guesses all need a clean line: everything before it happened, and nothing after it did.',
    },
    {
      q: 'What does running out of order help with most?',
      options: ['Carrying on with other work while a load misses the cache', 'Programs with no loads', 'Long chains where each step needs the last', 'Making the clock faster'],
      answer: 0,
      why: 'It needs something slow to go around, and work behind it that’s ready.',
    },
  ],
  'bytes-and-half-words': [
    {
      q: 'The byte in memory is 0xf0. What do lb and lbu put in the register?',
      options: ['0xfffffff0 and 0x000000f0', '0x000000f0 and 0xfffffff0', '0x000000f0 both times', '0xf0000000 and 0x000000f0'],
      answer: 0,
      why: 'lb copies the top bit of the byte upwards, and lbu fills up with zeros.',
    },
    {
      q: 'What are write strobes for?',
      options: ['Changing some bytes of a word and leaving the others alone', 'Telling the memory when the clock ticks', 'Checking that an address is aligned', 'Making loads faster'],
      answer: 0,
      why: 'One write enable for each byte lane. sb turns on one of them, sh two and sw all four.',
    },
    {
      q: 'The word at 0x2000 is 0xaabbccdd, little-endian. Which byte is at 0x2001?',
      options: ['0xcc', '0xbb', '0xaa', '0xdd'],
      answer: 0,
      why: 'The lowest address holds the lowest byte: 0xdd at 0x2000, then 0xcc.',
    },
  ],
  'traps-and-interrupts': [
    {
      q: 'What does a RISC-V CPU save by itself when it takes an interrupt?',
      options: ['The address to come back to, the cause and the interrupt switch', 'All 32 registers', 'Only the registers the handler uses', 'Nothing'],
      answer: 0,
      why: 'mepc, mcause and a bit of mstatus. The other registers are the job of the handler.',
    },
    {
      q: 'A timer handler returns without setting the next time. What happens?',
      options: ['The interrupt comes again before the program gets anywhere', 'The timer stops', 'The next interrupt comes at the usual time', 'The CPU halts'],
      answer: 0,
      why: 'The wire stays at 1 as long as the count is past the alarm, so the CPU leaves again right after mret.',
    },
  ],
  'lookup-tables': [
    {
      q: 'What does a 4-input lookup table store?',
      options: ['16 bits, one for each combination of the inputs', '4 gates', 'The last 16 inputs', 'A flip-flop for each input'],
      answer: 0,
      why: 'Four inputs have 16 combinations. The inputs pick a row and the stored bit comes out, so any function of four inputs fits.',
    },
    {
      q: 'y is a & b & c & d & e. How many 4-input tables at least?',
      options: ['1', '2', '3', '5'],
      answer: 1,
      why: 'One table takes four of the wires and gives one back. That one and e go into a second table, which has two inputs to spare.',
    },
    {
      q: 'Why does q <= a; assign y = q ^ b; take two logic cells per bit?',
      options: ['XOR needs two tables', 'In a cell the table comes before the flip-flop, and this XOR comes after it', 'b needs a flip-flop as well', 'assign always takes its own cell'],
      answer: 1,
      why: 'The flip-flop for q takes one cell and leaves its table unused. The XOR needs a table behind that flip-flop, so it goes in another cell.',
    },
  ],
  'the-fpga-build-flow': [
    {
      q: 'Which tool decides where on the chip each cell goes?',
      options: ['Yosys', 'nextpnr', 'icepack', 'openFPGALoader'],
      answer: 1,
      why: 'Yosys works out which cells you need, nextpnr places and wires them, icepack turns that into bits, and openFPGALoader copies the bits over.',
    },
    {
      q: 'The slowest path takes 20 ns. How fast can the clock go?',
      options: ['20 MHz', '50 MHz', '200 MHz', '5 MHz'],
      answer: 1,
      why: '1000 divided by nanoseconds gives megahertz, and 1000 / 20 is 50.',
    },
    {
      q: 'You only changed the pin file. What has to run again?',
      options: ['Everything, from Yosys on', 'nextpnr and what comes after it', 'Only icepack', 'Nothing, just load it again'],
      answer: 1,
      why: 'Yosys never reads the pin file, so the list of cells is still good. nextpnr does read it.',
    },
  ],
  'pin-constraints': [
    {
      q: 'The pin file sends led to a pin with nothing on it. What do the tools say?',
      options: ['Nothing. It builds and loads', 'Yosys gives an error', 'nextpnr gives an error', 'The loader refuses the file'],
      answer: 0,
      why: 'Any free pin is fine as far as the tools know. Only the board\'s schematic says what is soldered to it.',
    },
    {
      q: 'An LED is wired from the supply to an FPGA pin. Which value lights it?',
      options: ['1', '0', 'Either one', 'It needs a clock'],
      answer: 1,
      why: 'Current flows when the pin is at 0, because the other end is at the supply. That is called active-low.',
    },
  ],
  'clock-enables': [
    {
      q: 'You need something to happen 1,000 times a second and clk is 12 MHz. What is the usual way?',
      options: ['posedge on the top bit of a counter', 'A counter that gives a one-clock tick every 12,000 clocks, and if (tick)', 'Lower the crystal\'s speed', 'A chain of flip-flops, each clocked by the one before'],
      answer: 1,
      why: 'Every flip-flop stays on clk, so the tools can check all the paths against one clock. The tick only says which edges count.',
    },
    {
      q: 'A tick stays at 1 for two clocks instead of one. What does a counter with if (tick) do?',
      options: ['Counts two', 'Counts one', 'Stops', 'Counts half'],
      answer: 0,
      why: 'It looks at tick on every clock edge, and it was 1 on two of them.',
    },
    {
      q: 'Why can a clock made from a flip-flop give you wrong values on an FPGA?',
      options: ['It is always slower than 1 MHz', 'It arrives late, over ordinary wires, while the data it samples is already changing', 'Flip-flops can\'t drive other flip-flops', 'Yosys removes it'],
      answer: 1,
      why: 'Real clocks use wires that reach everything at nearly the same moment. A home-made one leaves after clk and takes as long as its route takes.',
    },
  ],
  uart: [
    {
      q: 'There\'s no clock on a serial wire. How does the receiver know when to look?',
      options: ['It looks as fast as it can', 'It counts from the falling edge of each start bit', 'It uses the sender\'s clock', 'It waits for the stop bit and works backwards'],
      answer: 1,
      why: 'Both ends agree on the speed in advance. The start bit gives the edge to count from, and the next byte brings a new one.',
    },
    {
      q: 'Why look in the middle of a bit?',
      options: ['The voltage is highest there', 'It leaves the most room for the two clocks to drift apart', 'It takes fewer flip-flops', 'The start bit is half as long'],
      answer: 1,
      why: 'You have half a bit of room on either side. By the stop bit, 9.5 bits in, that allows about 5% between the two clocks.',
    },
    {
      q: 'Which data bit goes out first?',
      options: ['The highest', 'The lowest', 'Whichever is 1', 'Both ends agree on it each time'],
      answer: 1,
      why: 'd0 comes right after the start bit. On a scope the byte looks back to front.',
    },
  ],
  'video-timing': [
    {
      q: 'Which order do the parts of a line come in?',
      options: ['visible, front porch, sync, back porch', 'visible, back porch, sync, front porch', 'sync, front porch, visible, back porch', 'front porch, visible, sync, back porch'],
      answer: 0,
      why: 'The front porch comes before the pulse and the back porch after it. Then the next line starts.',
    },
    {
      q: 'How do you get the pixel clock of a mode?',
      options: ['Visible pixels times frames a second', 'All clocks in a frame, dark ones too, times frames a second', 'Lines times frames a second', 'It\'s 25 MHz for all of them'],
      answer: 1,
      why: 'The clock runs on through blanking. For 640 × 480 that\'s 800 × 525 clocks a frame.',
    },
    {
      q: 'hsync comes 5 clocks late, and the line keeps its length. What happens to the picture?',
      options: ['It moves 5 pixels to the left', 'It moves 5 pixels to the right', 'It gets 5 pixels narrower', 'Nothing'],
      answer: 0,
      why: 'The monitor counts from the pulse. If that\'s late, 5 pixels have gone by before it starts to draw.',
    },
  ],
  'running-a-module': [
    {
      q: 'Three initial blocks sit in one file. When does the third one start?',
      options: ['After the second ends', 'At time zero, with the others', 'After the first $finish', 'In whatever order the tool likes, but after the clock starts'],
      answer: 1,
      why: 'Every initial block starts at time zero. The order in the file doesn\'t make one wait for another.',
    },
    {
      q: 'A testbench sets a = 1 and calls $display on the very next line, with no delay. y is assign y = a. What does it print for y?',
      options: ['1', 'The old value of y', 'z', 'It depends on the wire\'s length'],
      answer: 1,
      why: 'The block carries on until it waits. The assign only gets to react when the block stops, so put a #1 before you look.',
    },
    {
      q: 'A testbench has always #5 clk = ~clk; and no $finish. What happens?',
      options: ['It stops at the last initial block', 'It stops after one clock', 'It runs until something stops it', 'It won\'t compile'],
      answer: 2,
      why: 'The clock always leaves one more event on the list, so the simulator never runs out of things to do.',
    },
  ],
  'four-valued-logic': [
    {
      q: 'What is 0 & x?',
      options: ['0', 'x', '1', 'z'],
      answer: 0,
      why: 'One 0 on an AND decides the output, so not knowing the other input doesn\'t matter.',
    },
    {
      q: 'sel is x. Which branch does if (sel) a; else b; run?',
      options: ['a', 'b', 'Both', 'Neither'],
      answer: 1,
      why: 'if takes the first branch only when the condition is definitely true. x isn\'t, so the else runs, and nothing warns you.',
    },
    {
      q: 'You never set a reg and never connect a wire. What do they read?',
      options: ['Both x', 'reg x, wire z', 'reg z, wire x', 'Both 0'],
      answer: 1,
      why: 'A variable that was never set is unknown. A net that nobody drives is let go.',
    },
  ],
  'number-literals': [
    {
      q: 'How many bits is 4\'hF?',
      options: ['1', '4', '8', '16'],
      answer: 1,
      why: 'The number before the quote is always the width in bits, whatever the base.',
    },
    {
      q: 'What does 8\'d256 hold?',
      options: ['256', '255', '0', 'It\'s an error'],
      answer: 2,
      why: '256 needs nine bits, a 1 and eight zeros. The 1 is cut off.',
    },
    {
      q: 'What is 100, with no size and no base?',
      options: ['Binary 100, which is 4', 'One hundred, 32 bits wide', 'One hundred, 7 bits wide', 'One hundred, 8 bits wide'],
      answer: 1,
      why: 'With no base it\'s decimal, and with no size every common tool gives it 32 bits.',
    },
  ],
  'vectors-and-slices': [
    {
      q: 'Which bits are a[4 +: 4]?',
      options: ['7 to 4', '4 to 1', '3 to 0', '8 to 4'],
      answer: 0,
      why: 'Start at 4 and take four bits going up: 4, 5, 6 and 7.',
    },
    {
      q: 't is a signed byte. How do you stretch it to 16 bits by hand?',
      options: ['{8\'b0, t}', '{t, 8\'b0}', '{{8{t[7]}}, t}', '{2{t}}'],
      answer: 2,
      why: 'The new top bits have to be copies of the sign bit. Zeros would turn -1 into 255.',
    },
    {
      q: 'How many gates does y = {a[3:0], a[7:4]} take?',
      options: ['None', '4', '8', '16'],
      answer: 0,
      why: 'It only says which wire goes where.',
    },
  ],
  'module-instances': [
    {
      q: 'In .cin(c1), which name belongs to the module being instantiated?',
      options: ['cin', 'c1', 'Both', 'Neither'],
      answer: 0,
      why: 'The dot goes with the port\'s own name. The brackets hold the wire out here.',
    },
    {
      q: 'You misspell a wire in a port connection. What does plain Verilog do?',
      options: ['Stops with an error', 'Makes a new 1-bit wire with that name', 'Leaves the port out', 'Picks the closest name'],
      answer: 1,
      why: 'It\'s called an implicit net. `default_nettype none turns it into an error, which is what you want.',
    },
    {
      q: 'You connect ports by position and someone adds a port in the middle of the module. What happens to your instance?',
      options: ['Nothing', 'Every connection after it moves along by one', 'It won\'t compile, in every tool', 'The new port gets 0'],
      answer: 1,
      why: 'The order is all it has to go on. Named connections don\'t care where a port is in the list.',
    },
  ],
  'operators': [
    {
      q: 'What does status & 4\'b0011 == 4\'b0011 work out first?',
      options: ['The &', 'The ==', 'Left to right, so the &', 'It\'s an error without brackets'],
      answer: 1,
      why: '== binds tighter than &, in Verilog as in C. The two constants are compared first, so you end up with bit 0 of status.',
    },
    {
      q: 'Which of these takes no gates: a << 3, a << b, or a + 1?',
      options: ['a << 3', 'a << b', 'a + 1', 'All of them take some'],
      answer: 0,
      why: 'A shift by a fixed amount only says which wire goes where. When the distance can change, it takes switches.',
    },
    {
      q: 'What is !8\'d4?',
      options: ['8\'d251', '1\'b0', '1\'b1', '8\'d0, eight bits wide'],
      answer: 1,
      why: '! asks whether the whole value is zero. 4 isn\'t, so the answer is a single 0. It\'s ~ that flips every bit.',
    },
  ],
  'expression-widths': [
    {
      q: 'a and b are 8 bits, y is 9 bits. Does assign y = a + b; keep the carry?',
      options: ['Yes, because y counts towards the width', 'No, a + b is 8 bits', 'Only if you write {a + b}', 'Only for signed numbers'],
      answer: 0,
      why: 'The left side takes part in picking the width, so both sides are stretched to 9 bits before the sum.',
    },
    {
      q: 'a and b are 8 bits, y is 9 bits. What about assign y = {a + b}; ?',
      options: ['The carry is kept', 'The carry is lost', 'It\'s an error', 'y becomes x'],
      answer: 1,
      why: 'Braces keep their inside to themselves. In there the sum is 8 bits wide, and the ninth bit of y gets a 0.',
    },
    {
      q: 'How many bits does the product of two 8-bit numbers need?',
      options: ['8', '9', '16', '32'],
      answer: 2,
      why: '255 times 255 is 65,025, which takes 16 bits. A product needs as many bits as both sides together.',
    },
  ],
  'signed-arithmetic': [
    {
      q: 's is signed and holds -1. u is unsigned and holds 1. What is s < u?',
      options: ['True', 'False', 'x', 'An error'],
      answer: 1,
      why: 'One unsigned side makes both unsigned, so -1 is read as the largest number there is.',
    },
    {
      q: 't is signed [7:0]. Is t[7:0] signed?',
      options: ['Yes, it has every bit of t', 'No, any slice is unsigned', 'Only if the top bit is 1', 'Only in a comparison'],
      answer: 1,
      why: 'A part-select is always unsigned, even when it takes the whole thing.',
    },
    {
      q: 'What does >>> bring in from the left of an unsigned value?',
      options: ['Zeros', 'Ones', 'Copies of the top bit', 'x'],
      answer: 0,
      why: 'It only copies the top bit when the value is signed. Otherwise it\'s the same as >>.',
    },
  ],
  'sensitivity-lists': [
    {
      q: 'What does @(*) wait for?',
      options: ['Any signal in the design', 'Any signal the block reads', 'Any clock edge', 'Any signal the block sets'],
      answer: 1,
      why: 'It builds the list from what\'s read in the block, so you can\'t forget one.',
    },
    {
      q: 'done is already 1. What does @(posedge done) do?',
      options: ['Goes straight on', 'Waits for done to go to 0 and back to 1', 'Goes on after one clock', 'Gives an error'],
      answer: 1,
      why: '@ waits for a change. To ask whether it\'s 1 right now, use wait (done).',
    },
    {
      q: 'What happens with always y = a & b; and no @ or #?',
      options: ['It acts like a gate', 'It runs once', 'It loops at time zero and the simulator hangs', 'y stays x'],
      answer: 2,
      why: 'always starts over as soon as it ends. With nothing to wait for, time never moves on.',
    },
  ],
  'cases-and-latches': [
    {
      q: 'In an always @(*) block, what does a missing else give you?',
      options: ['A 0', 'An x', 'A latch', 'An error'],
      answer: 2,
      why: 'On the path where nothing sets the output, it has to keep its old value. That takes memory.',
    },
    {
      q: 'Which kind of case should you never use in a design?',
      options: ['case', 'casez', 'casex', 'case with a default'],
      answer: 2,
      why: 'casex skips x bits in the value too, so an unknown input picks a line as if it were known.',
    },
    {
      q: 'What\'s the simplest way to rule out latches in a block?',
      options: ['Give every output a value on the first lines', 'Use casex', 'Add #0', 'Put every output in the sensitivity list'],
      answer: 0,
      why: 'After that, no path through the block can leave an output unset.',
    },
  ],
  'the-event-queue': [
    {
      q: 'When does a value set with <= take effect?',
      options: ['At once', 'When every block has stopped, in the same moment', 'One time unit later', 'At the next clock edge'],
      answer: 1,
      why: 'It waits in a queue that\'s emptied once nothing else is left to run. Time hasn\'t moved.',
    },
    {
      q: 'Which one prints the value a signal settles at?',
      options: ['$display', '$strobe', '$write', '$time'],
      answer: 1,
      why: '$strobe prints at the very end of the moment, after the queued values have landed.',
    },
    {
      q: 'How much simulated time does a delta cycle take?',
      options: ['1 ns', 'One time unit', 'One clock', 'None'],
      answer: 3,
      why: 'It\'s one more round of work within the same moment.',
    },
  ],
  'race-conditions': [
    {
      q: 'Two always blocks wait on the same clock edge. Which runs first?',
      options: ['The one written first', 'The one written last', 'The standard doesn\'t say', 'Both at exactly the same time'],
      answer: 2,
      why: 'Any order is allowed, and it can change from edge to edge. Your design mustn\'t depend on it.',
    },
    {
      q: 'What does <= change about a race between clocked blocks?',
      options: ['It fixes the order of the blocks', 'Everyone reads before anyone writes, so the order doesn\'t matter', 'It delays one block by a clock', 'Nothing'],
      answer: 1,
      why: 'The new values only land after all the blocks have run.',
    },
    {
      q: 'Two blocks both set q with <= on the same edge. Is that safe?',
      options: ['Yes, <= prevents races', 'No, the last one to run wins, and you don\'t know which that is', 'Yes, if they\'re in one file', 'Only with a reset'],
      answer: 1,
      why: '<= protects the reading, not two writers. Set each variable from one block.',
    },
  ],
  loops: [
    {
      q: 'A for loop with 16 rounds in an always @(*) block. How many clocks does it take?',
      options: ['None, it\'s 16 copies of logic', '16', '1', '15'],
      answer: 0,
      why: 'The tool unrolls it while building. The rounds exist side by side.',
    },
    {
      q: 'Why does this never end?  reg [2:0] i;  for (i = 0; i < 8; i = i + 1)',
      options: ['i starts as x', '3 bits can\'t hold 8, so i goes from 7 to 0', 'for needs a clock', 'i is signed'],
      answer: 1,
      why: 'i is always less than 8. Use an integer for loop counters.',
    },
    {
      q: 'What does repeat (10) @(posedge clk); do?',
      options: ['Builds ten flip-flops', 'Lets ten clock edges go by', 'Runs the clock ten times faster', 'Waits 10 ns'],
      answer: 1,
      why: 'A loop with a wait in it takes time. You\'ll see this one in nearly every test.',
    },
  ],
  'resets-and-enables': [
    {
      q: 'What makes a reset asynchronous in Verilog?',
      options: ['The word async', 'The reset is in the list at the top, next to the clock edge', 'Using = instead of <=', 'Putting if (rst) last'],
      answer: 1,
      why: 'always @(posedge clk or posedge rst). The block then wakes up for the reset itself, clock or no clock.',
    },
    {
      q: 'In a clocked block, a is set in both the reset branch and the else, b only in the else. What does b do during reset?',
      options: ['Goes to 0', 'Holds its value, which takes an enable', 'Keeps following its input', 'Becomes x'],
      answer: 1,
      why: 'The block says nothing about b in that branch, so b holds. Give registers without a reset a block of their own.',
    },
    {
      q: 'Which end of an asynchronous reset has to be lined up with the clock?',
      options: ['The start', 'The end', 'Both', 'Neither'],
      answer: 1,
      why: 'If it lets go right at an edge, some flip-flops catch that edge and others don\'t.',
    },
  ],
  'state-machine-styles': [
    {
      q: 'In one clocked block, the line for state RUN says motor <= 1. When does motor go on?',
      options: ['Together with the state', 'One clock after the state becomes RUN', 'One clock before', 'At once, with no clock'],
      answer: 1,
      why: 'The block has to find itself in RUN at an edge before it can act on it.',
    },
    {
      q: 'How do you get a registered output that changes together with the state?',
      options: ['Work it out from next', 'Work it out from state', 'Use a latch', 'Use #0'],
      answer: 0,
      why: 'next already holds the coming state just before the edge, so both flip-flops change at once.',
    },
    {
      q: 'Which outputs should come straight out of a flip-flop?',
      options: ['All of them, always', 'Those that leave the clocked world: pins, motors, resets', 'None', 'Only the ones wider than a bit'],
      answer: 1,
      why: 'Gates can glitch for a moment after the edge. A flip-flop further on won\'t notice. A motor or a pin might.',
    },
  ],
  'memory-arrays': [
    {
      q: 'What is reg [7:0] mem [0:255];',
      options: ['256 words of 8 bits', '8 words of 256 bits', 'A 256-bit register', 'A 2,048-word memory'],
      answer: 0,
      why: 'The width comes before the name, and the number of words after it.',
    },
    {
      q: 'Why did a big memory turn into thousands of flip-flops?',
      options: ['It was read without a clock, or cleared by a loop', 'It used $readmemh', 'It had too few words', 'It used <='],
      answer: 0,
      why: 'A RAM block opens one row per clock edge. Anything that needs more than that can\'t be a RAM block.',
    },
    {
      q: 'At one edge you write word 5 and read word 5, both with <=. What do you read?',
      options: ['The new word', 'The old word', 'x', '0'],
      answer: 1,
      why: 'All the reading happens before any <= lands. The new word is there from the next edge.',
    },
  ],
};

/** Pick a card for a skill, avoiding the one shown last time (index stored by the caller). */
export function pick(id, lastIndex = -1) {
  const list = cards[id];
  if (!list?.length) return null;
  if (list.length === 1) return { card: list[0], index: 0 };
  const avoid = lastIndex >= 0 && lastIndex < list.length;
  let i = Math.floor(Math.random() * (list.length - (avoid ? 1 : 0)));
  if (avoid && i >= lastIndex) i += 1;
  return { card: list[i], index: i };
}
