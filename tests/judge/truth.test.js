// Checks the interview set's references from outside. problems.test.js only proves that a
// reference agrees with itself; here each one has to do what its statement promises,
// worked out in JavaScript from the inputs alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as sim from '../../src/sim/index.js';
import { judge } from '../../src/lib/judge/index.js';
import { loadProblems } from './load.js';

const P = Object.fromEntries(loadProblems().map((p) => [p.slug, p]));
const int = (s) => (/^[01]+$/.test(s) ? parseInt(s, 2) : NaN);

/** Run a reference on its own stimulus. Rows are one object of numbers per cycle (NaN = has an x). */
async function run(slug) {
  const r = await judge(P[slug], P[slug].solution, sim);
  assert.equal(r.status, 'pass');
  const t = r.traces.ref;
  const nums = (v) => Object.fromEntries(Object.entries(v).map(([k, s]) => [k, int(s)]));
  return { rows: t.cycles.map((c) => nums(c.values)), steps: t.steps.map((s) => ({ t: s.t, ...nums(s.values) })) };
}

/** Values just before each rising edge of a clock, off the full trace. Works for any clock. */
const edges = (steps, clk) => steps.slice(1).flatMap((s, i) => (steps[i][clk] === 0 && s[clk] === 1 ? [steps[i]] : []));

/** Step a model along a clocked problem: `out(state, inputs)` must match, then `next` runs. */
async function follow(slug, state, out, next) {
  const { rows } = await run(slug);
  let known = false;
  for (const [c, v] of rows.entries()) {
    if (known) for (const [k, want] of Object.entries(out(state, v))) assert.equal(v[k], want, `cycle ${c}: ${k}`);
    if (v.rst === 1) known = true;
    state = next(state, v);
  }
}

test('barrel-rotate matches string rotation', async () => {
  for (const v of (await run('barrel-rotate')).rows) {
    const s = v.d.toString(2).padStart(8, '0');
    const n = v.right ? 8 - v.amt : v.amt;
    assert.equal(v.q, parseInt(s.slice(n) + s.slice(0, n), 2));
  }
});

test('saturating-add clamps the true sum', async () => {
  const signed = (x) => (x > 127 ? x - 256 : x);
  for (const v of (await run('saturating-add')).rows) {
    const s = signed(v.a) + signed(v.b);
    assert.equal(signed(v.y), Math.max(-128, Math.min(127, s)));
    assert.equal(v.sat, s > 127 || s < -128 ? 1 : 0);
  }
});

test('forward-or-stall picks the newest writer, and never register 0', async () => {
  for (const v of (await run('forward-or-stall')).rows) {
    const from = (rs) => {
      const writers = [[v.mem_we, v.mem_rd], [v.wb_we, v.wb_rd]];
      return rs === 0 ? 0 : writers.findIndex(([we, rd]) => we && rd === rs) + 1;
    };
    assert.deepEqual([v.fwd1, v.fwd2], [from(v.ex_rs1), from(v.ex_rs2)]);
    assert.equal(v.stall, v.ex_load && v.ex_rd && [v.id_rs1, v.id_rs2].includes(v.ex_rd) ? 1 : 0);
  }
});

test('divide-by-three is high for 3 half periods and low for 3', async () => {
  const { rows } = await run('divide-by-three');
  const on = rows.slice(6, 72); // from reset release to the second reset
  assert.equal(on.findIndex((v) => v.clk_out === 1), on.findIndex((v) => v.clk === 1), 'rises with the first clk edge');
  const runs = on.map((v) => v.clk_out).join('').match(/1+|0+/g).slice(1, -1);
  assert.ok(runs.length > 15);
  for (const r of runs) assert.equal(r.length, 3);
});

test('top-two equals sorting everything seen', async () => {
  await follow('top-two', [],
    (seen) => { const s = [0, 0, ...seen].sort((a, b) => b - a); return { first: s[0], second: s[1] }; },
    (seen, v) => (v.rst ? [] : v.valid ? [...seen, v.x] : seen));
});

