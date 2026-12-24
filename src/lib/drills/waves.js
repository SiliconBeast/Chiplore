// Read the waves: a latency, a handshake, and a counter that slips.
//
// Every signal is a list v. v[0] is its value before edge 1, and v[k] is what it holds after edge k.
// So a flip-flop at edge k sees v[k - 1]. Signals are drawn changing just after the edge, the way a simulator shows them.
import { int, pick } from './random.js';

const flat = (n, v) => Array(n + 1).fill(v);
const hex = (n) => n.toString(16).toUpperCase().padStart(2, '0');

function latency(r) {
  const n = 11, s = int(r, 2, 4), wait = int(r, 3, n - 1 - s);
  const start = flat(n, 0), busy = flat(n, 0), done = flat(n, 0);
  start[s] = 1;
  for (let i = s + 1; i <= s + wait; i++) busy[i] = 1;
  done[s + wait] = 1;
  done[0] = 1; // the job before this one
  return { kind: 'latency', n, signals: [{ name: 'start', v: start }, { name: 'busy', v: busy }, { name: 'done', v: done }], from: s + 1, to: s + wait + 1, want: wait,
    ask: 'A job begins when an edge sees <b>start</b> high, and it\'s over when an edge sees <b>done</b> high. How many clocks is that?',
    hint: 'Find the first edge where start is already 1 as it arrives. Then find the edge where done is already 1. Subtract the two numbers.' };
}

function handshake(r) {
  const n = 10;
  for (;;) {
    const valid = flat(n, 0), ready = flat(n, 0), data = flat(n, null);
    let have = null;
    for (let i = 0; i <= n; i++) {
      if (i && valid[i - 1] && ready[i - 1]) have = null;
      if (have == null && r() < 0.6) have = hex(int(r, 16, 255));
      valid[i] = have == null ? 0 : 1; data[i] = have;
      ready[i] = +(r() < 0.55);
    }
    const seen = valid.map((v, i) => v + 2 * ready[i]).slice(0, n), want = seen.flatMap((s, i) => (s === 3 ? [i + 1] : []));
    if (want.length < 3 || want.length > 5 || !seen.includes(1) || !seen.includes(2) || ready[n - 1] + valid[n - 1] === 2 || ready[0] + valid[0] === 2) continue;
    return { kind: 'handshake', n, signals: [{ name: 'valid', v: valid }, { name: 'ready', v: ready }, { name: 'data', v: data, bus: true }], want, words: want.map((k) => data[k - 1]),
      ask: 'A word moves on every edge that sees <b>valid</b> and <b>ready</b> both high. Click all of those edges.',
      hint: 'Go edge by edge and look just to the <b>left</b> of the line. That is what the flip-flops see. If either signal is low there, nothing moves.' };
  }
}

function counter(r) {
  const n = 11, kind = pick(r, ['runs', 'sticks', 'reset']);
  for (;;) {
    const rst = flat(n, 0), en = rst.map(() => +(r() < 0.6)), count = flat(n, 0);
    rst[0] = 1;
    if (kind === 'reset' || r() < 0.4) rst[int(r, 5, 8)] = 1;
    // Any edge that could show this kind of slip, not too near the start.
    const can = [...Array(n).keys()].map((i) => i + 1).filter((k) => k >= 4 && k <= n - 1 && (kind === 'reset' ? rst[k - 1] : !rst[k - 1] && en[k - 1] === (kind === 'runs' ? 0 : 1)));
    if (!can.length) continue;
    const slip = pick(r, can);
    count[0] = int(r, 3, 9);
    for (let k = 1; k <= n; k++) {
      const next = rst[k - 1] ? 0 : (count[k - 1] + en[k - 1]) % 16;
      count[k] = k !== slip ? next : kind === 'runs' ? next + 1 : kind === 'sticks' ? count[k - 1] : (count[k - 1] + en[k - 1]) % 16;
    }
    if (count[slip] === (rst[slip - 1] ? 0 : (count[slip - 1] + en[slip - 1]) % 16)) continue;
    // It has to have held and counted properly first, or there's nothing to compare it with.
    if (!en.slice(1, slip - 1).includes(0) || !en.slice(1, slip - 1).includes(1)) continue;
    return { kind: 'counter', n, signals: [{ name: 'rst', v: rst }, { name: 'en', v: en }, { name: 'count', v: count, bus: true }], slip: kind, want: slip,
      ask: 'This counter should go to 0 on <b>rst</b>, add 1 on <b>en</b>, and hold otherwise. It slips once. Click that edge.',
      hint: 'Take one edge at a time. Look left of it: what were rst, en and count? Work out what count should be next, then look right of it.' };
  }
}

