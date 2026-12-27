---
title: The cache
topic: "a direct-mapped cache in Verilog"
capstone: riscv-cache
stage: 3
top: cache
clock: clk
summary: "Put the words behind the tags, and stand between a quick CPU and a slow memory."
ports:
  - { name: clk, dir: in, about: "Clock" }
  - { name: rst, dir: in, about: "Synchronous reset: nothing is in the cache" }
  - { name: valid, dir: in, about: "1 = the CPU has a load or a store" }
  - { name: we, dir: in, about: "1 = it's a store" }
  - { name: addr, dir: in, width: 32, about: "Where" }
  - { name: wdata, dir: in, width: 32, about: "What to store" }
  - { name: rdata, dir: out, width: 32, about: "For a load: the word" }
  - { name: stall, dir: out, about: "1 = not done yet, keep asking" }
  - { name: mem_req, dir: out, about: "1 = asking the slow memory" }
  - { name: mem_we, dir: out, about: "1 = to store a word, 0 = for a line" }
  - { name: mem_addr, dir: out, width: 32, about: "A store's address, or the first address of the line" }
  - { name: mem_wdata, dir: out, width: 32, about: "The word to store" }
  - { name: mem_ack, dir: in, about: "1 = a word arrives, or the store is done" }
  - { name: mem_rdata, dir: in, width: 32, about: "The word that arrives" }
starter: |
  module cache (
    input  wire        clk,
    input  wire        rst,
    // the CPU's side
    input  wire        valid,
    input  wire        we,
    input  wire [31:0] addr,
    input  wire [31:0] wdata,
    output wire [31:0] rdata,
    output wire        stall,
    // the slow memory's side
    output wire        mem_req,
    output wire        mem_we,
    output wire [31:0] mem_addr,
    output wire [31:0] mem_wdata,
    input  wire        mem_ack,
    input  wire [31:0] mem_rdata
  );
    wire load  = valid && !we;
    wire store = valid && we;

    wire       hit, busy, take, last;
    wire [1:0] word;
    tag_store tags (.clk(clk), .rst(rst), .addr(addr), .fill(last), .hit(hit));
    refill    fsm  (.clk(clk), .rst(rst), .start(load && !hit), .mem_ack(mem_ack),
                    .busy(busy), .take(take), .word(word), .last(last));

    // To do: the words themselves, 8 lines of 4. When does one get written, and with what?
    assign rdata = 32'd0;

    // To do: when does the CPU have to wait, and what does the memory get to see?
    assign stall     = 1'b0;
    assign mem_req   = 1'b0;
    assign mem_we    = 1'b0;
    assign mem_addr  = 32'd0;
    assign mem_wdata = 32'd0;
  endmodule
