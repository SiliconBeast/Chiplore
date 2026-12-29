---
title: Wolf, goat and cabbage
topic: "assume and assert with a puzzle"
kind: reach
order: 2
difficulty: easy
summary: The old river puzzle, as a circuit with four flip-flops. Tell the solver what mustn't happen and it finds the seven crossings.
top: river
given: |
  // One crossing per clock. The farmer always goes, and can
  // take one thing along. 0 is this side, 1 is the far side.
  module river (
    input  wire       clk,
    input  wire       rst,
    input  wire [1:0] take,     // 0 nothing, 1 wolf, 2 goat, 3 cabbage
    output wire       eaten,
    output wire       across
  );
    reg farmer, wolf, goat, cabbage;
    always @(posedge clk)
      if (rst) {farmer, wolf, goat, cabbage} <= 4'b0000;
      else begin
        farmer <= !farmer;
        if (take == 1 && wolf    == farmer) wolf    <= !farmer;
        if (take == 2 && goat    == farmer) goat    <= !farmer;
        if (take == 3 && cabbage == farmer) cabbage <= !farmer;
      end
    assign eaten  = (goat == wolf    && goat != farmer)
                 || (goat == cabbage && goat != farmer);
    assign across = farmer && wolf && goat && cabbage;
  endmodule
starter: |
  initial assume (rst);

  // One rule for the solver to live by, and one for it to break.
  always @(posedge clk) if (!rst) begin

  end
solution: |
  initial assume (rst);

  // One rule for the solver to live by, and one for it to break.
  always @(posedge clk) if (!rst) begin
    assume (!eaten);
    stuck: assert (!across);
  end
goal:
  signal: across
  title: Everybody gets across
  never: [eaten]
  neverTitle: Nobody gets eaten on the way
  cheat: The solver took a run where something got eaten, because nothing told it not to. That's what assume is for.
  elsewhere: That run stops before everybody is across. Assert that `across` never happens.
hints:
  - "Start with the claim: `stuck: assert (!across);`. Prove it and look at the goat in the waves."
  - "`assume (!eaten);` tells the solver to leave out every run where something is eaten."
learn: { title: What you may assume, href: /learn/verification/what-you-may-assume/ }
skills: ["Assumptions and cover"]
debrief: |
  Seven crossings, and it's the shortest answer there is. The solver tries runs of 1 clock, then 2, then 3, so the first one it finds can't be beaten.

  `assume` and `assert` look alike and do opposite jobs. An assert is a promise the design has to keep. An assume is a promise the rest of the world makes, and the solver never checks it. Leave out a true one and you get counterexamples that can't happen. Put in a false one and you prove things that aren't true.

  Open the map: sixteen states, and the ones where something is eaten are dark, because your assume took them away.
---
A farmer has to get a wolf, a goat and a cabbage across a river. The boat holds the farmer and one of them. Left alone, the wolf eats the goat, and the goat eats the cabbage.

Here it's a circuit: four flip-flops, one crossing per clock. Get everybody across without telling the solver how. It needs two things from you: something it has to respect, and something to prove wrong.
