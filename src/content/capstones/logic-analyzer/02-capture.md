---
title: Keep what happened before the trigger
topic: "a circular capture buffer in Verilog"
capstone: logic-analyzer
stage: 2
top: la_capture
clock: clk
summary: "A circular buffer that never stops recording until the trigger says when, so you see the lead-up too."
ports:
  - { name: clk, dir: in, about: "Sample clock" }
  - { name: rst, dir: in, about: "Synchronous reset" }
  - { name: arm, dir: in, about: "One-cycle pulse: arm the trigger and start a new capture" }
  - { name: probe, dir: in, width: 4, about: "The four wires being recorded" }
  - { name: mask, dir: in, width: 4, about: "Trigger mask, passed to your la_trigger" }
  - { name: value, dir: in, width: 4, about: "Trigger value, passed to your la_trigger" }
  - { name: rd_addr, dir: in, width: 4, about: "Which stored sample to read, 0 = oldest" }
  - { name: rdata, dir: out, width: 4, about: "That sample, once done; 0 before" }
  - { name: done, dir: out, about: "1 once the capture has stopped" }
starter: |
  module la_capture (
    input  wire       clk,
    input  wire       rst,
    input  wire       arm,
    input  wire [3:0] probe,
    input  wire [3:0] mask,
    input  wire [3:0] value,
    input  wire [3:0] rd_addr,
    output wire [3:0] rdata,
    output reg        done
  );
    wire trig, triggered;
    la_trigger t (.clk(clk), .rst(rst), .arm(arm), .probe(probe), .mask(mask),
                  .value(value), .trig(trig), .triggered(triggered));

    reg [3:0] mem [0:15];
    reg [3:0] wp;

    always @(posedge clk) begin
      if (rst) begin
        wp   <= 4'd0;
        done <= 1'b0;
      end else if (arm) begin
        done <= 1'b0;
      end else if (!done) begin
        mem[wp] <= probe;
        wp      <= wp + 4'd1;
        if (trig) done <= 1'b1;     // stops right away: nothing after the trigger
      end
    end

    assign rdata = done ? mem[wp + rd_addr] : 4'd0;
  endmodule
solution: |
  module la_capture (
    input  wire       clk,
    input  wire       rst,
    input  wire       arm,
    input  wire [3:0] probe,
    input  wire [3:0] mask,
    input  wire [3:0] value,
    input  wire [3:0] rd_addr,
    output wire [3:0] rdata,
    output reg        done
  );
    wire trig, triggered;
    la_trigger t (.clk(clk), .rst(rst), .arm(arm), .probe(probe), .mask(mask),
                  .value(value), .trig(trig), .triggered(triggered));

    reg [3:0] mem [0:15];
    reg [3:0] wp;          // next slot to write; once stopped, also the oldest sample
    reg [2:0] left;        // samples still to take after the trigger
    reg       counting;

    always @(posedge clk) begin
      if (rst) begin
        wp       <= 4'd0;
        done     <= 1'b0;
        counting <= 1'b0;
      end else begin
        if (!done) begin
          mem[wp] <= probe;                // record every cycle, overwriting the oldest
          wp      <= wp + 4'd1;
        end
        if (arm) begin
          done     <= 1'b0;
          counting <= 1'b0;
        end else if (trig) begin
          counting <= 1'b1;                // this write is the 1st of 7 after the match
          left     <= 3'd5;
        end else if (counting) begin
          if (left == 3'd0) begin          // that was the 7th: stop
            done     <= 1'b1;
            counting <= 1'b0;
          end else begin
            left <= left - 3'd1;
          end
        end
      end
    end

    // wp points at the oldest sample once we stop, and 4 bits wrap for free.
    assign rdata = done ? mem[wp + rd_addr] : 4'd0;
  endmodule
hints:
  - "Write a sample every cycle while not done, and let the write pointer wrap. The buffer always holds the last 16 samples."
  - "trig arrives one cycle after the matching sample was written. So when you see trig, the match is already in the buffer, one slot behind wp."
  - "You need 7 more writes after the match, and the write on the trig cycle is the first of them. A small down-counter does it."
  - "Once you stop, wp is the slot after the newest sample, which is the oldest one. Read at wp + rd_addr."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1, arm: 0, probe: 0, mask: 15, value: 9, rd_addr: 0 } }
  - { name: "Fill the buffer, then arm", cycles: 20, set: { rst: 0, arm: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0] }, probe: { seq: [1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4] } } }
  - { name: "The trigger fires, capture runs on and stops", cycles: 20, set: { probe: { seq: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0, 1, 2, 3, 4] } } }
  - { name: "Read back all 16 samples, oldest first", cycles: 16, set: { probe: 3, rd_addr: { seq: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] } } }
  - { name: "Armed again mid-recording, just before a match: no gap", cycles: 40, set: { arm: { at: [0, 12] }, probe: { seq: [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 0, 9, 1, 2, 3, 4] }, rd_addr: count } }
  - { name: "Arm again, random traffic", cycles: 400, set: { arm: { seq: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, probe: random, rd_addr: random } }
  - { name: "Random soak", cycles: 2000, set: { arm: random, probe: random, rd_addr: random, mask: random, value: random } }
payoff: { kind: analyzer, show: capture }
skills: ["Counters", "Clocks and edges"]
debrief: |
  The trick that makes a logic analyzer useful is that it records *before* it knows what it's waiting for. It can't go back in time, so it never stops writing, and the trigger only decides when to stop. Half the buffer ends up before the moment and half after, which is usually what you want when you're asking "what caused that?"

  The pointer arithmetic is free because the buffer is a power of two long: a 4-bit pointer wraps at 16 by itself, and so does wp + rd_addr. Every waveform you've looked at on this site was captured the same way, just with more samples.
---

Last stage's trigger tells you *when*. This stage decides *what you keep*. Your `la_trigger` from stage 1 is compiled in next to this file, so use it.

Keep the last 16 samples of `probe` in a 16-entry memory:

- While not `done`, write `probe` into the memory on **every** clock edge, at a write pointer that counts up and wraps from 15 to 0.
- When the trigger fires, keep going for 7 more samples, then stop and set `done`. The sample that matched should end up at `rd_addr` 8, with 8 samples before it and 7 after.
- Count carefully: `trig` comes out one cycle after the matching sample went in, so the write on the cycle `trig` is high is the first of the 7.
- Once `done`, `rdata` is the sample at `rd_addr`, counting from the **oldest** one as 0. Before `done`, `rdata` is 0.
- `arm` clears `done` and arms the trigger (pass it straight through). Recording carries on from wherever the pointer was, and if you arm it while it's still recording, that cycle's sample is written like any other: a gap would put two samples side by side that never were.
- `rst` clears `done` and puts the write pointer back at 0.

The wave tab shows your capture next to ours. After you pass, the samples you read back are the picture a logic analyzer draws.
