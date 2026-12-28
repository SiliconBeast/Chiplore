---
title: A pointer that's safe to send across
topic: "a Gray code counter in Verilog"
capstone: async-fifo
stage: 1
top: gray_ptr
clock: clk
summary: "A counter that also gives its value in Gray code, where only one bit changes at a time."
ports:
  - { name: clk, dir: in, about: "This side's clock" }
  - { name: rst, dir: in, about: "Synchronous reset: both outputs to 0" }
  - { name: inc, dir: in, about: "1 = move the pointer on by one this cycle" }
  - { name: bin, dir: out, width: 5, about: "The pointer in plain binary, for addressing memory" }
  - { name: gray, dir: out, width: 5, about: "The same pointer in Gray code, registered" }
starter: |
  module gray_ptr (
    input  wire       clk,
    input  wire       rst,
    input  wire       inc,
    output reg  [4:0] bin,
    output wire [4:0] gray
  );
    always @(posedge clk) begin
      if (rst)      bin <= 5'd0;
      else if (inc) bin <= bin + 5'd1;
    end

    assign gray = bin ^ (bin << 1);   // shifted the wrong way
  endmodule
solution: |
  module gray_ptr (
    input  wire       clk,
    input  wire       rst,
    input  wire       inc,
    output reg  [4:0] bin,
    output reg  [4:0] gray
  );
    wire [4:0] next = bin + {4'd0, inc};

    always @(posedge clk) begin
      if (rst) begin
        bin  <= 5'd0;
        gray <= 5'd0;
      end else begin
        bin  <= next;
        // Each Gray bit is "did this binary bit differ from the one above it?"
        // Computed from next and stored, so the other clock never sees the
        // glitches the XOR gates make while they settle.
        gray <= next ^ (next >> 1);
      end
    end
  endmodule
hints:
  - "Binary to Gray is `b ^ (b >> 1)`: the top bit stays, and every other bit is XORed with the one above it."
  - "The Gray value has to come straight out of a flip-flop. Work out the next binary value, convert that, and store both on the same edge."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1, inc: 0 } }
  - { name: "Count all the way round, twice", cycles: 70, set: { rst: 0, inc: 1 } }
  - { name: "Holding still", cycles: 10, set: { inc: 0 } }
  - { name: "Random increments", cycles: 1000, set: { inc: random } }
payoff: { kind: fifo, show: gray }
skills: ["Async FIFOs", "Multi-bit crossings"]
debrief: |
  Gray code exists for exactly this. When a binary counter goes from 0111 to 1000, four bits change, and they never change at quite the same instant. A flip-flop on another clock that samples during that moment can catch any mix of old and new bits: 0000, 1111, anything. Catch a Gray count mid-change and you get either the old value or the new one, because only one bit was moving. Off by one at worst, never off by eight.

  Registering the Gray value matters as much as the code. XOR gates can glitch while their inputs settle, and a glitch on a wire that crosses clocks is a wrong value someone will eventually sample.
---

An async FIFO passes data between two parts of a chip that run on different clocks. The writer has a pointer, the reader has a pointer, and each side needs to see the other's pointer to know whether the FIFO is full or empty. The trouble is that a multi-bit number sent across a clock boundary can be caught halfway through changing.

The fix is to send the pointer in Gray code, where counting up only ever changes one bit. That's what you build first: the pointer itself.

- `bin` is a 5-bit counter. It goes up by 1 on each clock where `inc` is 1, and wraps from 31 to 0. The FIFO will hold 16 entries; the 5th bit tells "full" apart from "empty", which you'll need next stage.
- `gray` is `bin` in Gray code, **coming straight out of a register**, updated on the same edge as `bin`.
- Binary to Gray: the top bit is the same, and each lower bit is that binary bit XORed with the one above it.
- `rst` sets both to 0.

| bin | 0 | 1 | 2 | 3 | 4 | 7 | 8 | 15 | 16 |
|---|---|---|---|---|---|---|---|---|---|
| gray | 00000 | 00001 | 00011 | 00010 | 00110 | 00100 | 01100 | 01000 | 11000 |

Look at the wave tab after you pass: each clock, exactly one bit of `gray` moves.