solution: |
  module cache (
    input  wire        clk,
    input  wire        rst,
    // the CPU's side
    input  wire        valid,
    input  wire        we,
    input  wire [31:0] addr,
    input  wire [31:0] wdata,
    output wire [31:0] rdata,
    output wire        stall,
    // the slow memory's side
    output wire        mem_req,
    output wire        mem_we,
    output wire [31:0] mem_addr,
    output wire [31:0] mem_wdata,
    input  wire        mem_ack,
    input  wire [31:0] mem_rdata
  );
    wire load  = valid && !we;
    wire store = valid && we;

    wire       hit, busy, take, last;
    wire [1:0] word;
    tag_store tags (.clk(clk), .rst(rst), .addr(addr), .fill(last), .hit(hit));
    refill    fsm  (.clk(clk), .rst(rst), .start(load && !hit), .mem_ack(mem_ack),
                    .busy(busy), .take(take), .word(word), .last(last));

    // The words: 8 lines of 4.
    reg [31:0] data [0:31];
    assign rdata = data[addr[6:2]];
    always @(posedge clk)
      if (take)                         data[{addr[6:4], word}] <= mem_rdata;
      else if (store && hit && mem_ack) data[addr[6:2]]         <= wdata;

    // `answer` is the clock on which a load gets its word.
    wire answer = load && hit;

    // A load waits for a hit. A store waits until the memory has it.
    assign stall = (load && !answer) || (store && !mem_ack);

    assign mem_req   = busy || store;
    assign mem_we    = store;
    assign mem_addr  = store ? addr : {addr[31:4], 4'd0};
    assign mem_wdata = wdata;
  endmodule
dontcare: { rdata: { when: answer, is: 0 }, mem_addr: { when: mem_req, is: 0 }, mem_wdata: { when: mem_we, is: 0 } }
hints:
  - "`reg [31:0] data [0:31];` holds all 32 words. `addr[6:2]` is the line and the word together, so `data[addr[6:2]]` is the one the CPU wants."
  - "Two things write to it. An arriving word (`take`) goes to `{addr[6:4], word}`. A store that hits goes to `addr[6:2]`, and should wait for the ack."
  - "A load stalls while it isn't a hit. When the last word is in, the tag goes in too, and on the next clock it *is* a hit. Nothing special to do."
  - "A store stalls until `mem_ack`. The memory is asked when `busy` or `store`. A line starts at `{addr[31:4], 4'd0}`."
phases:
  - name: "A miss, then four hits"
    cycles: 14
    set:
      rst: { seq: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      valid: { seq: [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }
      we: 0
      addr: { seq: [0, 0, 0x204, 0x204, 0x204, 0x204, 0x204, 0x204, 0x204, 0x204, 0x200, 0x204, 0x208, 0x20c] }
      wdata: 0x00000000
      mem_ack: { seq: [0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0x6ef36200, 0xe7d148c4, 0x60af2f88, 0xd98d164c, 0, 0, 0, 0, 0] }
  - name: "Not asked for anything"
    cycles: 9
    set:
      rst: 0
      addr: { seq: [0x200, 0x200, 0x200, 0x200, 0x240, 0x240, 0x240, 0x240, 0x240] }
      wdata: { seq: [0, 0, 0, 0, 5, 5, 5, 5, 5] }
      valid: { seq: [0, 0, 0, 1, 0, 0, 0, 1, 1] }
      we: { seq: [0, 0, 0, 0, 1, 1, 1, 1, 1] }
      mem_ack: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 1] }
      mem_rdata: 0x00000000
  - name: "Two addresses, one line"
    cycles: 21
    set:
      rst: 0
      addr: { seq: [0x280, 0x280, 0x280, 0x280, 0x280, 0x280, 0x280, 0x200, 0x200, 0x200, 0x200, 0x200, 0x200, 0x200, 0x284, 0x284, 0x284, 0x284, 0x284, 0x284, 0x284] }
      wdata: 0x00000000
      valid: 1
      we: 0
      mem_ack: { seq: [0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0] }
      mem_rdata: { seq: [0, 0, 0x8ab03a80, 0x38e2144, 0x7c6c0808, 0xf549eecc, 0, 0, 0, 0x6ef36200, 0xe7d148c4, 0x60af2f88, 0xd98d164c, 0, 0, 0, 0x8ab03a80, 0x38e2144, 0x7c6c0808, 0xf549eecc, 0] }
  - name: "A store to a line that is here"
    cycles: 12
    set:
      rst: 0
      addr: { seq: [0x288, 0x288, 0x288, 0x288, 0x288, 0x284, 0x28c, 0x28c, 0x28c, 0x28c, 0x28c, 0x28c] }
      wdata: { seq: [0xcafe, 0xcafe, 0xcafe, 0xcafe, 0, 0, 0xbeef, 0xbeef, 0xbeef, 0xbeef, 0xbeef, 0] }
      valid: { seq: [1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1] }
      we: { seq: [1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 0] }
      mem_ack: { seq: [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0] }
      mem_rdata: 0x00000000
  - name: "A store to one that is not"
    cycles: 12
    set:
      rst: 0
      addr: { seq: [0x208, 0x208, 0x208, 0x288, 0x208, 0x208, 0x208, 0x208, 0x208, 0x208, 0x208, 0x208] }
      wdata: { seq: [0x1234, 0x1234, 0x1234, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      valid: 1
      we: { seq: [1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      mem_ack: { seq: [0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 1, 0] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0x6ef36200, 0xe7d148c4, 0x1234, 0xd98d164c, 0] }
  - name: "A memory that takes its time"
    cycles: 37
    set:
      rst: 0
      addr: { seq: [0x310, 0x310, 0x310, 0x310, 0x310, 0x310, 0x310, 0x310, 0x310, 0x310, 0x310, 0x310, 0x310, 0x310, 0x31c, 0x324, 0x324, 0x324, 0x324, 0x324, 0x320, 0x320, 0x320, 0x320, 0x320, 0x320, 0x320, 0x320, 0x320, 0x320, 0x320, 0x320, 0x320, 0x320, 0x320, 0x320, 0x320] }
      wdata: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x4d, 0x4d, 0x4d, 0x4d, 0x4d, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      valid: 1
      we: { seq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      mem_ack: { seq: [0, 0, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0x89e4ae10, 0, 0, 0x2c294d4, 0x7ba07b98, 0, 0, 0xf47e625c, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x6d5c4920, 0, 0, 0x4d, 0x5f1816a8, 0, 0, 0xd7f5fd6c, 0] }
  - name: "A long walk, loads and stores mixed"
    cycles: 378
    set:
      rst: 0
      addr: { seq: [0x200, 0x200, 0x200, 0x200, 0x264, 0x264, 0x264, 0x264, 0x264, 0x264, 0x264, 0x268, 0x290, 0x290, 0x290, 0x290, 0x290, 0x290, 0x290, 0x290, 0x290, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x21c, 0x20c, 0x280, 0x280, 0x280, 0x280, 0x280, 0x280, 0x280, 0x280, 0x29c, 0x250, 0x250, 0x250, 0x244, 0x244, 0x244, 0x244, 0x244, 0x244, 0x244, 0x244, 0x284, 0x218, 0x218, 0x218, 0x224, 0x224, 0x280, 0x27c, 0x27c, 0x27c, 0x27c, 0x27c, 0x27c, 0x27c, 0x27c, 0x27c, 0x27c, 0x270, 0x29c, 0x29c, 0x288, 0x268, 0x28c, 0x200, 0x200, 0x200, 0x278, 0x288, 0x27c, 0x218, 0x218, 0x218, 0x218, 0x218, 0x218, 0x218, 0x218, 0x21c, 0x2a4, 0x2a4, 0x2a4, 0x2a4, 0x2a4, 0x2a4, 0x2a4, 0x2a4, 0x274, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x224, 0x220, 0x220, 0x220, 0x220, 0x220, 0x220, 0x220, 0x220, 0x220, 0x214, 0x214, 0x220, 0x244, 0x298, 0x298, 0x298, 0x298, 0x298, 0x298, 0x298, 0x26c, 0x26c, 0x26c, 0x20c, 0x20c, 0x20c, 0x294, 0x230, 0x24c, 0x240, 0x26c, 0x250, 0x250, 0x250, 0x250, 0x250, 0x250, 0x250, 0x27c, 0x27c, 0x27c, 0x27c, 0x274, 0x210, 0x210, 0x210, 0x210, 0x210, 0x210, 0x210, 0x210, 0x23c, 0x23c, 0x2b0, 0x2b0, 0x2b0, 0x2b0, 0x2b0, 0x2b0, 0x2b0, 0x2b0, 0x2b0, 0x2b0, 0x228, 0x248, 0x288, 0x29c, 0x29c, 0x29c, 0x29c, 0x29c, 0x29c, 0x29c, 0x29c, 0x258, 0x2b4, 0x2b4, 0x2b4, 0x264, 0x264, 0x2b0, 0x2ac, 0x2ac, 0x2ac, 0x2ac, 0x2ac, 0x2ac, 0x2ac, 0x2ac, 0x2ac, 0x2ac, 0x220, 0x220, 0x220, 0x220, 0x220, 0x220, 0x220, 0x220, 0x2ac, 0x2ac, 0x298, 0x2bc, 0x2bc, 0x294, 0x214, 0x214, 0x214, 0x214, 0x214, 0x214, 0x214, 0x214, 0x220, 0x29c, 0x29c, 0x29c, 0x2a8, 0x2a8, 0x2a8, 0x2a8, 0x23c, 0x23c, 0x284, 0x284, 0x284, 0x260, 0x28c, 0x2a8, 0x2a8, 0x2a8, 0x2a8, 0x2b0, 0x220, 0x288, 0x244, 0x21c, 0x21c, 0x21c, 0x21c, 0x29c, 0x29c, 0x29c, 0x29c, 0x29c, 0x29c, 0x29c, 0x2a4, 0x2a4, 0x2a4, 0x2a4, 0x2a4, 0x2a4, 0x2a4, 0x2a4, 0x2a4, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x22c, 0x250, 0x260, 0x214, 0x214, 0x214, 0x214, 0x214, 0x214, 0x214, 0x214, 0x214, 0x278, 0x278, 0x288, 0x2b8, 0x2b8, 0x228, 0x2bc, 0x2bc, 0x2bc, 0x2bc, 0x2bc, 0x2bc, 0x2bc, 0x2bc, 0x2bc, 0x25c, 0x25c, 0x25c, 0x25c, 0x290, 0x290, 0x290, 0x290, 0x27c, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x238, 0x210, 0x254, 0x26c, 0x274, 0x290, 0x290, 0x290, 0x290, 0x290, 0x290, 0x280, 0x2bc, 0x2bc, 0x2bc, 0x2bc, 0x2bc, 0x28c, 0x220, 0x23c, 0x23c, 0x23c, 0x210, 0x210, 0x210, 0x210, 0x200, 0x200, 0x200, 0x200, 0x200, 0x200, 0x200, 0x200, 0x200, 0x200, 0x260] }
      wdata: { seq: [0xfa169e5e, 0xfa169e5e, 0xfa169e5e, 0xfa169e5e, 0x775b0595, 0x775b0595, 0x775b0595, 0x775b0595, 0x775b0595, 0x775b0595, 0x775b0595, 0x4200335b, 0x32779665, 0x32779665, 0x32779665, 0x32779665, 0x32779665, 0x32779665, 0x32779665, 0x32779665, 0x32779665, 0x4bdc4c95, 0x4bdc4c95, 0x4bdc4c95, 0x4bdc4c95, 0x4bdc4c95, 0x4bdc4c95, 0x4bdc4c95, 0x4bdc4c95, 0x4bdc4c95, 0x4bdc4c95, 0x4bdc4c95, 0x30d7b9b8, 0x30d7b9b8, 0x30d7b9b8, 0x30d7b9b8, 0x30d7b9b8, 0x30d7b9b8, 0x30d7b9b8, 0x30d7b9b8, 0x30d7b9b8, 0x30d7b9b8, 0x8c4344aa, 0x8dbffcd2, 0x9fd768ef, 0x9fd768ef, 0x9fd768ef, 0x9fd768ef, 0x9fd768ef, 0x9fd768ef, 0x9fd768ef, 0x9fd768ef, 0x2cc8f81f, 0x168e2157, 0x168e2157, 0x168e2157, 0x77fa4625, 0x77fa4625, 0x77fa4625, 0x77fa4625, 0x77fa4625, 0x77fa4625, 0x77fa4625, 0x77fa4625, 0x54a557a5, 0xe9bca733, 0xe9bca733, 0xe9bca733, 0x56369e9e, 0x56369e9e, 0x8c4161ac, 0x1df66cc1, 0x1df66cc1, 0x1df66cc1, 0x1df66cc1, 0x1df66cc1, 0x1df66cc1, 0x1df66cc1, 0x1df66cc1, 0x1df66cc1, 0xf5e33900, 0xf7ae7e96, 0x841d646f, 0x841d646f, 0xc162f752, 0x6e141876, 0x4ff862f2, 0xf18275b1, 0xf18275b1, 0xf18275b1, 0x9e6ff90a, 0x472ad67e, 0x9fd89b71, 0x81c64606, 0x81c64606, 0x81c64606, 0x81c64606, 0x81c64606, 0x81c64606, 0x81c64606, 0x81c64606, 0x35ee680b, 0xa8908523, 0xa8908523, 0xa8908523, 0xa8908523, 0xa8908523, 0xa8908523, 0xa8908523, 0xa8908523, 0xf494593f, 0xcbb1cad9, 0xcbb1cad9, 0xcbb1cad9, 0xcbb1cad9, 0xcbb1cad9, 0xcbb1cad9, 0xcbb1cad9, 0xcbb1cad9, 0xcbb1cad9, 0x7a4adef7, 0x705ff3dd, 0x705ff3dd, 0x705ff3dd, 0x705ff3dd, 0x2c53bd68, 0x2c53bd68, 0x2c53bd68, 0x2c53bd68, 0x2c53bd68, 0xfb99d054, 0xfb99d054, 0x7fbe2c1e, 0xcaa17219, 0xcc5ecdca, 0xcc5ecdca, 0xcc5ecdca, 0xcc5ecdca, 0xcc5ecdca, 0xcc5ecdca, 0xcc5ecdca, 0x86fa6f86, 0x86fa6f86, 0x86fa6f86, 0xd3abf697, 0xd3abf697, 0xd3abf697, 0x5b5e9543, 0x7a1a5be2, 0x8d20c74a, 0x4b12bde0, 0xd74c179f, 0xee5a5344, 0xee5a5344, 0xee5a5344, 0xee5a5344, 0xee5a5344, 0xee5a5344, 0xee5a5344, 0xb17c3b75, 0xb17c3b75, 0xb17c3b75, 0xb17c3b75, 0x6241e946, 0xbb6cc2ca, 0xbb6cc2ca, 0xbb6cc2ca, 0xbb6cc2ca, 0xbb6cc2ca, 0xbb6cc2ca, 0xbb6cc2ca, 0xbb6cc2ca, 0x1141804c, 0x1141804c, 0xd42b0813, 0xd42b0813, 0xd42b0813, 0xd42b0813, 0xd42b0813, 0xd42b0813, 0xd42b0813, 0xd42b0813, 0xd42b0813, 0xd42b0813, 0x4857f7c9, 0xc29614d1, 0x981cef6b, 0x23cb620a, 0x23cb620a, 0x23cb620a, 0x23cb620a, 0x23cb620a, 0x23cb620a, 0x23cb620a, 0x23cb620a, 0x8d221fc5, 0x1a0c7f8a, 0x1a0c7f8a, 0x1a0c7f8a, 0xe8f987b2, 0x475aea76, 0xcbb91547, 0xd7c12ac1, 0xd7c12ac1, 0xd7c12ac1, 0xd7c12ac1, 0xd7c12ac1, 0xd7c12ac1, 0xd7c12ac1, 0xd7c12ac1, 0xd7c12ac1, 0xd7c12ac1, 0x1ac2abfc, 0x1ac2abfc, 0x1ac2abfc, 0x1ac2abfc, 0x1ac2abfc, 0x1ac2abfc, 0x1ac2abfc, 0x1ac2abfc, 0x96dca3c0, 0x96dca3c0, 0xeb7c31d, 0x15e02664, 0x15e02664, 0x459ebe0b, 0x6fe91d7b, 0x6fe91d7b, 0x6fe91d7b, 0x6fe91d7b, 0x6fe91d7b, 0x6fe91d7b, 0x6fe91d7b, 0x6fe91d7b, 0x4d9ee7ab, 0x2e9ac9a3, 0x2e9ac9a3, 0x2e9ac9a3, 0xd7004d47, 0xd7004d47, 0xd7004d47, 0xd7004d47, 0x1b531c81, 0x1b531c81, 0x8497a044, 0x8497a044, 0x8497a044, 0xc77995ef, 0x3d26f446, 0x88f88f1, 0x88f88f1, 0x88f88f1, 0x88f88f1, 0x935df43f, 0x1311d11a, 0x11db30fe, 0xeba1d893, 0x58fadc17, 0x58fadc17, 0x58fadc17, 0x58fadc17, 0xc6089aff, 0xc6089aff, 0xc6089aff, 0xc6089aff, 0xc6089aff, 0xc6089aff, 0xc6089aff, 0xb3ba1559, 0xb3ba1559, 0xb3ba1559, 0xb3ba1559, 0xb3ba1559, 0xb3ba1559, 0xb3ba1559, 0xb3ba1559, 0xb3ba1559, 0xa8edd464, 0xa8edd464, 0xa8edd464, 0xa8edd464, 0xa8edd464, 0xa8edd464, 0xa8edd464, 0xa8edd464, 0xa8edd464, 0x99247f0a, 0x99247f0a, 0x99247f0a, 0x99247f0a, 0x99247f0a, 0x99247f0a, 0x99247f0a, 0x99247f0a, 0x99247f0a, 0x99247f0a, 0x99247f0a, 0x3dd968a8, 0x64464513, 0x8a4c3b11, 0x8a4c3b11, 0x8a4c3b11, 0x8a4c3b11, 0x8a4c3b11, 0x8a4c3b11, 0x8a4c3b11, 0x8a4c3b11, 0x8a4c3b11, 0x6b37ca22, 0x6b37ca22, 0xb1fc462a, 0xc33cb9c3, 0xc33cb9c3, 0x39b6537e, 0xf1dbb659, 0xf1dbb659, 0xf1dbb659, 0xf1dbb659, 0xf1dbb659, 0xf1dbb659, 0xf1dbb659, 0xf1dbb659, 0xf1dbb659, 0xaf27ba0, 0xaf27ba0, 0xaf27ba0, 0xaf27ba0, 0x1ae15a0, 0x1ae15a0, 0x1ae15a0, 0x1ae15a0, 0x8935ce9a, 0xb1f4f27c, 0xb1f4f27c, 0xb1f4f27c, 0xb1f4f27c, 0xb1f4f27c, 0xb1f4f27c, 0xb1f4f27c, 0xb1f4f27c, 0xb1f4f27c, 0xb1f4f27c, 0x1e7a00d7, 0xd1a17abe, 0x86eb9a41, 0x996de801, 0xe0636ba2, 0xe0636ba2, 0xe0636ba2, 0xe0636ba2, 0xe0636ba2, 0xe0636ba2, 0x2674016a, 0xe7ebbd1e, 0xe7ebbd1e, 0xe7ebbd1e, 0xe7ebbd1e, 0xe7ebbd1e, 0xd32796e8, 0xb356488e, 0x4fb1042c, 0x4fb1042c, 0x4fb1042c, 0x40d25a70, 0x40d25a70, 0x40d25a70, 0x40d25a70, 0x114bd43, 0x114bd43, 0x114bd43, 0x114bd43, 0x114bd43, 0x114bd43, 0x114bd43, 0x114bd43, 0x114bd43, 0x114bd43, 0x9be53f71] }
      valid: { seq: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }
      we: { seq: [1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }
      mem_ack: { seq: [0, 0, 0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 0, 0, 1, 0, 1, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 1, 0, 0] }
      mem_rdata: { seq: [0, 0, 0, 0, 0, 0, 0xc3c10460, 0x3c9eeb24, 0xb57cd1e8, 0x2e5ab8ac, 0, 0, 0, 0, 0, 0x6e27d590, 0xe705bc54, 0, 0x5fe3a318, 0xd8c189dc, 0, 0, 0, 0, 0, 0x195a3330, 0, 0x923819f4, 0xb1600b8, 0, 0x83f3e77c, 0, 0, 0, 0, 0, 0, 0x35e29820, 0xaec07ee4, 0x279e65a8, 0xa07c4c6c, 0, 0, 0, 0, 0, 0x8ab03a80, 0x38e2144, 0, 0xcafe, 0xbeef, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0x75afb504, 0xee8d9bc8, 0x676b828c, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xa7389f70, 0x20168634, 0x98f46cf8, 0x11d253bc, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x526afd10, 0, 0xcb48e3d4, 0xe9bca733, 0x8c4344aa, 0, 0, 0, 0, 0x519f70a0, 0, 0xca7d5764, 0x435b3e28, 0xbc3924ec, 0, 0, 0, 0, 0, 0, 0x35e29820, 0xaec07ee4, 0x279e65a8, 0xa07c4c6c, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x6e27d590, 0xe705bc54, 0x5fe3a318, 0x841d646f, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x168e2157, 0x59275014, 0xd20536d8, 0x4ae31d9c, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x526afd10, 0xcb48e3d4, 0xe9bca733, 0x8c4344aa, 0, 0, 0, 0, 0, 0, 0x35170bb0, 0xadf4f274, 0, 0x26d2d938, 0, 0x9fb0bffc, 0, 0, 0, 0, 0, 0, 0, 0x6e27d590, 0xe705bc54, 0x5fe3a318, 0x841d646f, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x519f70a0, 0, 0xca7d5764, 0x435b3e28, 0xbc3924ec, 0, 0, 0, 0x2c53bd68, 0, 0xaec07ee4, 0x279e65a8, 0xa07c4c6c, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x526afd10, 0xcb48e3d4, 0xe9bca733, 0x8c4344aa, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x6e27d590, 0xe705bc54, 0x5fe3a318, 0x2e9ac9a3, 0, 0, 0, 0, 0, 0x519f70a0, 0xca7d5764, 0x88f88f1, 0x96dca3c0, 0, 0, 0, 0, 0, 0x195a3330, 0x923819f4, 0xb1600b8, 0x1b531c81, 0, 0, 0, 0, 0, 0x2c53bd68, 0, 0xaec07ee4, 0, 0x279e65a8, 0xa07c4c6c, 0, 0, 0, 0, 0, 0, 0, 0x526afd10, 0xcb48e3d4, 0xe9bca733, 0x58fadc17, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x35170bb0, 0x1a0c7f8a, 0xc33cb9c3, 0, 0x15e02664, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0x195a3330, 0x923819f4, 0xb1600b8, 0, 0x1b531c81, 0, 0, 0, 0, 0, 0, 0x1ae15a0, 0xe705bc54, 0x5fe3a318, 0x2e9ac9a3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xf18275b1, 0xe7d148c4, 0x1234, 0, 0xd3abf697, 0, 0] }
payoff: { kind: cpu, show: cache }
skills: ["Direct-mapped caches", "Write policies"]
debrief: |
  Look at what a store does. If the line is here it updates it, and it always goes to memory as well. That's **write-through**: the memory is never out of date. If the line isn't here, the store doesn't bring it in.

  It's the simplest thing that works, and stores pay for it. Each one waits for the slow memory whether it hits or not. The last lesson of this unit does the sums, and looks at the other way.

  One subtle thing went right by itself. During a refill the old tag is still valid while its words are being overwritten one by one. Nobody can see the mess, because the CPU is stuck on this one access until the new tag goes in. A cache that lets the CPU carry on during a miss has to be more careful.
---

Time to put the cache together. Your `tag_store` knows what's here and your `refill` fetches what isn't. They're wired up for you. You add the 32 words and the decisions.

**A load** that hits gets its word in the same clock. A load that misses waits. `stall` stays 1 while the line comes in, and on the clock after the last word the same load looks again and hits.

**A store** goes to memory, always. The CPU waits for the ack. If the line happens to be in the cache, change the copy too, or the next load will get an old value.

| | in the cache | what the memory sees | stall |
|---|---|---|---|
| load, hit | read `rdata` | nothing | 0 |
| load, miss | four words come in | the line's first address, held until the last word | 1 until the hit |
| store, hit | change the word on the ack | the word | 1 until the ack |
| store, miss | leave it alone | the word | 1 until the ack |

The CPU promises to keep `addr` and the rest still while `stall` is 1.
