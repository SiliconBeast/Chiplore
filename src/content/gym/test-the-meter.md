---
title: Test a parking meter
kind: test
order: 0.5
difficulty: warmup
tags: [stimulus, counter]
top: meter
clock: clk
summary: The checks are written and they're right. All this test needs is somebody to put coins in.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: no time left" }
  - { name: coin, dir: in, about: "A coin, worth 10 minutes" }
  - { name: minute, dir: in, about: "A minute has gone by" }
  - { name: left, dir: out, width: 6, about: "Minutes left, 0 to 60" }
  - { name: expired, dir: out, about: "1 when there's no time left" }
design: |
  module meter (
    input  wire       clk,
    input  wire       rst,
    input  wire       coin,
    input  wire       minute,
    output reg  [5:0] left,
    output wire       expired
  );
    wire [6:0] sum  = left + (coin ? 7'd10 : 7'd0);
    wire [5:0] full = (sum > 7'd60) ? 6'd60 : sum[5:0];

    always @(posedge clk)
      if (rst)                         left <= 6'd0;
      else if (minute && full != 6'd0) left <= full - 6'd1;
      else                             left <= full;

    assign expired = (left == 6'd0);
  endmodule
bugs:
  - id: double
    title: "Two coins in a row count as one"
    nudge: "Has anybody put in two coins, one straight after the other?"
    edit:
      - { from: "wire [6:0] sum  = left + (coin ?", to: "reg        last;\n  always @(posedge clk) last <= coin;\n  wire [6:0] sum  = left + (coin && !last ?" }
  - id: both
    title: "A coin and a minute on the same clock: the minute is forgotten"
    nudge: "Coins and minutes don't wait for each other. Did they ever come on the same clock?"
    edit: [{ from: "(minute && full != 6'd0)", to: "(minute && !coin && full != 6'd0)" }]
  - id: overpaid
    title: "A coin at 55 minutes leaves you with 1"
    nudge: "How full was the meter when the last coin went in? Exactly 60 isn't the only full there is."
    edit: [{ from: "(sum > 7'd60)", to: "(left == 6'd60)" }]
  - id: below
    title: "Goes from 0 to 63"
    nudge: "The time runs out. The minutes keep coming. Did yours?"
    edit: [{ from: "(minute && full != 6'd0)", to: "(minute)" }]
  - id: halfway
    title: "Jumps up at 32 on the way down"
    nudge: "How far down did the meter ever run from a full hour?"
    edit: [{ from: "full - 6'd1", to: "{full[5], full[4:0] - 5'd1}" }]
starter: |
  module tb;
    logic clk = 0;
    always #5 clk = ~clk;

    logic rst, coin, minute, expired;
    logic [5:0] left;
    meter dut (.clk(clk), .rst(rst), .coin(coin), .minute(minute), .left(left), .expired(expired));

    // What the meter should say. This part is done, and it's right.
    int want = 0;
    always @(posedge clk)
      if (rst) want = 0;
      else begin
        if (coin) want = want + 10;
        if (want > 60) want = 60;
        if (minute && want > 0) want = want - 1;
      end
    always @(negedge clk) begin
      if (left !== want) $error("left is %0d, should be %0d", left, want);
      if (expired !== (want == 0)) $error("expired is %b with %0d minutes left", expired, want);
    end

    // One clock with these inputs.
    task go(input logic c, input logic m);
      coin = c; minute = m;
      @(negedge clk);
    endtask

    initial begin
      rst = 1; go(0, 0); go(0, 0);
      rst = 0;

      go(1, 0);              // one coin
      go(0, 0);
      repeat (3) go(0, 1);   // three minutes
      // Your turn.

      $finish;
    end
  endmodule
solution: |
  module tb;
    logic clk = 0;
    always #5 clk = ~clk;

    logic rst, coin, minute, expired;
    logic [5:0] left;
    meter dut (.clk(clk), .rst(rst), .coin(coin), .minute(minute), .left(left), .expired(expired));

    // What the meter should say. This part is done, and it's right.
    int want = 0;
    always @(posedge clk)
      if (rst) want = 0;
      else begin
        if (coin) want = want + 10;
        if (want > 60) want = 60;
        if (minute && want > 0) want = want - 1;
      end
    always @(negedge clk) begin
      if (left !== want) $error("left is %0d, should be %0d", left, want);
      if (expired !== (want == 0)) $error("expired is %b with %0d minutes left", expired, want);
    end

    // One clock with these inputs.
    task go(input logic c, input logic m);
      coin = c; minute = m;
      @(negedge clk);
    endtask

    initial begin
      rst = 1; go(0, 0); go(0, 0);
      rst = 0;

      repeat (2) go(0, 1);    // minutes with nothing paid
      repeat (6) go(1, 0);    // fill it, one coin straight after another
      repeat (5) go(0, 1);
      go(1, 0);               // a coin at 55
      go(1, 1);               // both at once
      repeat (65) go(0, 1);   // all the way down, and past the end
      go(1, 1);
      repeat (300) go($urandom_range(0, 9) == 0, $urandom_range(0, 1) == 1);
      $finish;
    end
  endmodule
hints:
  - "Don't touch the checks. They complain by themselves the moment the meter is wrong. Your job is to get it into trouble."
  - "Write down the odd moments: nothing paid, nearly full, completely full, a coin and a minute together, two coins in a row."
  - "`repeat (6) go(1, 0);` is six coins, one straight after another. `repeat (65) go(0, 1);` runs a full meter all the way down and a bit further."
skills: ["Stimulus"]
debrief: |
  You didn't write a single check, and it found five bugs. The checks were good from the start. They just never got to see anything interesting.

  That's the trap with a self-checking test: it's green, so it looks finished. A green test only says that nothing went wrong **in the situations you tried**. The last line of our version throws in 300 random clocks for that reason. Random is good at combinations nobody thinks of. It's bad at long quiet stretches, so the run down from a full hour is written by hand.
learn: { title: "What a testbench does", href: "/learn/verification/what-a-testbench-does/" }
---

A parking meter. It shows how many minutes are left.

- Every clock with `coin` up is one coin, worth 10 minutes. Two clocks in a row are two coins.
- It never shows more than 60. Whatever you pay on top of that is gone.
- Every clock with `minute` up takes one minute off, unless there's nothing left.
- If both come on the same clock, the coin counts first and then the minute.
- `expired` is 1 when `left` is 0.

The testbench already knows the right answer at every moment and complains when the meter disagrees. What's missing is the **stimulus**: the coins and the minutes. Add calls to `go` until all five broken meters are caught.
