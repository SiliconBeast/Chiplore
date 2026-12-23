// Unit 6's timing model. One instruction wide and in order it has to be the pipeline of unit 2
// (which is held to the Verilog) and the cache of unit 3. Out of order it's checked against the
// rules themselves, on every program and on random code. Then every number the lessons quote.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assemble } from '../../src/lib/riscv/asm.js';
import { runCached } from '../../src/lib/riscv/cache.js';
import { runModel } from '../../src/lib/riscv/computer.js';
import { limits } from '../../src/lib/riscv/limits.js';
import { narrateWide } from '../../src/lib/riscv/narrate-wide.js';
import { runPipe } from '../../src/lib/riscv/pipeline.js';
import { cachePrograms, pipePrograms, widePrograms } from '../../src/lib/riscv/programs.js';
import { comparators, FLIGHTS, renameAll, runWide, traceOf } from '../../src/lib/riscv/wide.js';

const all = [...new Map([...pipePrograms, ...cachePrograms, ...widePrograms].map((p) => [p.id, p])).values()];
const prog = (id) => assemble(all.find((p) => p.id === id).src);
const trace = (id) => traceOf(runModel(prog(id)).log);

let seed = 1;
const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
function randomProgram(k) {
  seed = k * 7919;
  const reg = () => `x${5 + rnd(6)}`, lines = ['li x28, 0x200', ...[5, 6, 7, 8, 9, 10].map((r) => `li x${r}, ${rnd(2000)}`)];
  for (let i = 0; i < 60; i++) {
    const w = rnd(10);
    if (w < 4) lines.push(`${['add', 'sub', 'xor', 'and'][rnd(4)]} ${reg()}, ${reg()}, ${reg()}`);
    else if (w < 6) lines.push(`lw ${reg()}, ${4 * rnd(100)}(x28)`);
    else if (w < 7) lines.push(`sw ${reg()}, ${4 * rnd(100)}(x28)`);
    else if (w < 9) { lines.push(`${['beq', 'bne', 'blt'][rnd(3)]} ${reg()}, ${reg()}, l${i}`, `addi ${reg()}, ${reg()}, 1`, `l${i}: addi ${reg()}, ${reg()}, 3`); }
    else lines.push(`addi ${reg()}, ${reg()}, ${rnd(50)}`);
  }
  return assemble(`${lines.join('\n')}\nend: j end`);
}

test('one at a time and in order, it is the pipeline of unit 2, instruction by instruction', () => {
  for (const [id, p] of [...all.map((q) => [q.id, assemble(q.src)]), ...Array.from({ length: 40 }, (_, i) => [`random ${i}`, randomProgram(i + 1)])]) {
    const pipe = runPipe(p), wide = runWide(traceOf(runModel(p).log));
    assert.equal(wide.clocks, pipe.clocks.length, id);
    assert.deepEqual(wide.insts.map((i) => i.r), pipe.insts.filter((i) => i.at.W).map((i) => i.at.W[0]), id);
    assert.deepEqual(wide.insts.map((i) => i.x), pipe.insts.filter((i) => i.at.W).map((i) => i.at.X[0]), id);
  }
});

test('with slow memory, it is the cache of unit 3', () => {
  // Unit 3 waits for its stores, and this model leaves them to a queue, so only programs that just load.
  for (const id of ['rows', 'cols', 'pair', 'list', 'list2']) assert.equal(runWide(trace(id), { slow: true }).clocks, runCached(prog(id)).clocks, id);
});

