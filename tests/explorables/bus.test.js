// The models behind the bus figures of unit 4, and the numbers its lessons quote.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, apb, axiRead, axiWrite, handshake } from '../../src/lib/explorables/bus.js';

const SENDERS = ['offers', 'waits', 'quits'], RECEIVERS = ['open', 'asks'], RESTS = [0, 1, 3];

test('valid and ready: a sender that keeps offering loses nothing', () => {
  for (const receiver of RECEIVERS) for (const rest of RESTS) {
    const r = handshake({ sender: 'offers', receiver, rest });
    assert.deepEqual([r.got, r.lost, r.stuck], [ITEMS, '', false]);
    r.log.forEach((l, c) => { if (c && r.log[c - 1].valid && !r.log[c - 1].moves) assert.deepEqual([l.valid, l.data], [1, r.log[c - 1].data]); });
  }
});

test('each waiting for the other is a deadlock, and only that', () => {
  for (const sender of SENDERS) for (const receiver of RECEIVERS) {
    const r = handshake({ sender, receiver });
    assert.equal(r.stuck, sender === 'waits' && receiver === 'asks');
    if (r.stuck) assert.equal(r.got, '');
  }
});

test('offering once loses B and E, as the lesson says', () => {
  assert.deepEqual([handshake({ sender: 'quits' }).got, handshake({ sender: 'quits' }).lost], ['ACDF', 'BE']);
});

test('APB: setup, access, and nothing changes while it waits', () => {
  for (const waits of [0, 2, 5]) {
    const log = apb([{ write: true, addr: 'a', data: 1, waits, name: 'x' }]);
    assert.equal(log.length, 2 + waits);
    assert.equal(log.filter((l) => l.stall).length, 1 + waits);      // the quiz: 3 extra, 4 clocks still
    assert.deepEqual(log.map((l) => l.penable), [0, ...Array(1 + waits).fill(1)]);
    assert.ok(log.every((l) => l.paddr === 'a' && l.pwdata === 1 && l.psel));
    assert.deepEqual(log.map((l) => l.moves), log.map((_, i) => i === log.length - 1));
  }
});

test('AXI: 24 clocks one at a time, 9 in a burst or in flight, 18 in the quiz', () => {
  assert.deepEqual(['single', 'burst', 'flight'].map((h) => axiRead(h).length), [24, 9, 9]);
  assert.equal(axiRead('burst', { words: 8, latency: 10 }).length, 18);
  assert.equal(axiRead('single', { words: 8, latency: 10 }).length, 88);
  for (const h of ['single', 'burst', 'flight']) {
    const log = axiRead(h);
    assert.deepEqual(log.filter((l) => l.rvalid).map((l) => l.rdata), ['w0', 'w1', 'w2', 'w3']);
    assert.equal(log.filter((l) => l.arvalid).length, h === 'burst' ? 1 : 4);
  }
});

test('an AXI store: each channel moves once, the answer last', () => {
  const log = axiWrite(), at = (ch) => log.flatMap((l, c) => (l[`${ch}valid`] && l[`${ch}ready`] ? [c] : []));
  assert.deepEqual([at('aw'), at('w'), at('b')], [[0], [2], [5]]);
});