test('serial-divider divides, sixteen clocks after start', async () => {
  const { rows } = await run('serial-divider');
  let job = null, answers = 0;
  for (const [c, v] of rows.entries()) {
    if (c < 1) continue;
    if (v.done) {
      assert.ok(job && c === job.c + 17, `done at ${c}, started at ${job?.c}`);
      assert.deepEqual([v.quo, v.rem], job.den ? [Math.floor(job.num / job.den), job.num % job.den] : [65535, job.num & 255]);
      answers++;
    }
    if (v.rst) job = null;
    else if (v.start && !v.busy) job = { c, num: v.num, den: v.den };
  }
  assert.ok(answers > 80);
});

test('divisible-by-three agrees with BigInt', async () => {
  await follow('divisible-by-three', 0n, (n) => ({ yes: n % 3n === 0n ? 1 : 0 }), (n, v) => (v.rst ? 0n : v.en ? 2n * n + BigInt(v.b) : n));
});

test('spi-controller talks to a mode 0 peripheral', async () => {
  const { rows } = await run('spi-controller');
  let want = null, sent = 0, got = 0, bits = 0, frames = 0;
  for (let c = 1; c < rows.length; c++) {
    const a = rows[c - 1], b = rows[c];
    if (a.cs_n === 1 && a.start && !a.rst) { want = a.tx; sent = got = bits = 0; }
    if (b.sclk === 1 && a.sclk === 0) { sent = (sent << 1) | b.mosi; got = (got << 1) | a.miso; bits++; }
    if (b.sclk === 1) assert.equal(b.mosi, a.mosi, 'mosi is still while sclk rises');
    if (b.done) { assert.deepEqual([bits, sent, b.rx], [8, want, got]); assert.equal(b.cs_n, 1); frames++; }
  }
  assert.ok(frames > 30);
});

test('weighted-round-robin: shares follow the weights, and the order holds', async () => {
  const { rows } = await run('weighted-round-robin');
  const seq = (a, b) => rows.slice(a, b).map((v) => Math.log2(v.gnt)).join('');
  assert.equal(seq(2, 11), '012301230');
  // The last plain turn was requester 0's, so the weighted rounds start with 1.
  assert.match('0001223'.repeat(5), new RegExp(seq(11, 32)));
  await follow('weighted-round-robin', { last: 3, left: 0 }, (s, v) => ({ gnt: v.req ? 1 << pick(s, v) : 0 }), (s, v) => {
    if (v.rst) return { last: 3, left: 0 };
    if (!v.req) return { ...s, left: 0 };
    const w = pick(s, v);
    return stays(s, v) ? { last: w, left: s.left - 1 } : { last: w, left: (v.extra >> (2 * w)) & 3 };
  });
  function stays(s, v) { return s.left > 0 && (v.req >> s.last) & 1; }
  function pick(s, v) { return stays(s, v) ? s.last : [1, 2, 3, 4].map((k) => (s.last + k) % 4).find((k) => (v.req >> k) & 1); }
});

test('bytes-to-word: every byte comes out once, in order, and only the last one waits', async () => {
  await follow('bytes-to-word', { part: [], word: null }, (s, v) => ({
    out_valid: s.word ? 1 : 0,
    in_ready: s.part.length < 3 || !s.word || v.out_ready ? 1 : 0,
    ...(s.word && { out_data: Buffer.from(s.word).readUInt32LE() }),
  }), (s, v) => {
    if (v.rst) return { part: [], word: null };
    let { part, word } = s;
    const room = part.length < 3 || !word || v.out_ready;
    if (v.out_ready) word = null;
    if (v.in_valid && room) part = [...part, v.in_data];
    return part.length === 4 ? { part: [], word: part } : { part, word };
  });
});

