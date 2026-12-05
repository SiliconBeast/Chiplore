// Starter tests for the in-browser cocotb labs. `design` is a key in
// src/lib/coco/models.js. Keep starters short enough to read in one go.

export const labs = {
  'dff-first': {
    design: 'dff',
    file: 'test_dff.py',
    task: 'Run it, then break it: change the check to <code>assert dut.q.value != bit</code> and read what the failure tells you.',
    code: `import cocotb
from cocotb.clock import Clock
from cocotb.triggers import FallingEdge, RisingEdge, ReadOnly


@cocotb.test()
async def q_follows_d(dut):
    """q should copy d on every rising edge."""
    Clock(dut.clk, 10, unit="ns").start()

    for bit in [1, 0, 1, 1, 0]:
        await FallingEdge(dut.clk)   # change d away from the edge
        dut.d.value = bit
        await RisingEdge(dut.clk)    # the flip-flop samples d here
        await ReadOnly()             # let q settle before looking
        assert dut.q.value == bit
        dut._log.info("d=%s  q=%s", bit, dut.q.value)
`,
  },

  'counter-reset': {
    design: 'counter',
    file: 'test_counter.py',
    task: 'Add a third test, <code>holds_when_disabled</code>, that sets <code>en</code> to 0 and checks the count stays put for a few cycles.',
    hint: 'Copy <code>counts_up</code>, set <code>dut.en.value = 0</code> after the reset, remember the count, wait a few <code>ClockCycles</code>, and compare.',
    code: `import cocotb
from cocotb.clock import Clock
from cocotb.triggers import ClockCycles, FallingEdge, ReadOnly


async def reset(dut):
    dut.rst.value = 1
    dut.en.value = 0
    await ClockCycles(dut.clk, 2)
    await FallingEdge(dut.clk)
    dut.rst.value = 0


@cocotb.test()
async def reset_clears(dut):
    Clock(dut.clk, 10, unit="ns").start()
    await reset(dut)
    assert dut.count.value == 0


@cocotb.test()
async def counts_up(dut):
    Clock(dut.clk, 10, unit="ns").start()
    await reset(dut)
    dut.en.value = 1
    await ClockCycles(dut.clk, 5)
    await ReadOnly()
    assert dut.count.value == 5
`,
  },

  'decade-bug': {
    design: 'decade',
    file: 'test_decade.py',
    task: 'This test passes. The design still has a bug. Make the test long enough to catch it.',
    hint: 'A decade counter is only interesting where it wraps. Check more than ten cycles, and compare against <code>i % 10</code>.',
    code: `import cocotb
from cocotb.clock import Clock
from cocotb.triggers import ClockCycles, FallingEdge, RisingEdge, ReadOnly


@cocotb.test()
async def counts_in_decimal(dut):
    Clock(dut.clk, 10, unit="ns").start()
    dut.rst.value = 1
    await ClockCycles(dut.clk, 2)
    await FallingEdge(dut.clk)
    dut.rst.value = 0

    for i in range(1, 6):
        await RisingEdge(dut.clk)
        await ReadOnly()
        assert dut.digit.value == i % 10
`,
  },

  'adder-random': {
    design: 'adder',
    file: 'test_adder.py',
    task: 'Two hundred random sums in a blink. Try <code>random.seed(1)</code> at the top of the test, run twice, and notice the waves are identical.',
    code: `import random

import cocotb
from cocotb.triggers import Timer


@cocotb.test()
async def corners(dut):
    """The cases people forget: zero, max, and the carry."""
    for a, b in [(0, 0), (255, 0), (0, 255), (255, 255), (128, 128)]:
        dut.a.value = a
        dut.b.value = b
        await Timer(1, unit="ns")
        assert dut.sum.value == a + b


@cocotb.test()
async def random_sums(dut):
    for _ in range(200):
        a = random.randrange(256)
        b = random.randrange(256)
        dut.a.value = a
        dut.b.value = b
        await Timer(1, unit="ns")
        assert dut.sum.value == a + b
`,
  },
};
