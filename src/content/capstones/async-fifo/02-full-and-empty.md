---
title: Full and empty, from Gray pointers
topic: "async FIFO full and empty flags"
capstone: async-fifo
stage: 2
top: fifo_flags
summary: "Tell a full FIFO from an empty one by comparing two Gray pointers, without converting them back."
ports:
  - { name: wgray, dir: in, width: 5, about: "Write pointer, Gray code" }
  - { name: rgray, dir: in, width: 5, about: "Read pointer, Gray code" }
  - { name: empty, dir: out, about: "1 when the reader has caught up with the writer" }
  - { name: full, dir: out, about: "1 when the writer is a whole lap (16) ahead of the reader" }
starter: |
  module fifo_flags (
    input  wire [4:0] wgray,
    input  wire [4:0] rgray,
    output wire       empty,
    output wire       full
  );
    assign empty = (wgray == rgray);
    // The binary trick: top bit differs, the rest match. Not true in Gray.
    assign full  = (wgray[4] != rgray[4]) && (wgray[3:0] == rgray[3:0]);
  endmodule
solution: |
  module fifo_flags (
    input  wire [4:0] wgray,
    input  wire [4:0] rgray,
    output wire       empty,
    output wire       full
  );
    // Same count, same code.
    assign empty = (wgray == rgray);

    // 16 apart means the binary top bit differs and the rest match. In Gray,
    // flipping the binary top bit flips the top two Gray bits, and leaves the rest.
    assign full = (wgray == {~rgray[4:3], rgray[2:0]});
  endmodule
hints:
  - "Empty is easy: the pointers are equal."
  - "Write out the Gray codes for 3 and 19 (3 + 16). Which bits differ?"
  - "Gray bit 3 is binary bit 4 XOR binary bit 3. Flip binary bit 4 and Gray bits 4 and 3 both flip."
phases:
  - { name: "Equal pointers: empty", cycles: 6, set: { wgray: { seq: [0, 1, 3, 2, 6, 24] }, rgray: { seq: [0, 1, 3, 2, 6, 24] } } }
  - { name: "A lap apart: full", cycles: 6, set: { wgray: { seq: [24, 25, 27, 26, 30, 0] }, rgray: { seq: [0, 1, 3, 2, 6, 24] } } }
  - { name: "Neither", cycles: 6, set: { wgray: { seq: [1, 3, 2, 6, 8, 12] }, rgray: { seq: [0, 0, 1, 3, 24, 0] } } }
  - { name: "Random pointers", cycles: 2000, set: { wgray: random, rgray: random } }
payoff: { kind: fifo, show: flags }
skills: ["Async FIFOs", "Multi-bit crossings"]
debrief: |
  This is the comparison at the heart of the classic async FIFO design, and the reason it's worth learning to see through Gray code instead of converting back. Converting a Gray pointer to binary takes a chain of XORs as long as the pointer, sitting right in the path that decides whether the writer may write. Comparing in Gray is one equality check.

  In a real FIFO each side compares its own pointer with a copy of the other side's that went through two flip-flops on its clock. That copy is a couple of cycles old, so the flags are pessimistic: the writer may think it's full a moment after the reader freed a slot. That's safe. The opposite, a flag that's optimistic, would lose data.
---

Your write pointer and read pointer are both 5-bit counts, sent around in Gray code. The FIFO holds 16 entries, and the pointers count to 32 so that two cases look different:

- **Empty:** the reader has read everything written. The two counts are equal.
- **Full:** the writer is exactly 16 ahead, one whole lap. In binary, the top bits differ and the bottom 4 bits match.

You get the pointers already in Gray code, and you should compare them as Gray code. No converting back to binary. No clock: these are plain logic.

Empty is the same as it would be in binary. Full is where the starter goes wrong: it copies the binary rule, but Gray code doesn't keep that shape. Work out what count 16 more looks like in Gray, using the table from last stage:

| count | 3 | 19 | 8 | 24 |
|---|---|---|---|---|
| gray | 00010 | 11010 | 01100 | 10100 |