test('whatever the shape, no rule is ever broken', () => {
  const traces = [...all.map((p) => [p.id, trace(p.id)]), ...Array.from({ length: 25 }, (_, i) => [`random ${i}`, traceOf(runModel(randomProgram(i + 1)).log)])];
  let ahead = 0;
  for (const [id, t] of traces) for (const width of [1, 2, 4]) for (const order of ['in', 'out']) for (const rename of [true, false]) for (const slow of [false, true]) {
    const window = 16, r = runWide(t, { width, order, rename, slow, window, guess: 'two' }), at = `${id} ${width} ${order} ${rename} ${slow}`;
    const per = (key, only = () => true) => { const n = new Map(); for (const i of r.insts) if (only(i)) n.set(i[key], (n.get(i[key]) ?? 0) + 1); return Math.max(0, ...n.values()); };
    for (const key of ['f', 'dec', 'x', 'r']) assert.ok(per(key) <= width, `${at}: ${key}`);
    assert.ok(per('x', (i) => i.load || i.store) <= 1 && per('x', (i) => i.branch || i.jump) <= 1, at);
    const last = new Array(32).fill(null);
    r.insts.forEach((i, k) => {
      const before = r.insts[k - 1];
      assert.ok(i.f < i.dec && i.dec < i.x && i.x + 2 <= i.r && i.ready <= i.r, `${at}: ${k} in its own order`);
      if (before) {
        assert.ok(before.f <= i.f && before.dec <= i.dec && before.r <= i.r, `${at}: ${k} is fetched, decoded and finished in program order`);
        if (order === 'in') assert.ok(before.x <= i.x, at); else if (i.x < before.x) ahead++;
        if (before.wrong) assert.ok(i.f > before.x, `${at}: nothing right is fetched before a wrong guess is found`);
      }
      for (const rs of i.reads) if (last[rs]) assert.ok(last[rs].ready <= i.x, `${at}: ${k} has x${rs}`);
      if (order === 'out') {
        if (r.insts[k - window]) assert.ok(r.insts[k - window].r <= i.dec, `${at}: the window`);
        if (i.load) for (const s of r.insts.slice(0, k)) if (s.store) assert.ok(s.x < i.x, `${at}: ${k} knows the stores before it`);
        if (!rename && i.rd) for (const o of r.insts.slice(Math.max(0, k - window), k)) {
          if (o.reads.includes(i.rd)) assert.ok(o.x <= i.x, `${at}: ${k} overwrites what ${o.id} reads`);
          if (o.rd === i.rd) assert.ok(o.ready < i.ready, `${at}: ${k} and ${o.id} write x${i.rd}`);
        }
      }
      if (i.rd) last[i.rd] = i;
    });
    if (slow && order === 'out') for (const i of r.insts) if (i.missed) assert.ok(r.insts.filter((o) => o.missed && o.x <= i.x && o.ready > i.x).length <= FLIGHTS, `${at}: lines on their way`);
    for (let c = 0; c < r.clocks; c += 7) assert.doesNotMatch(narrateWide(r, c, { order, slow }), /undefined|NaN|xnull/, at);
  }
  assert.ok(ahead > 1000, 'the check would notice nothing if nobody ever overtook');
});

test('after renaming, reading by the new names finds the same producers, and no register is written twice', () => {
  for (const id of ['sort', 'cols', 'reuse']) {
    const t = trace(id), named = renameAll(t), wide = runWide(t);
    assert.equal(new Set(named.filter((i) => i.to).map((i) => i.to.phys)).size, named.filter((i) => i.to).length);
    named.forEach((i, k) => assert.deepEqual(i.from.map((f) => f.by).filter((b) => b !== null), wide.insts[k].from));
  }
});

test('the numbers in unit 6’s lessons', { timeout: 60_000 }, () => {
  const clocks = (id, o) => runWide(trace(id), o).clocks, two = { guess: 'two' };
  assert.deepEqual([1, 2].flatMap((width) => [clocks('apart', { width }), clocks('chain', { width })]), [11, 9, 8, 8]);
  assert.deepEqual([1, 2].map((width) => clocks('sort', { width })), [309, 254]);
  assert.deepEqual([1, 2, 4].map((width) => clocks('sort', { ...two, width })), [261, 192, 168]);
  const sort = trace('sort');
  assert.deepEqual([sort.length, sort.filter((i) => i.taken).length], [202, 40]);
  assert.deepEqual([[1, 'no'], [2, 'no'], [2, 'two']].map(([width, guess]) => runWide(sort, { width, guess }).ipc.toFixed(2)), ['0.65', '0.80', '1.05']);
  assert.deepEqual([1, 2, 4, 8].map(comparators), [4, 16, 64, 256]);
  const slow = { ...two, slow: true, width: 2 }, out = { ...slow, order: 'out' };
  assert.deepEqual([clocks('cols', { ...slow, width: 1 }), clocks('cols', slow), clocks('cols', { ...out, rename: false }), clocks('cols', out), clocks('cols', { ...out, window: 64 }), clocks('cols', { ...out, window: 256 })], [1994, 1858, 1674, 553, 441, 441]);
  const cols = runWide(trace('cols'), out), first = cols.insts.find((i) => i.missed);
  assert.deepEqual([cols.misses, first.ready - first.x, FLIGHTS], [64, 26, 4]);
  // "Step to clock 25": no number has arrived, and the CPU is several trips on.
  assert.ok(first.r > 24 && cols.insts.filter((i) => i.load && i.x >= 0 && i.x < 25).length >= 2, `${first.r}`);
  // Job two in the renaming lesson: waits for the load without renaming, long over with it.
  const li = (rename) => runWide(trace('reuse'), { width: 2, order: 'out', slow: true, rename }).insts[3].x;
  assert.ok(li(true) < 5 && li(false) > 25);
  const shown = Object.fromEntries(limits().map((p) => [p.id, p.lines.map((l) => l.ipc.map((v) => v.toFixed(2)))]));
  assert.deepEqual(shown.mandel, [['0.92', '1.53', '2.07', '2.07'], ['0.92', '1.54', '2.11', '2.12'], ['1.00', '1.91', '2.94', '2.94']]);
  assert.deepEqual([shown.cols[0], shown.cols[1][0]], [['0.18', '0.20', '0.20', '0.20'], '0.78']);
});
