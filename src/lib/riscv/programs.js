// Programs for the CPU bench. Short enough to follow a clock at a time.
// x-names on purpose: x5 is a row in the register file, t0 is a convention.
export const programs = [
  {
    id: 'sum', title: 'Add up 1 to 10', ends: 'x5 ends at 55.',
    src: `# 1 + 2 + ... + 10
      li   x5, 0        # the total
      li   x6, 1        # the next number
      li   x7, 10       # the last one
loop: add  x5, x5, x6
      addi x6, x6, 1
      ble  x6, x7, loop
end:  j    end`,
  },
  {
    id: 'hello', title: 'Print a word', ends: 'The console says CHIP.',
    src: `# Any store to 0x1000 shows up on the console
      la   x5, text
      li   x6, 0x1000
next: lw   x7, 0(x5)    # one letter
      beqz x7, end      # a 0 ends the word
      sw   x7, 0(x6)
      addi x5, x5, 4
      j    next
end:  j    end

      .data
text: .word 'C', 'H', 'I', 'P', 0`,
  },
  {
    id: 'sort', title: 'Sort six numbers', ends: 'The data memory ends in order.',
    src: `# Bubble sort: walk the list, swap neighbours that are the wrong way round,
# and start again until a whole walk needs no swap.
      la   x5, list
again:
      li   x6, 0        # did we swap anything?
      mv   x7, x5       # where we are
      li   x8, 5        # pairs left to look at
pair: lw   x10, 0(x7)
      lw   x11, 4(x7)
      ble  x10, x11, fine
      sw   x11, 0(x7)
      sw   x10, 4(x7)
      li   x6, 1
fine: addi x7, x7, 4
      addi x8, x8, -1
      bnez x8, pair
      bnez x6, again
end:  j    end

      .data
list: .word 42, 7, -3, 19, 7, 0`,
  },
  {
    id: 'times', title: 'Multiply without a multiplier', ends: 'x10 ends at 1702, which is 37 x 46.',
    src: `# A function call. x10 and x11 go in, x10 comes out, x1 remembers the way back.
      li   x10, 37
      li   x11, 46
      call times
end:  j    end

# Shift and add, one bit of x11 at a time
times:
      li   x12, 0
bit:  andi x13, x11, 1
      beqz x13, skip
      add  x12, x12, x10
skip: slli x10, x10, 1
      srli x11, x11, 1
      bnez x11, bit
      mv   x10, x12
      ret`,
  },
];
