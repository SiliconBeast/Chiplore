---
title: Test a queue
kind: test
order: 3
difficulty: medium
tags: [fifo, memory]
top: queue
clock: clk
summary: Five ways to break a FIFO. A test that pushes one and pops one finds none of them.
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: empty" }
  - { name: wr, dir: in, about: "Push din (ignored when full)" }
  - { name: din, dir: in, width: 8, about: "Data to push" }
  - { name: rd, dir: in, about: "Pop (ignored when empty)" }
  - { name: dout, dir: out, width: 8, about: "Oldest entry, valid while not empty" }
  - { name: full, dir: out, about: "Four entries stored" }
  - { name: empty, dir: out, about: "Nothing stored" }
design: |
  module queue (
    input  wire       clk,
    input  wire       rst,
    input  wire       wr,
    input  wire [7:0] din,
    input  wire       rd,
    output wire [7:0] dout,
    output wire       full,
    output wire       empty
  );
    reg [7:0] mem [0:3];
    reg [1:0] wp, rp;
    reg [2:0] count;

    wire do_wr = wr && !full;
    wire do_rd = rd && !empty;

    assign full  = (count == 3'd4);
    assign empty = (count == 3'd0);
    assign dout  = mem[rp];

    always @(posedge clk) begin
      if (rst) begin
        wp    <= 2'd0;
        rp    <= 2'd0;
        count <= 3'd0;
      end else begin
        if (do_wr) begin
          mem[wp] <= din;
          wp      <= wp + 2'd1;
        end
        if (do_rd) rp <= rp + 2'd1;

        if (do_wr && !do_rd)      count <= count + 3'd1;
        else if (do_rd && !do_wr) count <= count - 3'd1;
      end
    end
  endmodule
bugs:
  - id: overwrite
    title: "Pushes when it's full"
    nudge: "What does your test do once `full` is high?"
    edit: [{ from: "do_wr = wr && !full", to: "do_wr = wr" }]
  - id: underflow
    title: "Pops when it's empty"
    nudge: "What does your test do once `empty` is high?"
    edit: [{ from: "do_rd = rd && !empty", to: "do_rd = rd" }]
  - id: miscount
    title: "Loses count on a push and pop together"
    nudge: "Has your test ever raised `wr` and `rd` on the same clock?"
    edit: [{ from: "if (do_wr && !do_rd) ", to: "if (do_wr) " }]
  - id: short-lap
    title: "The write pointer skips the last slot"
    nudge: "How many entries has your test stored at once, and did it check each one on the way out?"
    edit: [{ from: "wp      <= wp + 2'd1", to: "wp      <= (wp == 2'd2) ? 2'd0 : wp + 2'd1" }]
  - id: early-full
    title: "Says full after three"
    nudge: "At exactly how many entries should `full` go high? Check it one entry before, too."
    edit: [{ from: "count == 3'd4", to: "count == 3'd3" }]
starter: |
  module tb;
    logic clk = 0;
    always #5 clk = ~clk;

    logic rst, wr, rd, full, empty;
    logic [7:0] din, dout;
    queue dut (.clk(clk), .rst(rst), .wr(wr), .din(din), .rd(rd),
               .dout(dout), .full(full), .empty(empty));

    byte unsigned model[$];   // what should be inside

    // One clock. The model does what the design should do, then we compare.
    task step(input logic w, input logic r, input logic [7:0] d);
      wr = w; rd = r; din = d;
      // TODO: update the model: push_back(d), pop_front()
      @(negedge clk);
      // TODO: compare empty, full and dout with the model
    endtask

    initial begin
      rst = 1; wr = 0; rd = 0; din = 0;
      repeat (2) @(negedge clk);
      rst = 0;

      step(1, 0, 8'h11);
      if (empty) $error("still empty after a push");
      if (dout !== 8'h11) $error("dout is %h, should be 11", dout);
      step(0, 1, 8'h00);
      if (!empty) $error("not empty after popping the only entry");

      $finish;
    end
  endmodule
solution: |
  module tb;
    logic clk = 0;
    always #5 clk = ~clk;

    logic rst, wr, rd, full, empty;
    logic [7:0] din, dout;
    queue dut (.clk(clk), .rst(rst), .wr(wr), .din(din), .rd(rd),
               .dout(dout), .full(full), .empty(empty));

    byte unsigned model[$];

    task step(input logic w, input logic r, input logic [7:0] d);
      automatic bit push = w && model.size() < 4;
      automatic bit pop  = r && model.size() > 0;
      wr = w; rd = r; din = d;
      if (pop)  void'(model.pop_front());
      if (push) model.push_back(d);
      @(negedge clk);
      if (empty !== (model.size() == 0)) $error("empty is %b with %0d stored", empty, model.size());
      if (full  !== (model.size() == 4)) $error("full is %b with %0d stored", full, model.size());
      if (model.size() > 0 && dout !== model[0]) $error("dout is %h, should be %h", dout, model[0]);
    endtask

    initial begin
      rst = 1; wr = 0; rd = 0; din = 0;
      repeat (2) @(negedge clk);
      rst = 0;

      for (int i = 0; i < 6; i++) step(1, 0, 8'h10 + i);  // fill it, then push two more
      for (int i = 0; i < 6; i++) step(0, 1, 8'h00);      // drain it, then pop two more
      repeat (300) step($urandom_range(0, 1), $urandom_range(0, 1), $urandom_range(0, 255));
      $finish;
    end
  endmodule
hints:
  - "Finish `step` first. `model` is a SystemVerilog queue: `model.push_back(d)`, `model.pop_front()`, `model.size()`, and `model[0]` is the oldest entry."
  - "Decide what will happen from the model's size *before* the clock: push only if it holds fewer than 4, pop only if it holds more than 0."
  - "After the clock, three comparisons: `empty` against size 0, `full` against size 4, `dout` against `model[0]` if there is one."
  - "With the model in place, the stimulus is easy. Push six, pop six, then a few hundred random steps with `$urandom_range(0, 1)`."
skills: ["Self-checking tests", "Reference models"]
debrief: |
  Once the model is right, you stop writing expected values by hand. You can throw anything at the design, and every clock is checked. That's the shape of nearly all real verification: a simple model next to the complicated thing, and a comparison that never stops.

  Random steps alone find all five here. The directed part still earns its place. Filling past full and draining past empty happens in the first dozen clocks, so when one of those breaks you get a short, readable failure and not one 200 clocks in.
learn: { title: "Scoreboard a FIFO", href: "/learn/verification/scoreboard-a-fifo/" }
---

A 4-entry queue, one byte per entry.

- Push on an edge with `wr` high and the queue not full. Pop on an edge with `rd` high and not empty. Both can happen on the same edge.
- `dout` shows the oldest entry. While the queue is empty it means nothing, so don't check it.
- `full` means four entries, `empty` means none.
