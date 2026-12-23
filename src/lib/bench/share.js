// A board as a link: everything on it, squeezed into the part of the address after the #. Browsers never send that
// part to a server. A link can come from anybody, so unpack() trusts nothing: it rebuilds the board field by field.
import { PARTS, HUE, HZ, BITS_MAX, PIN_MAX } from './parts.js';
import { W, H } from './circuit.js';

const LIMIT = 200_000; // characters of JSON once unpacked; a full board of long chips is well under half of this
const text = (x, max) => (typeof x === 'string' ? x.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, max) : '');
const whole = (x, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(x) ? Math.round(x) : lo));
const NAME = /^[A-Za-z_][\w$]{0,40}$/;

/** A board made only of things we know, or null if this isn't one. Used on links and on what's saved in the browser. */
export function clean(d) {
  if (!d || !Array.isArray(d.p) || !Array.isArray(d.w)) return null;
  const seen = new Set();
  const p = d.p.slice(0, 60).filter((q) => q && Object.hasOwn(PARTS, q.t) && /^\w{1,12}$/.test(q.id) && !seen.has(q.id) && seen.add(q.id)).map((q) => {
    const o = { id: q.id, t: q.t, x: whole(q.x, 2, W - 5), y: whole(q.y, 1, H - 4) };
    if (q.v !== undefined) o.v = whole(q.v, 0, 15);
    if (q.t === 'clock') o.hz = HZ.includes(q.hz) ? q.hz : 2;
    if (q.t === 'led' && Object.hasOwn(HUE, q.hue)) o.hue = q.hue;
    if (text(q.name, 14)) o.name = text(q.name, 14);
    if (q.t === 'verilog') {
      o.code = typeof q.code === 'string' ? q.code.slice(0, 40_000) : '';
      o.top = NAME.test(q.top) ? q.top : '';
      const ports = (Array.isArray(q.ports) ? q.ports : []).filter((k) => k && NAME.test(k.name) && ['input', 'output'].includes(k.direction)).map((k) => ({ name: k.name, direction: k.direction, width: whole(k.width, 1, BITS_MAX) }));
      o.ports = ['input', 'output'].flatMap((dir) => ports.filter((k) => k.direction === dir).slice(0, PIN_MAX));
    }
    return o;
  });
  const fed = new Set();
  const w = d.w.slice(0, 400).filter((s) => { const m = /^\w+\.[\w$]+>(\w+\.[\w$]+)$/.exec(s); return m && !fed.has(m[1]) && fed.add(m[1]); });
  return { title: text(d.title, 30), ex: '', p, w };
}

const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export async function pack({ title, p, w }) {
  const raw = new TextEncoder().encode(JSON.stringify({ title, p, w }));
  const squeezed = new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw')));
  return `#board=${b64(new Uint8Array(await squeezed.arrayBuffer()))}`;
}

/** The board in an address, or null if there isn't one or it's damaged. */
export async function unpack(hash) {
  const m = /^#board=([\w-]+)$/.exec(hash);
  if (!m) return null;
  try {
    const read = new Blob([unb64(m[1])]).stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(new TextDecoderStream()).getReader();
    let s = '';
    for (;;) {
      const { done, value } = await read.read();
      if (done) break;
      s += value;
      if (s.length > LIMIT) { read.cancel(); return null; } // a tiny link can unpack to gigabytes
    }
    return clean(JSON.parse(s));
  } catch { return null; }
}
