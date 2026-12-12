// The scope and speaker for the audio capstone: SVG traces of sample streams,
// and WebAudio playback of samples rendered in the browser. Nothing is fetched.

export const int8 = (bits) => {
  if (bits == null || /x/i.test(bits)) return null;
  const n = parseInt(bits, 2);
  const w = bits.length;
  return n >= 2 ** (w - 1) ? n - 2 ** w : n;
};

/**
 * One trace as an SVG path. `values` are numbers (null breaks the line).
 * The y range is fixed to [lo, hi] so traces on the same scope line up.
 */
export function tracePath(values, { width, height, lo = -128, hi = 127, step = false }) {
  const n = values.length;
  if (!n) return '';
  const dx = width / Math.max(1, n - 1);
  const Y = (v) => height - ((v - lo) / (hi - lo)) * height;
  let d = '', pen = false;
  values.forEach((v, i) => {
    if (v == null) { pen = false; return; }
    const x = (i * dx).toFixed(1), y = Y(v).toFixed(1);
    if (!pen) { d += `M${x} ${y}`; pen = true; }
    else if (step) d += `H${x}V${y}`;
    else d += `L${x} ${y}`;
  });
  return d;
}

/** Grid lines at 0 and the rails, as SVG. */
export function scopeGrid({ width, height, lo = -128, hi = 127, labels = true }) {
  const Y = (v) => height - ((v - lo) / (hi - lo)) * height;
  let s = '';
  for (const v of [hi, 0, lo]) {
    s += `<line x1="0" x2="${width}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="${v === 0 ? '#273242' : '#1F2937'}" stroke-width="1"/>`;
    if (labels) s += `<text x="${width - 4}" y="${(Y(v) + (v === lo ? -4 : 12)).toFixed(1)}" text-anchor="end" fill="#8A94A6">${v}</text>`;
  }
  return s;
}

/** Rough loudness of the part of a signal that changes fast: mean |x[n] - x[n-1]|. */
export function roughness(values) {
  let s = 0, n = 0;
  for (let i = 1; i < values.length; i++) if (values[i] != null && values[i - 1] != null) { s += Math.abs(values[i] - values[i - 1]); n++; }
  return n ? s / n : 0;
}

let ctx = null;
let playing = null;

/** Play signed 8-bit samples at `rate` Hz. Returns a promise that resolves when done. */
export function play(samples, rate = 8000) {
  stop();
  const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!AC) return Promise.reject(new Error('This browser has no Web Audio.'));
  ctx ??= new AC();
  const buf = ctx.createBuffer(1, samples.length, rate);
  const ch = buf.getChannelData(0);
  // Short fades at both ends so starting and stopping don't click.
  const fade = Math.min(200, samples.length / 4);
  for (let i = 0; i < samples.length; i++) {
    const g = Math.min(1, i / fade, (samples.length - 1 - i) / fade);
    ch[i] = ((samples[i] ?? 0) / 128) * 0.6 * g;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  playing = src;
  return new Promise((resolve) => { src.onended = () => { if (playing === src) playing = null; resolve(); }; src.start(); });
}

export function stop() {
  try { playing?.stop(); } catch { /* already stopped */ }
  playing = null;
}

/** The test signal from the stage's statement: a tone, a whine at a quarter of the sample rate, and hiss. */
export function noisyTone(n, { seed = 7 } = {}) {
  let a = seed >>> 0;
  const rand = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return Array.from({ length: n }, (_, i) => Math.max(-128, Math.min(127, Math.round(70 * Math.sin((2 * Math.PI * i) / 48) + 30 * Math.sin((2 * Math.PI * i) / 4) + (rand() * 2 - 1) * 12))));
}
