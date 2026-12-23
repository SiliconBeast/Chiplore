// The page around the scene: scroll is depth, the bar is time, and the words say what this moment is.
// Without 3D the same words run beside six pictures of 25 + 17 (public/electron/, `npm run electron:stills`).
import { clamp, formatSize, progressAt, zoomAt } from '../lib/dive/rig.js';
import { LAST, adderNets, moment, settledAt, windowOf } from '../lib/electron/path.js';
import { unpack } from '../lib/electron/pack.js';
import { TRAVEL } from '../lib/electron/time.js';
import { LIMIT, explainSwitch, narrate, stageAt, trace as runOn } from '../lib/electron/story.js';
import { passed } from './capstone-store.js';

const root = document.documentElement, band = document.querySelector('[data-electron]');
const $ = (s) => band.querySelector(s);
const panels = [...band.querySelectorAll('[data-level]')], stops = [...band.querySelectorAll('[data-stop]')];
const inA = $('[data-a]'), inB = $('[data-b]'), note = $('[data-note]'), time = $('[data-time]'), play = $('[data-play]'), bitIn = $('[data-bit]');
const MINE = 'riscv-pipeline/05-pipelined-cpu';
const say = (el, text) => { if (el.textContent !== text) el.textContent = text; };

let flat = root.classList.contains('el-flat');
const still = root.classList.contains('el-still');
let packed, gates, nets, story, scene = null, level = 0, bit = 0, a = 25, b = 17, whose = 'the course’s CPU';
let touring = false, held = still, flight = 0;

/* ---------- words ---------- */
const bin = (n) => (n >>> 0).toString(2).padStart(32, '0');
let lastCount = 0;
function words(t) {
  const { trace } = story, P = trace.period, clock = Math.floor(t / P), step = Math.floor(t - clock * P);
  if (level < 2) say($('[data-when]'), `CLOCK ${clock}`); else say($('[data-when]'), `CLOCK ${clock} STEP ${step}`);
  if (level === 1) {
    say($('[data-stage]'), narrate(stageAt(clock), a, b, clock > 4));
    if (performance.now() - lastCount > 80 || !scene?.playing) {
      lastCount = performance.now();
      let n = 0; for (let i = 0; i < gates.kind.length; i++) if (trace.last(gates.first + i, t) >= clock * P) n++;
      say($('[data-flips]'), n.toLocaleString('en'));
    }
  } else if (level === 2) {
    const x = trace.word(nets.a, t), y = trace.word(nets.b, t), s = trace.word(nets.sum, t), c = nets.carryIn.reduce((q, n, i) => q + trace.at(n, t) * 2 ** i, 0);
    const line = (n, name) => `${[...bin(n)].map((d, i) => `<span class="${31 - i === bit ? 'hot ' : ''}${d === '1' ? 'one' : ''}">${d}</span>`).join('')} ${name}`;
    const html = `${line(c, 'carry')}\n${line(x, 'a')}\n${line(y, 'b')}\n<span class="ans">${line(s, 'sum')}</span>`;
    if (words.html !== html) { words.html = html; $('[data-sum]').innerHTML = html; }
  } else if (level === 3) {
    const [x, y, c, s, o] = [nets.a, nets.b, nets.carryIn, nets.sum, nets.carry].map((l) => trace.at(l[bit], t));
    say($('[data-column]'), `${x} + ${y} + ${c} = ${s} CARRY ${o}`);
    const right = x + y + c === s + 2 * o;
    say($('[data-column-words]'), right ? `Bit ${bit} has worked it out: ${x} and ${y}, plus a carry of ${c}, is ${['none', 'one', 'two', 'three'][x + y + c]}. That’s a ${s} here${o ? ', and a carry for the column on the left' : ' and nothing to carry'}.` : `Bit ${bit} isn’t done. The new values are still on their way through the gates, so its answer is wrong for now. Nobody looks at it until the next clock edge.`);
  } else if (level > 3) {
    const [p, q, y] = pins().map((n, i) => trace.at(n, i < 2 ? t - TRAVEL : t));
    band.querySelectorAll('[data-row]').forEach((r) => r.classList.toggle('on', r.dataset.row === `${p}${q}`));
    const quiet = moment(trace, nets, bit) === null, moving = t - trace.last(pins()[2], t) < 0.95;
    say($('[data-switch]'), `${quiet ? `Bit ${bit} gives the same answer as before, so this gate has nothing to do. ` : ''}${explainSwitch(p, q, y, moving)}`);
  }
}
const pins = () => { const i = nets.cell(bit, 8); return [gates.in[3 * i], gates.in[3 * i + 1], gates.first + i]; };

function showLevel(n) {
  if (n === level && panels[n].hidden === false) return false;
  level = n;
  panels.forEach((p, i) => { p.hidden = i !== n; });
  stops.forEach((s, i) => s.setAttribute('aria-pressed', String(i === n)));
  measure();
  return true;
}

