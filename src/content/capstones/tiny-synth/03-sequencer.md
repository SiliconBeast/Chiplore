---
title: Let it play a tune
topic: "a note sequencer in Verilog"
capstone: tiny-synth
stage: 3
top: synth_player
clock: clk
summary: "Sixteen notes in a small ROM, a counter that steps through them, and your voice playing each one."
ports:
  - { name: clk, dir: in, about: "Sample clock" }
  - { name: rst, dir: in, about: "Synchronous reset: back to the first note, silent" }
  - { name: len, dir: in, width: 12, about: "How many samples each note lasts, 8 or more" }
  - { name: pos, dir: out, width: 4, about: "Which of the 16 notes is playing" }
  - { name: gate, dir: out, about: "1 while the key is held down" }
  - { name: level, dir: out, width: 8, about: "The envelope, from your synth_voice" }
  - { name: out, dir: out, width: 8, about: "The sound, from your synth_voice" }
starter: |
  module synth_player (
    input  wire        clk,
    input  wire        rst,
    input  wire [11:0] len,
    output reg  [3:0]  pos,
    output wire        gate,
    output wire [7:0]  level,
    output wire [7:0]  out
  );
    // The tune: one step size per note, 0 for a rest. At 8,000 samples a second,
    // step = pitch in Hz * 4096 / 8000. Once you pass, change it and listen.
    function [7:0] note(input [3:0] n);
      case (n)
        4'd0:  note = 8'd169;  // E
        4'd1:  note = 8'd169;  // E
        4'd2:  note = 8'd179;  // F
        4'd3:  note = 8'd201;  // G
        4'd4:  note = 8'd201;  // G
        4'd5:  note = 8'd179;  // F
        4'd6:  note = 8'd169;  // E
        4'd7:  note = 8'd150;  // D
        4'd8:  note = 8'd134;  // C
        4'd9:  note = 8'd134;  // C
        4'd10: note = 8'd150;  // D
        4'd11: note = 8'd169;  // E
        4'd12: note = 8'd169;  // E
        4'd13: note = 8'd150;  // D
        4'd14: note = 8'd150;  // D
        4'd15: note = 8'd0;    // rest
      endcase
    endfunction

    wire [7:0] step = note(pos);
    reg [11:0] count;      // samples into this note

    always @(posedge clk) begin
      if (rst) begin
        count <= 12'd0;
        pos   <= 4'd0;
      end else if (count == len - 12'd1) begin
        count <= 12'd0;
        pos   <= pos + 4'd1;
      end else begin
        count <= count + 12'd1;
      end
    end

    assign gate = 1'b1;    // the key never comes up, so the notes run together

    synth_voice voice (.clk(clk), .rst(rst), .step(step), .gate(gate),
                       .level(level), .out(out));
  endmodule
solution: |
  module synth_player (
    input  wire        clk,
    input  wire        rst,
    input  wire [11:0] len,
    output reg  [3:0]  pos,
    output wire        gate,
    output wire [7:0]  level,
    output wire [7:0]  out
  );
    // The tune: one step size per note, 0 for a rest. At 8,000 samples a second,
    // step = pitch in Hz * 4096 / 8000. Once you pass, change it and listen.
    function [7:0] note(input [3:0] n);
      case (n)
        4'd0:  note = 8'd169;  // E
        4'd1:  note = 8'd169;  // E
        4'd2:  note = 8'd179;  // F
        4'd3:  note = 8'd201;  // G
        4'd4:  note = 8'd201;  // G
        4'd5:  note = 8'd179;  // F
        4'd6:  note = 8'd169;  // E
        4'd7:  note = 8'd150;  // D
        4'd8:  note = 8'd134;  // C
        4'd9:  note = 8'd134;  // C
        4'd10: note = 8'd150;  // D
        4'd11: note = 8'd169;  // E
        4'd12: note = 8'd169;  // E
        4'd13: note = 8'd150;  // D
        4'd14: note = 8'd150;  // D
        4'd15: note = 8'd0;    // rest
      endcase
    endfunction

    wire [7:0] step = note(pos);
    reg [11:0] count;      // samples into this note

    always @(posedge clk) begin
      if (rst) begin
        count <= 12'd0;
        pos   <= 4'd0;
      end else if (count == len - 12'd1) begin
        count <= 12'd0;
        pos   <= pos + 4'd1;                 // 15 + 1 wraps to 0: the tune loops
      end else begin
        count <= count + 12'd1;
      end
    end

    // Key down for the first three quarters of a note, up for the last quarter.
    // len - len/4 needs one shift and one subtraction. A rest never presses it.
    wire [11:0] hold = len - (len >> 2);
    assign gate = (step != 8'd0) && (count < hold);

    synth_voice voice (.clk(clk), .rst(rst), .step(step), .gate(gate),
                       .level(level), .out(out));
  endmodule
hints:
  - "The counter and the position are done. The only thing wrong is the gate."
  - "A quarter of len is `len >> 2`. The key is down while count is below `len - (len >> 2)`."
  - "A rest has step 0. Keep the gate at 0 for the whole note."
phases:
  - { name: "Reset", cycles: 3, set: { rst: 1, len: 40 } }
  - { name: "The first two notes, 40 samples each", cycles: 80, set: { rst: 0 } }
  - { name: "Round the whole tune, rest included", cycles: 620 }
  - { name: "The same tune, slower", cycles: 2600, set: { rst: { at: [0] }, len: 150 } }
payoff: { kind: synth, show: tune }
skills: ["Counters", "Fixed point"]
debrief: |
  Two E's in a row only sound like two notes because the key comes up between them. Hold the gate through and you get one long E. Every sequencer has this setting, usually called gate length, and turning it down is what makes a line sound short and bouncy.

  The tune is the opening of Beethoven's "Ode to Joy", and it's data, not logic: sixteen bytes in a table. Change the table and the same hardware plays something else. The sound chips in 1980s computers and consoles split the work the same way, with oscillators and envelopes in silicon and the notes arriving as numbers.
---

You have a voice that plays one note when a key is held. Now build the thing that presses the keys.

The tune is a table of sixteen step sizes, already written out as the `note` function in the starter. `pos` says which one is playing, and a counter says how far into it you are. Your `synth_voice` is compiled in and makes the sound.

- Each note lasts `len` samples. After the last sample, move `pos` on by one and start counting from 0. After note 15 comes note 0, so the tune loops.
- `gate` is 1 for the first three quarters of each note and 0 for the last quarter: on while the count is below `len - len/4`, with the division rounded down.
- A step of 0 is a rest. The gate stays 0 for the whole note.
- `gate` is plain logic on the registers. `rst` goes back to the first sample of note 0 and resets the voice.

| len | samples with the key down | samples with it up |
|---|---|---|
| 40 | 30 | 10 |
| 150 | 113 | 37 |

When you pass, the page renders your design at 8,000 samples a second and plays it. If you want a different tune, change the numbers in the table and run it again: the checks will complain that it isn't theirs, and the speaker will play it anyway.