test('credit-counter never overspends', async () => {
  await follow('credit-counter', 8, (n, v) => ({ count: n, send: v.want && n ? 1 : 0 }), (n, v) => (v.rst ? 8 : Math.min(8, n - (v.want && n ? 1 : 0) + v.refund)));
});

test('lru-four-way agrees with a list', async () => {
  await follow('lru-four-way', [0, 1, 2, 3], (l) => ({ oldest: l[0] }), (l, v) => (v.rst ? [0, 1, 2, 3] : v.use ? [...l.filter((w) => w !== v.way), v.way] : l));
});

test('cache-tags agrees with a map of lines', async () => {
  const look = (m, v) => { const l = (v.addr >> 2) & 7, base = v.addr & ~3; return { l, base, old: m[l], here: m[l]?.base === base }; };
  await follow('cache-tags', {}, (m, v) => {
    const { old, here } = look(m, v);
    const evict = v.req && old && !here && old.dirty;
    return { hit: v.req && here ? 1 : 0, evict: evict ? 1 : 0, ...(evict && { evict_addr: old.base }) };
  }, (m, v) => {
    if (v.rst) return {};
    if (!v.req) return m;
    const { l, base, old, here } = look(m, v);
    return { ...m, [l]: { base, dirty: here ? old.dirty || v.we === 1 : v.we === 1 } };
  });
});

test('fifo-on-block-ram: a queue where new bytes need one extra clock', async () => {
  // Each entry remembers whether it was stored before the last edge.
  await follow('fifo-on-block-ram', [], (q) => ({
    full: q.length === 8 ? 1 : 0,
    empty: q[0]?.ready ? 0 : 1,
    ...(q[0]?.ready && { dout: q[0].x }),
  }), (q, v) => {
    if (v.rst) return [];
    const room = q.length < 8;
    const rest = (v.rd && q[0]?.ready ? q.slice(1) : q).map((e) => ({ ...e, ready: true }));
    return v.wr && room ? [...rest, { x: v.din, ready: false }] : rest;
  });
});

test('reset-synchronizer: in at once, out after two edges', async () => {
  let since = 0;
  for (const v of (await run('reset-synchronizer')).rows) {
    if (!v.arst_n) since = 0;
    assert.equal(v.rst_n, since >= 2 ? 1 : 0);
    if (v.arst_n) since++;
  }
});

test('pulse-with-receipt: one pulse per accepted event', async () => {
  const { steps } = await run('pulse-with-receipt');
  const sent = edges(steps, 'aclk').filter((v) => !v.arst && v.send && !v.busy).length;
  const seen = edges(steps, 'bclk').filter((v) => !v.brst && v.pulse).length;
  assert.ok(sent > 60);
  assert.ok(sent - seen >= 0 && sent - seen <= 1, `${sent} sent, ${seen} arrived`); // the last may be in flight
});

test('word-handshake: every accepted word arrives once, in order', async () => {
  const { steps } = await run('word-handshake');
  const sent = edges(steps, 'aclk').filter((v) => !v.arst && v.send && v.ready).map((v) => v.din);
  const got = edges(steps, 'bclk').filter((v) => !v.brst && v.valid).map((v) => v.dout);
  assert.ok(sent.length > 80);
  assert.ok(sent.length - got.length <= 1);
  assert.deepEqual(got, sent.slice(0, got.length));
});