/* ---------- framing ---------- */
const narrow = matchMedia('(max-width: 960px)');
function measure() {
  const wordsEl = $('[data-words]'), view = $('[data-view]');
  band.style.setProperty('--words', `${wordsEl.offsetHeight}px`);
  if (!scene) return;
  if (!narrow.matches) { const w = view.clientWidth, left = Math.max(0, (w - 1240) / 2) + 430, right = 150; scene.setAim({ x: (left - right) / 2 / w, y: -0.05, span: (w - left - right) / w, rise: 0.8 }); return; }
  const h = view.clientHeight, free = clamp((h - wordsEl.offsetHeight) / h, 0.25, 1);
  scene.setAim({ x: -0.02, y: free / 2 - 0.5 + 0.01, span: 0.94, rise: free * 0.92 });
}

/* ---------- run ---------- */
function compute() {
  story = runOn(gates, a, b); bit = story.bit;
  bitIn.value = String(bit); say($('[data-bit-out]'), String(bit));
  $('[data-count]').textContent = gates.kind.length.toLocaleString('en');
  scene?.load(story.prog, story.trace, bit);
}
function describe() {
  note.classList.remove('bad');
  const n = settledAt(story.trace, nets), P = story.trace.period;
  say(note, `On ${whose}, the sum settles ${n} steps into a clock of ${P}. The framed row is the add.`);
}
function read() {
  if (!inA.checkValidity() || !inB.checkValidity() || inA.value === '' || inB.value === '') {
    note.classList.add('bad'); say(note, `Whole numbers from ${LIMIT[0]} to ${LIMIT[1]}. That’s all that fits inside one instruction.`); return false;
  }
  const x = Number(inA.value), y = Number(inB.value);
  if (x !== a || y !== b) { a = x; b = y; compute(); scene.seek(0); }
  describe(); return true;
}

async function open() {
  const { createElectron } = await import('../lib/electron/scene.js');
  const old = $('[data-canvas]'), canvas = old.cloneNode(); old.replaceWith(canvas);
  scene = await createElectron({
    canvas, labels: $('[data-tags]'), gates, plan: packed.plan, still, onLost: flatten,
    onTime(t) { if (story) { words(t); bar(t); } },
    onView({ zoom, mm }) {
      say($('[data-size]'), zoom < 0.5 ? '' : formatSize(mm).replace('µm', 'um').toUpperCase());
      const near = Math.round(zoom);
      if (near !== level && showLevel(near)) arrive();
    },
    onEnd() {
      if (touring && level < LAST) { go(level + 1, 2400); return; }
      touring = false; setPlaying(!held); scene.glideTo(scene.span().from);
    },
  });
  scene.load(story.prog, story.trace, bit);
  measure();
  await scene.start();
  window.chiploreElectron = scene;                         // for the console and the tests
  $('[data-view]').classList.add('ready');
}
/** Crossed into another level: show its stretch of time. Stay at this moment if it's in there. */
function arrive() {
  const w = scene.span(), t = scene.time;
  if (t < w.from - 0.01 || t >= w.to - 0.01) scene.glideTo(w.from);
  if (level && !held) setPlaying(true);
  bar(scene.time); words(scene.time);
}
function bar(t) {
  const w = windowOf(level, story.trace, nets, bit), f = clamp((t - w.from) / (w.to - w.from)), unit = level < 2 ? story.trace.period : 1, len = w.to - w.from;
  if (document.activeElement !== time || !bar.dragging) time.value = String(Math.round(f * 1000));
  time.style.setProperty('--at', `${f * 100}%`); time.style.setProperty('--tick', `${(unit / len) * 100}%`);
  time.style.setProperty('--shift', '0');
  time.setAttribute('aria-valuetext', $('[data-when]').textContent.toLowerCase());
}
function setPlaying(on) {
  scene.play(on, { asTour: touring });
  play.setAttribute('aria-pressed', String(on)); play.setAttribute('aria-label', on ? 'Pause' : 'Play');
}

/* ---------- depth: scroll position and zoom are the same thing ---------- */
const top = () => band.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle($('.el-stage')).top);
const length = () => band.offsetHeight - $('.el-stage').offsetHeight;
const put = (p) => scrollTo({ top: top() + clamp(p) * length(), behavior: 'instant' });
const land = () => { cancelAnimationFrame(flight); flight = 0; };
function go(to, ms) {
  const n = clamp(to, 0, LAST);
  if (flat) { showLevel(n); picture(); return; }
  if (still) { scene.setZoom(n, true); return; }
  land();
  const from = clamp((scrollY - top()) / length()), end = progressAt(n, LAST), hops = Math.abs(end - from) * LAST, span = ms ?? 1500 * Math.sqrt(Math.max(0.3, hops));
  let t0 = 0;
  const step = (t) => {
    t0 ||= t;
    const k = Math.min(1, (t - t0) / span), e = k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k);
    put(from + (end - from) * e);
    flight = k < 1 ? requestAnimationFrame(step) : 0;
  };
  flight = requestAnimationFrame(step);
}
/** Someone took the wheel. */
const takeOver = () => { land(); if (touring) { touring = false; setPlaying(scene.playing); } };

