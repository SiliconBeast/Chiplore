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
