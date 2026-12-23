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

const pick = (...ids) => ids.map((id) => programs.find((p) => p.id === id));

/** For the pipeline bench: short ones that each show one thing, then the same programs as before. */
export const pipePrograms = [
  {
    id: 'apart', title: 'Seven strangers', ends: 'Nobody needed anybody else’s answer.',
    src: `# Seven instructions that have nothing to do with each other
      li   x5, 5
      li   x6, 6
      li   x7, 7
      li   x8, 8
      li   x9, 9
      li   x10, 10
end:  j    end`,
  },
  {
    id: 'chain', title: 'A chain of adds', ends: 'x8 ends at 24.',
    src: `# Every line needs the line before it
      li   x5, 3
      add  x6, x5, x5
      add  x7, x6, x6
      add  x8, x7, x7
end:  j    end`,
  },
  {
    id: 'list', title: 'Add up a list', ends: 'x5 ends at 100.',
    src: `# The add needs what the load just above it is fetching
      la   x7, list
      addi x8, x7, 16   # one past the end
      li   x5, 0
loop: lw   x10, 0(x7)
      add  x5, x5, x10
      addi x7, x7, 4
      bne  x7, x8, loop
end:  j    end

      .data
list: .word 10, 20, 30, 40`,
  },
  {
    id: 'list2', title: 'Add up a list, reordered', ends: 'x5 ends at 100, one clock sooner every time round.',
    src: `# The same loop with two lines swapped
      la   x7, list
      addi x8, x7, 16   # one past the end
      li   x5, 0
loop: lw   x10, 0(x7)
      addi x7, x7, 4
      add  x5, x5, x10
      bne  x7, x8, loop
end:  j    end

      .data
list: .word 10, 20, 30, 40`,
  },
  ...pick('sum', 'hello', 'sort', 'times'),
];

/** For stage 2 of the pipeline build, where nothing looks out for hazards yet. */
export const barePrograms = [
  {
    id: 'spaced', title: 'Three nops between friends', ends: 'x7 ends at 12, because the nops gave each answer time to be written.',
    src: `# Each answer is used four instructions later, once it's safely written
      li   x5, 3
      nop
      nop
      nop
      add  x6, x5, x5
      nop
      nop
      nop
      add  x7, x6, x6
      nop
      nop
      nop
end:  j    end`,
  },
  ...pipePrograms.slice(0, 2), ...pick('sum'),
];

const matrix = (id, title, ends, setup, step) => ({
  id, title, ends,
  src: `# An 8 by 8 table, stored a row at a time. Add it all up.
      la   x7, table
      li   x5, 0          # the sum
      li   x8, 8          # ${setup}
outer: mv  x9, x7
      li   x11, 8
inner: lw  x10, 0(x9)
      add  x5, x5, x10
      ${step[0]}
      addi x11, x11, -1
      bnez x11, inner
      ${step[1]}
      addi x8, x8, -1
      bnez x8, outer
end:  j    end

      .data
table:
${Array.from({ length: 8 }, (_, r) => `      .word ${Array.from({ length: 8 }, (_, c) => 8 * r + c + 1).join(', ')}`).join('\n')}`,
});

/** For the cache bench. All of them spend their time in data memory. */
export const cachePrograms = [
  matrix('rows', 'Add up a table, along the rows', 'x5 ends at 2080.', 'rows left', ['addi x9, x9, 4     # one to the right', 'addi x7, x7, 32    # down a row']),
  matrix('cols', 'The same table, down the columns', 'x5 ends at 2080, the same as along the rows.', 'columns left', ['addi x9, x9, 32    # one down', 'addi x7, x7, 4     # right a column']),
  {
    id: 'pair', title: 'Two lists, side by side', ends: 'x5 ends at 396.',
    src: `# Add up a[i] + b[i]. The lists start 128 bytes apart.
      la   x7, a
      la   x8, b
      li   x9, 8
      li   x5, 0
loop: lw   x10, 0(x7)
      lw   x11, 0(x8)
      add  x5, x5, x10
      add  x5, x5, x11
      addi x7, x7, 4
      addi x8, x8, 4
      addi x9, x9, -1
      bnez x9, loop
end:  j    end

      .data
a:    .word 1, 2, 3, 4, 5, 6, 7, 8
      .word 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
      .word 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
b:    .word 10, 20, 30, 40, 50, 60, 70, 80`,
  },
  ...pick('sort', 'hello'),
  {
    id: 'mark', title: 'Write one word in every line', ends: 'Sixteen words written, each in a line of its own.',
    src: `# One store to each line of 16 bytes, all the way through memory
      li   x7, 0x200
      li   x8, 0x300
      li   x5, 1
loop: sw   x5, 0(x7)
      addi x7, x7, 16
      bne  x7, x8, loop
end:  j    end`,
  },
];

