---
title: Hand over a word
topic: "clock domain crossing with a handshake"
track: cdc
order: 6
difficulty: hard
tags: [interview, cdc, handshake, two-clocks]
top: word_cross
clock: aclk
skills: ["Multi-bit crossings", "Synchronizers"]
summary: Sixteen bits can't go through a synchronizer. One bit can, and it can speak for the rest.
ports:
  - { name: aclk, dir: in, about: "The sender's clock" }
  - { name: arst, dir: in, about: "Synchronous reset for the aclk side" }
  - { name: send, dir: in, about: "Send din, ignored while ready is 0" }
  - { name: din, dir: in, width: 16, about: "The word" }
  - { name: ready, dir: out, about: "1 = a new word can start" }
  - { name: bclk, dir: in, about: "The receiver's clock, unrelated to aclk" }
  - { name: brst, dir: in, about: "Synchronous reset for the bclk side" }
  - { name: valid, dir: out, about: "High for one bclk period per word" }
  - { name: dout, dir: out, width: 16, about: "The word received last, checked once one has arrived" }
starter: |
  module word_cross (
    input  wire        aclk,
    input  wire        arst,
    input  wire        send,
    input  wire [15:0] din,
    output wire        ready,
    input  wire        bclk,
    input  wire        brst,
    output reg         valid,
    output reg  [15:0] dout
  );
    // On aclk:
    reg [15:0] hold;     // must not change while the receiver may be reading it
    reg        req;
    reg        ack1, ack2;

    // On bclk:
    reg        req1, req2;
    reg        ack;
  endmodule
solution: |
  module word_cross (
    input  wire        aclk,
    input  wire        arst,
    input  wire        send,
    input  wire [15:0] din,
    output wire        ready,
    input  wire        bclk,
    input  wire        brst,
    output reg         valid,
    output reg  [15:0] dout
  );
    // On aclk:
    reg [15:0] hold;     // must not change while the receiver may be reading it
    reg        req;
    reg        ack1, ack2;

    // On bclk:
    reg        req1, req2;
    reg        ack;

    assign ready = !req && !ack2;

    always @(posedge aclk)
      if (arst) begin
        req  <= 1'b0;
        ack1 <= 1'b0;
        ack2 <= 1'b0;
      end else begin
        ack1 <= ack;
        ack2 <= ack1;
        if (ready && send) begin
          hold <= din;
          req  <= 1'b1;
        end else if (ack2) begin
          req  <= 1'b0;
        end
      end

    always @(posedge bclk)
      if (brst) begin
        req1  <= 1'b0;
        req2  <= 1'b0;
        ack   <= 1'b0;
        valid <= 1'b0;
      end else begin
        req1  <= req;
        req2  <= req1;
        ack   <= req2;
        valid <= req2 && !ack;             // only the first cycle of a request
        if (req2 && !ack) dout <= hold;    // no synchronizer: it's been still for a while
      end
  endmodule
hints:
  - "Copy din into `hold` when the transfer starts, and don't touch it until the receiver has confirmed. That's what makes it safe to read from the other side."
  - "Four steps: req goes up, ack goes up, req goes down, ack goes down. Each side waits for the other's last step, seen through two flip-flops."
  - "On the bclk side, 'req2 is 1 and ack is still 0' is true for exactly one cycle per word. That's when to capture."
  - "The sender is ready again only when req and the synchronized ack are both 0. If you check only req, you can start a word before the last handshake has finished."
phases:
  - { name: "Reset both sides", cycles: 8, set: { bclk: { clock: 23 }, arst: 1, brst: 1, send: 0, din: 0 } }
  - { name: "One word into a slower clock", cycles: 30, set: { bclk: { clock: 23 }, arst: 0, brst: 0, send: { at: [1] }, din: { seq: [0, 0xBEEF, 0x1111, 0x2222, 0x3333] } } }
  - { name: "send is ignored until the handshake is over", cycles: 60, set: { bclk: { clock: 23 }, send: { at: [1, 3, 6, 9, 12] }, din: random } }
  - { name: "Always sending into a slower clock", cycles: 300, set: { bclk: { clock: 23 }, send: 1, din: random } }
  - { name: "Into a faster clock", cycles: 200, set: { bclk: { clock: 4.3 }, send: { p: 0.5 }, din: random } }
  - { name: "Clocks almost the same", cycles: 800, set: { bclk: { clock: 9.7 }, send: { p: 0.4 }, din: random } }
mistakes:
  early: "Early. Either a crossing has one flip-flop where it needs two, or ready comes back before the synchronized ack has gone low."
  late: "Late. ready is plain logic on req and ack2, and dout is captured on the same edge that raises valid."
why: "'How do you move a bus between clock domains?' has a wrong answer that sounds right: a synchronizer on every bit. This is the right answer when an async FIFO is more than you need."
debrief: |
  Put a two-flop synchronizer on each of the 16 bits and it works almost all the time. But when the word changes near a clock edge, each bit decides for itself whether to arrive now or one cycle later. Going from `0x00FF` to `0x0100`, you could briefly read `0x01FF`. Neither side ever sent that.

  Here only `req` is synchronized. By the time the receiver sees it, `hold` has been still for at least one full `bclk` period, so reading it is safe with no synchronizer at all. Timing tools don't know that. You have to tell them, with a max-delay constraint on that path. `set_false_path` is the lazy version: it also lets the router take any detour it likes, and then "it's been still for a while" may stop being true.

  This is a four-phase handshake: up, up, down, down. The previous problem used two phases, where every change means something. Two-phase is about twice as fast. Four-phase always comes back to the same resting state, which makes it easier to debug and to reset.

  For a control register that changes now and then, this is ideal. For a stream of data, use the async FIFO.
---

Move a 16-bit word from `aclk` to `bclk`. The clocks are unrelated. The word itself never goes through a synchronizer. It sits still in a register while one request bit crosses, and one acknowledge bit comes back.

**On `aclk`:**

- `ready` is 1 when `req` and `ack2` are both 0.
- When an edge sees `send` and `ready` both at 1, copy `din` into `hold` and set `req`.
- `ack` comes in through two flip-flops, `ack1` and `ack2`. When an edge sees `ack2` at 1, clear `req`.

**On `bclk`:**

- `req` comes in through two flip-flops, `req1` and `req2`.
- `ack` is a register that follows `req2`, one `bclk` later.
- When an edge sees `req2` at 1 and `ack` at 0, copy `hold` into `dout` and set `valid`. On every other edge `valid` goes to 0.

So each word gives one `valid` pulse, one `bclk` period long, and `dout` keeps the word until the next. Each side has a synchronous reset for everything except the data registers. Your outputs are compared once per `aclk` cycle, just before its edge.
