---
title: Both lights are green
topic: "fix a traffic light with formal verification"
kind: fix
order: 3
difficulty: easy
summary: A crossing that passed its test bench and still shows two green lights now and then. The proof shows you when.
top: crossing
given: |
  initial assume (rst);
  always @(posedge clk) if (!rst) begin
    never_both: assert (!(main_go && side_go));
    main_runs:  cover  (main_go);
    side_runs:  cover  (side_go);
  end
starter: |
  // Main road and side road. The side road only gets a turn
  // when a car waits there. An ambulance gets the main road
  // straight away.
  module crossing (
    input  wire clk,
    input  wire rst,
    input  wire car,         // somebody waits on the side road
    input  wire ambulance,
    output reg  main_go,
    output reg  side_go
  );
    reg [2:0] t;
    always @(posedge clk)
      if (rst) begin
        main_go <= 1;
        side_go <= 0;
        t       <= 0;
      end else begin
        t <= t + 1;
        if (main_go && car && t == 7) begin
          main_go <= 0;
        end
        if (!main_go && !side_go) begin
          side_go <= 1;
          t       <= 0;
        end
        if (side_go && t == 5) begin
          side_go <= 0;
          main_go <= 1;
          t       <= 0;
        end
        if (ambulance) begin
          main_go <= 1;
        end
      end
  endmodule
solution: |
  // Main road and side road. The side road only gets a turn
  // when a car waits there. An ambulance gets the main road
  // straight away.
  module crossing (
    input  wire clk,
    input  wire rst,
    input  wire car,         // somebody waits on the side road
    input  wire ambulance,
    output reg  main_go,
    output reg  side_go
  );
    reg [2:0] t;
    always @(posedge clk)
      if (rst) begin
        main_go <= 1;
        side_go <= 0;
        t       <= 0;
      end else begin
        t <= t + 1;
        if (main_go && car && t == 7) begin
          main_go <= 0;
        end
        if (!main_go && !side_go) begin
          side_go <= 1;
          t       <= 0;
        end
        if (side_go && t == 5) begin
          side_go <= 0;
          main_go <= 1;
          t       <= 0;
        end
        if (ambulance) begin
          main_go <= 1;
          side_go <= 0;
        end
      end
  endmodule
hints:
  - "Read the waves backwards from the red mark. Which input is 1 on the clock before both lights go on?"
  - "The ambulance turns the main road green. Nothing in that branch says a word about the side road."
learn: { title: Proving instead of testing, href: /learn/verification/proving-instead-of-testing/ }
skills: ["Properties"]
debrief: |
  The last assignment in an always block wins, and the ambulance branch only assigned one of the two lights. If the side road was green at that moment, it stayed green.

  Two one-line rules caught it. Look at the covers too. A crossing that keeps both roads red forever also never shows two greens, and it would pass the assert without complaint. `cover` is how you make sure your design still does something.
---
The test bench ran for an hour and the crossing was fine. Then somebody drove an ambulance past it.

The rules on the second tab say what has to hold, and you can't change them. Press Prove to get the shortest run that ends with both roads green, then fix the design.
