---
title: Keep what it said
topic: "packet capture in Verilog"
capstone: packet-sniffer
stage: 3
top: sniffer
clock: clk
summary: "Hold on to each frame's two bytes until the CRC says whether to believe them, and keep score."
ports:
  - { name: clk, dir: in, about: "Bit clock: one bit of the line per cycle" }
  - { name: rst, dir: in, about: "Synchronous reset: hunting, counts at 0" }
  - { name: din, dir: in, about: "The line" }
  - { name: valid, dir: out, about: "One-cycle pulse: a frame is on data" }
  - { name: ok, dir: out, about: "1 if that frame's CRC was right" }
  - { name: data, dir: out, width: 16, about: "Its two bytes, first byte in the top half" }
  - { name: good_count, dir: out, width: 8, about: "Good frames so far" }
  - { name: bad_count, dir: out, width: 8, about: "Damaged frames so far" }
starter: |
  module sniffer (
    input  wire        clk,
    input  wire        rst,
    input  wire        din,
    output reg         valid,
    output reg         ok,
    output reg  [15:0] data,
    output reg  [7:0]  good_count,
    output reg  [7:0]  bad_count
  );
    wire sfd, good, bad;
    sniff_frame rx (.clk(clk), .rst(rst), .din(din), .sfd(sfd), .good(good), .bad(bad));

    reg [15:0] sh;       // the last 16 bits off the line

    always @(posedge clk) begin
      valid <= 1'b0;
      if (rst) begin
        ok <= 1'b0; data <= 16'd0; sh <= 16'd0;
        good_count <= 8'd0; bad_count <= 8'd0;
      end else begin
        sh <= {sh[14:0], din};
        if (good || bad) begin
          valid <= 1'b1;
          ok    <= good;
          data  <= sh;     // too late: the frame's bytes have already gone past
          if (good) good_count <= good_count + 8'd1;
          else      bad_count  <= bad_count + 8'd1;
        end
      end
    end
  endmodule
solution: |
  module sniffer (
    input  wire        clk,
    input  wire        rst,
    input  wire        din,
    output reg         valid,
    output reg         ok,
    output reg  [15:0] data,
    output reg  [7:0]  good_count,
    output reg  [7:0]  bad_count
  );
    wire sfd, good, bad;
    sniff_frame rx (.clk(clk), .rst(rst), .din(din), .sfd(sfd), .good(good), .bad(bad));

    // good and bad arrive two cycles after the frame's last bit. By then the
    // register holds, newest first: 1 bit from after the frame, the 8 bits of
    // the CRC, and the 16 bits we want above them.
    reg [24:0] sh;

    always @(posedge clk) begin
      valid <= 1'b0;
      if (rst) begin
        ok <= 1'b0; data <= 16'd0; sh <= 25'd0;
        good_count <= 8'd0; bad_count <= 8'd0;
      end else begin
        sh <= {sh[23:0], din};
        if (good || bad) begin
          valid <= 1'b1;
          ok    <= good;
          data  <= sh[24:9];
          if (good) good_count <= good_count + 8'd1;
          else      bad_count  <= bad_count + 8'd1;
        end
      end
    end
  endmodule
hints:
  - "There are two ways to do it: count 16 bits from sfd and freeze, or keep a longer history and pick the right 16 bits out of it when good or bad arrives."
  - "For the first way: the cycle sfd is 1, the frame's first data bit is on din."
  - "For the second way: how many bits have gone into the shift register after the last data bit? The 8 of the CRC, plus however many cycles good takes to come out."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1, din: 0 } }
  - { name: "One good frame: 0x48 0x69", cycles: 64, set: { rst: 0, din: { seq: [0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1, 1, 0, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } } }
  - { name: "A damaged frame is reported too, with ok at 0", cycles: 64, set: { din: { seq: [0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } } }
  - { name: "Two frames back to back", cycles: 102, set: { din: { seq: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0] } } }
  - { name: "Line noise: almost every frame it finds is bad", cycles: 6000, set: { din: random } }
payoff: { kind: packet, show: decoder }
skills: ["Registers", "States and transitions"]
debrief: |
  You have to store the bytes before you know whether they're any good, because the check comes last. Every receiver has this problem. A network card writes the frame into a buffer as it arrives and only at the very end finds out whether to hand it on or throw it away.

  A sniffer is different from a normal receiver in one way: it reports the bad frames as well. That's the point of the tool. If frames are going missing, the damaged ones are the evidence, and a count of good against bad is the first thing you'd look at on a flaky cable.

  With random noise on the line, a CRC-8 lets about 1 bad frame in 256 through by luck. That's why Ethernet spends 32 bits on it: 1 in about 4 billion.
---

Your `sniff_frame` finds frames and judges them, but it throws the contents away. Finish the job: when a frame ends, put its two data bytes on `data` and say whether they can be trusted. Your `crc8` and `sniff_frame` are compiled in.

- On the clock edge where `good` or `bad` is 1, register the result, so on the next cycle:
  - `valid` is 1 for one cycle,
  - `ok` is 1 if it was `good`, 0 if it was `bad`,
  - `data` holds the frame's 16 data bits as they arrived, first bit on top. For a frame carrying 0x48 0x69, that's `16'h4869`.
- `ok` and `data` keep their values until the next frame ends.
- `good_count` and `bad_count` count frames of each kind, and move on the same edge. They wrap after 255.
- `rst` sets everything to 0.

The catch is timing. The verdict comes out after the check byte has gone by, and the line doesn't wait: by then 8 bits of CRC and a little more have followed your data in. The starter grabs the most recent 16 bits, which is the wrong 16.