export const makers = () => [latency, handshake, counter];

export function check(q, got) {
  return { latency: checkLatency, handshake: checkHandshake, counter: checkCounter }[q.kind](q, got);
}

function checkLatency(q, got) {
  if (!Number.isInteger(got)) return { ok: false, blank: true, say: 'Type a whole number of clocks.' };
  if (got === q.want) return { ok: true, say: `Edge ${q.from} sees start and edge ${q.to} sees done. ${q.to} − ${q.from} = <b>${q.want} clocks</b>.` };
  if (got === q.want + 1) return { ok: false, say: 'One too many. You counted both ends. The clocks are the gaps between the edges.' };
  if (got === q.want - 1) return { ok: false, say: 'One too few. Did you count how long busy was high to the last edge, or only the edges in between?' };
  if (got === q.from || got === q.to) return { ok: false, say: `Edge ${got} is the right place to look, but it's an edge number. How many clocks from one to the other?` };
  return { ok: false, say: 'Not that many. Put a finger on the edge that sees start, and count along until one sees done. The done on the far left is from the job before.' };
}

const at = (q, name, k) => q.signals.find((s) => s.name === name).v[k];

/** @param {number[]} got  the edges clicked */
function checkHandshake(q, got) {
  if (!got.length) return { ok: false, blank: true, say: 'Click on the edges in the picture first.' };
  const extra = got.filter((k) => !q.want.includes(k)), missed = q.want.filter((k) => !got.includes(k));
  if (!extra.length && !missed.length) return { ok: true, say: `${q.want.length} words moved: <b>${q.words.join(', ')}</b>. Each one went on an edge where both sides said yes.` };
  if (got.length === q.want.length && got.every((k) => q.want.includes(k + 1))) return { ok: false, extra, say: 'You\'re one edge early every time. That\'s where the signals go up. The flip-flops only see it when the next edge comes.' };
  if (extra.length) {
    const k = extra[0], v = at(q, 'valid', k - 1), y = at(q, 'ready', k - 1);
    const late = at(q, 'valid', k) && at(q, 'ready', k) ? ' They do go high right after it, but by then it\'s gone.' : '';
    return { ok: false, extra, say: `Look left of edge ${k}: ${!v && !y ? 'both are low' : v ? 'valid is high but ready is low' : 'ready is high but valid is low'}. Nothing moves there.${late}` };
  }
  return { ok: false, extra, say: `Everything you marked is right. There ${missed.length === 1 ? 'is one more edge' : `are ${missed.length} more edges`} where a word moves.` };
}

function checkCounter(q, got) {
  if (!got) return { ok: false, blank: true, say: 'Click on an edge in the picture first.' };
  const rst = at(q, 'rst', got - 1), en = at(q, 'en', got - 1), was = at(q, 'count', got - 1), now = at(q, 'count', got);
  const went = was === now ? `count stays at ${was}` : `count goes from ${was} to ${now}`;
  if (got === q.want) {
    const should = rst ? 0 : (was + en) % 16;
    return { ok: true, say: `At edge ${got}, ${rst ? 'rst is 1' : `en is ${en}`} and ${went}. It should ${should === was ? 'have stayed put' : `be ${should}`}. ${{ runs: 'It counted without being asked.', sticks: 'It missed one.', reset: 'It ignored the reset.' }[q.slip]}` };
  }
  return { ok: false, extra: [got], say: `Edge ${got} is fine: ${rst ? 'rst is 1' : `en is ${en}`} and ${went}, as it should.${got === q.want + 1 ? ' You\'re very close.' : ''}` };
}