/* ---------- without 3D ---------- */
function picture() {
  $('[data-picture]').src = `${band.dataset.pictures}${level}.webp`;
  const w = windowOf(level, story.trace, nets, bit), m = moment(story.trace, nets, bit);
  words(level < 2 ? 4 * story.trace.period + (level ? 14 : 0) : level === 2 ? w.from + 14 : m + 0.45);
}
function flatten() {
  root.classList.add('el-flat'); root.classList.remove('el-still'); flat = true; land();
  scene = null; inA.value = a = 25; inB.value = b = 17; inA.disabled = inB.disabled = bitIn.disabled = true;
  if (!packed) return;
  compute(); picture(); note.classList.remove('bad');
  say(note, 'This browser can’t draw the 3D version, so here are six pictures of 25 + 17. Step through them on the right.');
}

/* ---------- the CPU someone built here ---------- */
async function useMine(button) {
  button.disabled = true;
  try {
    const mine = passed(), files = Object.fromEntries(packed.files.map((f) => [`${f.top}.v`, mine[f.id]?.code ?? f.code]));
    button.textContent = 'Turning your Verilog into gates. The first time, this downloads Yosys (85 MB)…';
    const [{ toGates }, { place }] = await Promise.all([import('../lib/electron/synth.js'), import('../lib/electron/place.js')]);
    const g = await toGates(files), plan = place(g);
    runOn(g, a, b);
    gates = g; packed = { ...packed, plan }; nets = adderNets(gates); whose = 'your CPU';
    compute(); scene.dispose(); scene = null;
    await open(); describe();
    button.textContent = 'This is your CPU, gate by gate';
  } catch (e) {
    console.warn(e);
    button.disabled = false; button.textContent = 'Run it on the CPU I built';
    note.classList.add('bad'); say(note, 'I couldn’t take your CPU apart. This page needs a plain a + b on its own line in your ALU. You’re still looking at the course’s CPU.');
  }
}

async function start() {
  const json = await (await fetch(band.dataset.gates)).json();
  const u = unpack(json); packed = { plan: u.plan, files: json.files }; gates = u.gates; nets = adderNets(gates);
  if (flat) { flatten(); stops.forEach((s, i) => s.addEventListener('click', () => go(i))); return; }
  compute(); describe();
  await open();

  let typing = 0;
  for (const el of [inA, inB]) el.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(read, 200); });
  const begin = () => { clearTimeout(typing); if (!read()) return; takeOver(); scene.seek(0); held = false; touring = true; setPlaying(true); };
  $('[data-run]').addEventListener('click', begin);
  for (const el of [inA, inB]) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') begin(); });
  $('[data-try]').addEventListener('click', (e) => { [inA.value, inB.value] = e.currentTarget.dataset.try.split(','); begin(); });
  if (passed()[MINE]) { const m = $('[data-mine]'); m.hidden = false; m.addEventListener('click', () => useMine(m)); }

  play.addEventListener('click', () => {
    const on = !scene.playing; held = !on;
    if (on && scene.time >= scene.span().to - 0.01) scene.seek(scene.span().from);
    setPlaying(on);
  });
  time.addEventListener('input', () => { bar.dragging = true; touring = false; held = true; setPlaying(false); const w = scene.span(); scene.seek(w.from + (Number(time.value) / 1000) * (w.to - w.from)); });
  time.addEventListener('change', () => { bar.dragging = false; });
  bitIn.addEventListener('input', () => { bit = Number(bitIn.value); say($('[data-bit-out]'), String(bit)); scene.setBit(bit); words(scene.time); });
  stops.forEach((s, i) => s.addEventListener('click', () => { takeOver(); go(i); }));

  const scrolled = () => { if (!still && scene) scene.setZoom(zoomAt((scrollY - top()) / length(), LAST)); };
  addEventListener('scroll', scrolled, { passive: true });
  for (const e of ['wheel', 'touchmove']) addEventListener(e, takeOver, { passive: true });
  addEventListener('keydown', (e) => { if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key) && !e.target.closest?.('input, button')) takeOver(); });
  if (matchMedia('(hover: hover)').matches) $('.el-stage').addEventListener('pointermove', (e) => scene?.lean((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1));
  const header = document.querySelector('.site-header');
  new ResizeObserver(() => { root.style.setProperty('--head', `${header.offsetHeight}px`); measure(); }).observe(header);
  new ResizeObserver(measure).observe($('[data-words]'));
  addEventListener('resize', measure);
  scrolled(); scene.setZoom(zoomAt((scrollY - top()) / length(), LAST), true);
}

// Anything going wrong with the 3D puts the pictures there.
start().catch((e) => { console.warn('The 3D version is unavailable, showing pictures instead.', e); flatten(); });
