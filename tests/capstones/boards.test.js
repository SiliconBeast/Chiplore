// Every capstone's board version, built from the reference parts and run in the simulator:
// what comes out of the serial pin and the LEDs has to be what the page promises.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { elaborate, Simulator } from '../../src/sim/index.js';
import { capstones } from '../../src/data/capstones.js';
import { joinParts } from '../../src/lib/capstone/board-files.js';
import { autoMap } from '../../src/fpga/wrap.js';
import { BOARD_LIST } from '../../src/fpga/boards.js';
import { boardFiles } from './load.js';

/** A board with the power-on reset the wrapper gives it, and a terminal on its tx pin. */
async function boot(slug, inputs = {}) {
  const { files, top } = boardFiles(slug);
  const design = await elaborate({ files, top });
  assert.ok(design.ok, JSON.stringify(design.diagnostics));
  const sim = new Simulator(design.netlist, { top });
  const b = { sim, text: '', design, get: (n) => parseInt(sim.get(n), 2) };
  let wait = -1, bits = [];
  b.set = (o) => { for (const [k, v] of Object.entries(o)) sim.set(k, v); sim.settle(); };
  b.run = (n, each) => {
    for (let i = 0; i < n; i++) {
      sim.set('clk', 1); sim.settle();
      sim.set('clk', 0); sim.settle();
      each?.();
      if (!hasTx) continue;
      const tx = sim.get('tx');
      if (wait < 0) { if (tx === '0') { wait = 11; bits = []; } }     // middle of the first data bit
      else if (--wait === 0) {
        bits.push(tx);
        if (bits.length === 9) {
          assert.equal(tx, '1', 'stop bit');
          b.text += String.fromCharCode(parseInt(bits.slice(0, 8).reverse().join(''), 2));
          wait = -1;
        } else wait = 8;
      }
    }
  };
  const hasTx = design.ports.some((p) => p.name === 'tx');
  b.set({ clk: 0, rst: 1, ...inputs });
  b.run(8);
  b.set({ rst: 0 });
  return b;
}

test('every capstone says how it runs on a board, and its ports land on real pins', async () => {
  for (const c of capstones) {
    assert.ok(c.board?.top && c.board.see && c.board.about, c.slug);
    const { files, top } = boardFiles(c.slug);
    const { ports, ok } = await elaborate({ files, top });
    assert.ok(ok, c.slug);
    for (const board of BOARD_LIST) {
      const map = autoMap(ports, board, 'serial');
      for (const p of ports.filter((q) => q.direction === 'output' && q.name !== 'leds')) {
        assert.ok(map[p.name].every((x) => x.src), `${c.slug}: ${p.name} has a pin on the ${board.name}`);
      }
      const buttons = ports.filter((p) => map[p.name]?.[0].src === 'zero').map((p) => p.name);
      assert.ok(buttons.every((n) => n === 'slow'), `${c.slug}: ${buttons} has no button on the ${board.name}`);
    }
  }
});

test('joinParts: a module written twice comes from the later stage', () => {
  const out = joinParts({ 'a.v': 'module a; endmodule', 'b.v': 'module b; endmodule', 'c.v': 'module c; endmodule\nmodule a; endmodule' });
  assert.deepEqual(Object.keys(out), ['b.v', 'c.v']);
});