test('async-fifo: nothing lost, nothing doubled, and pointers move one bit at a time', async () => {
  const { steps } = await run('async-fifo');
  const wrote = edges(steps, 'wclk').filter((v) => !v.wrst && v.wr && !v.full).map((v) => ({ t: v.t, x: v.din }));
  const read = edges(steps, 'rclk').filter((v) => !v.rrst && v.rd && !v.empty).map((v) => ({ t: v.t, x: v.dout }));
  assert.ok(wrote.length > 500);
  assert.deepEqual(read.map((e) => e.x), wrote.slice(0, read.length).map((e) => e.x));
  assert.ok(wrote.length - read.length <= 8);
  for (const [i, w] of wrote.entries()) if (i >= 8) assert.ok(read[i - 8].t < w.t, `write ${i} would overwrite an unread byte`);
  const ones = (n) => n.toString(2).replace(/0/g, '').length;
  for (const g of ['wgray', 'rgray']) {
    const vals = steps.map((v) => v[g]).filter((n) => !Number.isNaN(n));
    assert.equal(new Set(vals).size, 16, `${g} visits every code`);
    assert.ok(vals.every((n, i) => !i || ones(n ^ vals[i - 1]) <= 1), `${g} changes one bit at a time`);
  }
});

test('clock-switch never makes a short pulse, and a plain mux does', async () => {
  const highs = (rows) => (rows.map((v) => v.clk_out).join('').match(/1+/g) ?? []).map((r) => r.length);
  const { rows } = await run('clock-switch');
  const h = highs(rows);
  assert.ok(h.includes(2) && h.includes(3), 'both clocks get through');
  assert.ok(h.every((n) => n === 2 || n === 3), h.join(' '));
  assert.ok(rows.slice(-12).some((v) => v.clk_out), 'still running at the end');
  // The stimulus has to be able to show the bug, or the problem teaches nothing.
  const mux = rows.map((v) => ({ clk_out: v.sel ? v.clk_b : v.clk_a }));
  assert.ok(highs(mux).some((n) => n === 1), 'a plain mux glitches on this stimulus');
});

test('two-digits lights the segments that draw each digit, and drops a zero in front', async () => {
  // Which of a (top) to g (middle) are lit, read off the shape of the digit.
  const lit = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg', 'abcefg', 'cdefg', 'adef', 'bcdeg', 'adefg', 'aefg'];
  const seg = (d) => [...lit[d]].reduce((s, c) => s | (1 << (c.charCodeAt(0) - 97)), 0);
  for (const v of (await run('two-digits')).rows) {
    assert.equal(v.hi, v.value < 16 ? 0 : seg(v.value >> 4), `value ${v.value}`);
    assert.equal(v.lo, seg(v.value & 15), `value ${v.value}`);
  }
});

test('swap-registers trades, loads and holds', async () => {
  const { rows } = await run('swap-registers');
  let s = null, trades = 0;
  for (const [c, v] of rows.entries()) {
    if (s) assert.deepEqual([v.a, v.b], s, `cycle ${c}`);
    if (v.load) s = [v.a_in, v.b_in]; else if (s && v.swap) { s = [s[1], s[0]]; trades++; }
  }
  assert.ok(trades > 30);
});

test('fan-control decides now and remembers one clock later', async () => {
  const want = (v) => (v.mode === 1 || (v.mode === 2 && v.temp > 30) ? 1 : 0);
  await follow('fan-control', 0, (fan, v) => ({ fan, want: want(v) }), (_, v) => (v.rst ? 0 : want(v)));
});

test('three-speeds ticks on every Nth clock since reset', async () => {
  await follow('three-speeds', 1, (n) => ({ by3: +(n % 3 === 0), by5: +(n % 5 === 0), by12: +(n % 12 === 0) }), (n, v) => (v.rst ? 1 : n + 1));
});

test('kitchen-timer takes the second first, then the five, and stops at 60', async () => {
  await follow('kitchen-timer', { left: 0, ring: 0 }, (s) => s, ({ left }, v) => {
    if (v.rst) return { left: 0, ring: 0 };
    const down = Math.max(0, left - v.tick), now = Math.min(60, down + 5 * v.add);
    return { left: now, ring: +(left > 0 && now === 0) };
  });
});

test('blinky is dark for five clocks, then lit for five', async () => {
  await follow('blinky', 0, (n) => ({ led: Math.floor(n / 5) % 2 }), (n, v) => (v.rst ? 0 : n + 1));
});
