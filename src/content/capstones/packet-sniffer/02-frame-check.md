---
title: Find the frame, then check it
topic: "a serial frame receiver in Verilog"
capstone: packet-sniffer
stage: 2
top: sniff_frame
clock: clk
summary: "Spot the start-of-frame byte in a stream of bits, then run what follows through your CRC."
ports:
  - { name: clk, dir: in, about: "Bit clock: one bit of the line per cycle" }
  - { name: rst, dir: in, about: "Synchronous reset: hunting, nothing seen" }
  - { name: din, dir: in, about: "The line" }
  - { name: sfd, dir: out, about: "One-cycle pulse: just saw 0xD5" }
  - { name: good, dir: out, about: "One-cycle pulse: a frame ended and its CRC was right" }
  - { name: bad, dir: out, about: "One-cycle pulse: a frame ended and its CRC was wrong" }
starter: |
  module sniff_frame (
    input  wire clk,
    input  wire rst,
    input  wire din,
    output reg  sfd,
    output reg  good,
    output reg  bad
  );
    reg  [7:0] sh;
    reg  [4:0] cnt;
    reg        busy, check;
    wire [7:0] nsh = {sh[6:0], din};
    wire [7:0] crc;
    crc8 c (.clk(clk), .clr(!busy), .en(busy), .din(din), .crc(crc));

    always @(posedge clk) begin
      sfd <= 1'b0; good <= 1'b0; bad <= 1'b0;
      if (rst) begin
        sh <= 8'd0; busy <= 1'b0; check <= 1'b0;
      end else begin
        sh <= nsh;
        if (check) begin
          check <= 1'b0;
          if (crc == 8'd0) good <= 1'b1; else bad <= 1'b1;
        end
        if (!busy) begin
          if (nsh == 8'hD5) begin busy <= 1'b1; cnt <= 5'd0; sfd <= 1'b1; end
        end else begin
          cnt <= cnt + 5'd1;
          if (cnt == 5'd15) begin busy <= 1'b0; check <= 1'b1; end   // stops after the data
        end
      end
    end
  endmodule
solution: |
  module sniff_frame (
    input  wire clk,
    input  wire rst,
    input  wire din,
    output reg  sfd,
    output reg  good,
    output reg  bad
  );
    reg  [7:0] sh;          // the last 8 bits off the line
    reg  [4:0] cnt;         // bits of the frame taken so far
    reg        busy, check;
    wire [7:0] nsh = {sh[6:0], din};
    wire [7:0] crc;

    // While hunting, hold the CRC at 0. Once a frame starts, feed it every bit,
    // the CRC byte included: a frame that arrived intact divides out to 0.
    crc8 c (.clk(clk), .clr(!busy), .en(busy), .din(din), .crc(crc));

    always @(posedge clk) begin
      sfd <= 1'b0; good <= 1'b0; bad <= 1'b0;
      if (rst) begin
        sh <= 8'd0; busy <= 1'b0; check <= 1'b0;
      end else begin
        sh <= nsh;
        if (check) begin                     // the last bit is in: read the remainder
          check <= 1'b0;
          if (crc == 8'd0) good <= 1'b1; else bad <= 1'b1;
        end
        if (!busy) begin
          if (nsh == 8'hD5) begin busy <= 1'b1; cnt <= 5'd0; sfd <= 1'b1; end
        end else begin
          cnt <= cnt + 5'd1;
          if (cnt == 5'd23) begin busy <= 1'b0; check <= 1'b1; end   // 16 data + 8 CRC
        end
      end
    end
  endmodule
hints:
  - "Shift every bit into an 8-bit register. When the register, including this cycle's bit, is 0xD5, the frame starts on the next bit."
  - "Your crc8 can be cleared by `!busy` and enabled by `busy`. Then it starts from 0 on the first bit after the SFD by itself."
  - "Count 24 bits: 16 of data and the 8 of the CRC. The CRC of data-plus-its-own-CRC is 0 when nothing was damaged."
  - "The CRC register only has its final value the cycle after the last bit went in. Check it then."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1, din: 0 } }
  - { name: "One good frame: 0x48 0x69", cycles: 64, set: { rst: 0, din: { seq: [0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1, 1, 0, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } } }
  - { name: "A frame with one bit flipped", cycles: 64, set: { din: { seq: [0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } } }
  - { name: "Two frames back to back", cycles: 102, set: { din: { seq: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0] } } }
  - { name: "Line noise", cycles: 3000, set: { din: random } }
payoff: { kind: packet, show: frame }
skills: ["Registers", "States and transitions"]
debrief: |
  The property you just used is the reason CRCs are built the way they are: append the remainder to the message and the whole thing divides exactly. The receiver doesn't need to know where the data stops and the check starts. It runs everything through the same circuit and looks for zero.

  Real Ethernet does all of this, with three differences that add bookkeeping but no new ideas: bits go out least significant first, the CRC is 32 bits and starts at all ones, and the frame's length comes from the line going quiet, not from a fixed count.
---

A packet sniffer listens to a wire and tells you what went past. On a line that's just bits, the first job is finding where a frame starts. The second is knowing whether it arrived intact. Your `crc8` from stage 1 is compiled in next to this file.

A frame on this line looks like a cut-down Ethernet frame. All bytes go out most significant bit first:

| preamble | start of frame | data | check |
|---|---|---|---|
| 0x55 0x55 | 0xD5 | 2 bytes | 1 byte: CRC-8 of the data |

The preamble is 01010101 over and over, which gives a receiver something to lock onto. The start-of-frame byte, 0xD5, is the same pattern with the last two bits both 1, and that "11" is what you're hunting for.

- **Hunting:** shift every bit in. On the edge where the last 8 bits (this one included) are 0xD5, pulse `sfd` the next cycle and start taking the frame.
- **Taking the frame:** run the next 24 bits through your CRC, data and check byte both. If nothing was damaged, the CRC ends at 0.
- **Checking:** on the cycle after the 24th bit has gone in, the CRC holds the final remainder. Look at it then, and pulse `good` or `bad` on the next cycle. Then go back to hunting.
- While hunting, hold your CRC cleared.
- `rst` goes back to hunting.