for (const [slug, letters] of [['video', /[ybrcm]/], ['life', /O|#|\./]]) {
  test(`${slug}: the terminal shows a 32 x 24 picture`, { timeout: 120_000 }, async () => {
    const b = await boot(slug);
    b.run(96 * 1400 * 2.2);
    const frames = b.text.split('\x1b[H');
    assert.ok(frames.length >= 2, 'the cursor goes home at least once');
    const lines = frames[1].split('\r\n').slice(0, 24);
    if (process.env.SHOW) console.log(frames.length, frames[1]);
    assert.equal(lines.length, 24);
    for (const l of lines) assert.equal(l.length, 32);
    assert.match(frames[1], letters);
  });
}

test('serial-console: answers a read command', async () => {
  const b = await boot('serial-console', { rx: 1 });
  const send = (s) => { for (const ch of s) for (const bit of [0, ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (ch.charCodeAt(0) >> i) & 1), 1, 1]) { b.set({ rx: bit }); b.run(8); } };
  send('W0A5\n'); b.run(800); send('R0\n'); b.run(1200);
  assert.match(b.text, /A5/);
});

test('audio-filter: the # is smoother than the dot', { timeout: 120_000 }, async () => {
  const b = await boot('audio-filter');
  b.run(28_800 * 40);
  if (process.env.SHOW) console.log(b.text);
  const lines = b.text.split('\r\n').slice(10, -1);
  assert.ok(lines.length > 20);
  const travel = (ch) => { const at = lines.map((l) => l.indexOf(ch)).filter((x) => x >= 0); return at.slice(1).reduce((n, x, i) => n + Math.abs(x - at[i]), 0) / at.length; };
  assert.ok(lines.every((l) => l.includes('#') && l.length === 32));
  assert.ok(travel('#') * 1.8 < travel('.'), `${travel('#')} against ${travel('.')}`);
});

test('logic-analyzer: a bouncing button is caught, bounces and all', async () => {
  const b = await boot('logic-analyzer', { a: 0, b: 0 });
  b.run(256 * 30);
  assert.equal(b.get('led') >> 2, 1, 'waiting');
  for (const v of [1, 0, 1, 1, 0, 1]) { b.set({ a: v }); b.run(256); }
  b.run(256 * 40);
  if (process.env.SHOW) console.log(b.text);
  const [a, bb, both, ruler] = b.text.split('\r\n');
  assert.match(a, /^a _+#_##_#+$/);
  assert.equal(a.length, 18);
  assert.equal(bb, `b ${'_'.repeat(16)}`);
  assert.equal(both, `& ${'_'.repeat(16)}`);
  assert.match(ruler, /^t [_#]{16}$/);
  // Rearmed: let go, press again, and there's a second capture.
  b.set({ a: 0 }); b.run(256 * 30); b.set({ a: 1, b: 1 }); b.run(256 * 60);
  assert.equal(b.text.split('\r\n').length, 9);
});

test('tiny-synth: the header pin is on as often as the sample is high, and the notes move on', { timeout: 120_000 }, async () => {
  const b = await boot('tiny-synth');
  const seen = new Set();
  let on = 0;
  b.run(58 * 2300, () => { on += b.sim.get('gpio') === '1'; seen.add(b.get('led') >> 1); });
  assert.ok(on > 58 * 100, 'it makes a sound');
  assert.deepEqual([...seen].slice(0, 2), [0, 1]);
});

test('async-fifo: every character arrives in order and the error light stays off', async () => {
  const b = await boot('async-fifo');
  let full = false;
  b.run(97 * 82 + 115_200 + 97 * 82, () => { full ||= (b.get('led') & 1) === 1; });
  const line = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
  assert.ok(b.text.startsWith(`${line}\r\n${line.slice(0, 80)}`), b.text);
  assert.ok(full, 'the writer had to wait');
  assert.equal(b.get('led') >> 2, 0);
});

test('stepper: holding a button walks the coils, the other button walks them back', { timeout: 120_000 }, async () => {
  for (const [btn, want] of [['fwd', 1], ['back', -1]]) {
    const b = await boot('stepper', { fwd: 0, back: 0, slow: 0, [btn]: 1 });
    const steps = [];
    b.run(256 * 600, () => {
      const i = ['0011', '0110', '1100', '1001'].indexOf(b.sim.get('gpio'));
      if (i >= 0 && i !== steps.at(-1)) steps.push(i);
    });
    if (process.env.SHOW) console.log(btn, steps.join(''));
    assert.ok(steps.length > 8, `${btn}: ${steps}`);
    assert.ok(steps.slice(1).every((s, i) => (s - steps[i] + 4) % 4 === (want + 4) % 4), `${btn}: ${steps}`);
  }
});

test('packet-sniffer: numbered frames read ok, and BAD with the button held', { timeout: 120_000 }, async () => {
  const b = await boot('packet-sniffer', { damage: 0 });
  b.run(16 * 100 + 800);
  assert.equal(b.text, '00 ok \r\n');
  assert.equal(b.get('led') & 3, 1);
  b.set({ damage: 1 });
  b.run(16 * 7200);
  assert.match(b.text, /\r\n.. BAD\r\n$/);
  assert.equal(b.get('led') & 3, 2);
});