/** Unit 6: for the bench that starts more than one instruction per clock. */
export const widePrograms = [
  ...pipePrograms.slice(0, 2),
  {
    id: 'reuse', title: 'Two jobs, one name', ends: 'x7 ends at 43 and x9 at 101.',
    src: `# Two little jobs that have nothing to do with each other,
# except that both of them keep something in x5
      la   x10, there
      lw   x5, 0(x10)    # job one: fetch a number
      addi x7, x5, 1     #   and add 1
      li   x5, 100       # job two: a number
      addi x9, x5, 1     #   and add 1
end:  j    end

      .data
there: .word 42`,
  },
  ...['list', 'sum', 'sort', 'cols', 'pair'].map((id) => [...pipePrograms, ...cachePrograms].find((p) => p.id === id)),
];

const TURN_ON = `      la   x5, tick
      csrw mtvec, x5       # where to go
      li   x20, 0x1000     # the devices
      li   x5, 200
      sw   x5, 0x14(x20)   # compare: the first one, at clock 200
      li   x5, 0x80
      csrw mie, x5         # the timer may interrupt
      csrsi mstatus, 8     # and interrupts are on`;
const NEXT_TICK = `      lw   x29, 0x14(x20)
      addi x29, x29, 200
      sw   x29, 0x14(x20)  # the next one, 200 clocks after this one was due`;

/** Unit 4: assemble these with { traps: true }. */
export const socPrograms = [
  {
    id: 'ticks', title: 'Count, and be interrupted', ends: 'x10 got to 150, and the handler ran in between.',
    src: `# The main program counts. It knows nothing about the handler.
${TURN_ON}
      li   x28, 0
      li   x10, 0
      li   x11, 150
work: addi x10, x10, 1
      bne  x10, x11, work
      csrci mstatus, 8     # interrupts off, and stop
end:  j    end

# The handler. Nobody else uses x28 and x29.
tick: addi x28, x28, 1
      sw   x28, 0x20(x20)  # show it on the LEDs
${NEXT_TICK}
      mret`,
  },
  {
    id: 'mess', title: 'A handler that leaves a mess', ends: 'The sum of 1 to 100 should be 5050. Look at x10.',
    src: `# Add up 1 to 100 in x10. The handler borrows x10 and doesn't give it back.
${TURN_ON}
      li   x10, 0
      li   x11, 100
work: add  x10, x10, x11
      addi x11, x11, -1
      bnez x11, work
      csrci mstatus, 8
end:  j    end

tick: li   x10, 1
      sw   x10, 0x20(x20)
${NEXT_TICK}
      mret`,
  },
  {
    id: 'tidy', title: 'The same, but it tidies up', ends: 'x10 is 5050, as it should be.',
    src: `# The same sum. This handler puts x10 back the way it found it.
${TURN_ON}
      li   x10, 0
      li   x11, 100
work: add  x10, x10, x11
      addi x11, x11, -1
      bnez x11, work
      csrci mstatus, 8
end:  j    end

tick: sw   x10, 0x200(x0)  # keep it safe
      li   x10, 1
      sw   x10, 0x20(x20)
${NEXT_TICK}
      lw   x10, 0x200(x0)  # and put it back
      mret`,
  },
  {
    id: 'stuck', title: 'Nobody moves the alarm', ends: '',
    src: `# The handler forgets to set the next time, so the timer never stops asking.
${TURN_ON}
      li   x28, 0
      li   x10, 0
      li   x11, 150
work: addi x10, x10, 1
      bne  x10, x11, work
      csrci mstatus, 8
end:  j    end

tick: addi x28, x28, 1
      mret`,
  },
  {
    id: 'wait', title: 'Print, and wait for the line', ends: 'All of it was sent.',
    src: `# Store the letters as fast as they'll go. The queue has room for four.
      li   x20, 0x1000
      la   x7, text
next: lw   x6, 0(x7)
      beqz x6, count
      sw   x6, 0(x20)
      addi x7, x7, 4
      j    next
# Now do some work
count:
      li   x10, 0
      li   x11, 150
work: addi x10, x10, 1
      bne  x10, x11, work
end:  j    end

      .data
text: .word 'H', 'E', 'L', 'L', 'O', ' ', 'C', 'H', 'I', 'P', 0`,
  },
  {
    id: 'both', title: 'Print while you work', ends: 'All of it was sent, and nobody waited for it.',
    src: `# The same text and the same work. The handler sends a letter every 100 clocks,
# which is slower than the line, so there's always room.
      la   x5, tick
      csrw mtvec, x5
      li   x20, 0x1000
      li   x5, 60
      sw   x5, 0x14(x20)
      li   x5, 0x80
      csrw mie, x5
      la   x28, text
      csrsi mstatus, 8
      li   x10, 0
      li   x11, 150
work: addi x10, x10, 1
      bne  x10, x11, work
last: lw   x12, 0(x28)     # has it sent everything?
      bnez x12, last
      csrci mstatus, 8
end:  j    end

tick: lw   x29, 0(x28)     # the next letter
      beqz x29, set
      sw   x29, 0(x20)
      addi x28, x28, 4
set:  lw   x29, 0x14(x20)
      addi x29, x29, 100
      sw   x29, 0x14(x20)
      mret

      .data
text: .word 'H', 'E', 'L', 'L', 'O', ' ', 'C', 'H', 'I', 'P', 0`,
  },
];
