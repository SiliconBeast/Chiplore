// Review cards: short recall questions that relock a drifting skill.
// Keyed by skill id (skillId() of the name in courses.js). Two to five cards per skill is plenty;
// the review page picks one you haven't seen most recently.
//
// Write them like a friend quizzing you before an exam: one idea per card, no trick wording,
// and a `why` that teaches something even when you got it right. See docs/mastery.md.

export const cards = {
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
