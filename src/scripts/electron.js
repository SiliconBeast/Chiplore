// The page around the scene: scroll is depth, the bar is time, and the words say what this moment is.
// Without 3D the same words run beside six pictures of 25 + 17 (public/electron/, `npm run electron:stills`).
import { clamp, formatSize } from '../lib/dive/rig.js';
import { CLOCK, DONE, LAST, SLOWEST, adderNets, moment, restAt, scrollAtZoom, settledAt, windowOf, zoomAtScroll } from '../lib/electron/path.js';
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
let touring = false, held = still, slowest = 0;
/** What the pictures show: the run, or the gates someone is driving. */
const live = () => scene?.trace() ?? story.trace;

/* ---------- words ---------- */
const bin = (n) => (n >>> 0).toString(2).padStart(32, '0');
let lastCount = 0, finale = false;
function words(t) {
  const trace = live(), driven = !!scene?.driven, P = trace.period, clock = Math.floor(t / P), step = Math.floor(t - clock * P);
  if (driven) say($('[data-when]'), 'YOUR INPUTS'); else if (level < 2) say($('[data-when]'), `CLOCK ${clock}`); else say($('[data-when]'), `CLOCK ${clock} STEP ${step}`);
  if (level === 0) { const done = clock >= 6; $('[data-c]').classList.toggle('on', done); say($('[data-c]'), done ? `// ${(a + b) | 0}` : '// ?'); }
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
    const right = a + b, n = settledAt(story.trace, nets);
    say($('[data-now]'), clock > CLOCK || step >= n ? `Settled. From step ${n} on, the answer is ${right}.` : (s | 0) === right ? `The answer already reads ${right}, but it isn’t safe yet: gates are still changing.` : `If the clock ticked now, c would be ${s | 0} instead of ${right}.`);
  } else if (level === 3) {
    const [x, y, c, s, o] = [nets.a, nets.b, nets.carryIn, nets.sum, nets.carry].map((l) => trace.at(l[bit], t));
    say($('[data-column]'), `${x} + ${y} + ${c} = ${s} CARRY ${o}`);
    // Halfway through, the outputs can look right by luck. It's done when nothing in the column has anything left to say.
    const done = driven ? t >= trace.quiet : [nets.sum[bit], nets.carry[bit]].every((n) => !trace.changes(n, t + 1e-6, (clock + 1) * P).length);
    band.querySelectorAll('[data-in]').forEach((e) => { const v = { a: x, b: y, c }[e.dataset.in]; if (v !== undefined && e.closest('[data-level="3"]')) press(e, v); });
    say($('[data-column-words]'), done ? `Bit ${bit} has worked it out: ${x} and ${y}, plus a carry of ${c}, is ${['none', 'one', 'two', 'three'][x + y + c]}. That’s a ${s} here${o ? ', and a carry for the column on the left' : ' and nothing to carry'}.` : `Bit ${bit} isn’t done. The new values are still on their way through the gates, so its answer is wrong for now. Nobody looks at it until the next clock edge.`);
  } else if (level > 3) {
    const [p, q, y] = pins().map((n, i) => trace.at(n, i < 2 ? t - TRAVEL : t));
    band.querySelectorAll('[data-row]').forEach((r) => { const on = r.dataset.row === `${p}${q}`; r.classList.toggle('on', on); r.querySelector('button').setAttribute('aria-pressed', String(on)); });
    const [pin0, pin1] = driven ? pins().map((n) => trace.at(n, t)) : [p, q]; // a switch you press answers at once, before the wire does
    for (const [k, v] of [['0', pin0], ['1', pin1]]) press($(`[data-level="5"] [data-in="${k}"]`), v);
    const quiet = !driven && moment(trace, nets, bit) === null, moving = t - trace.last(pins()[2], t) < 0.95;
    say($('[data-switch]'), `${quiet ? `Bit ${bit} gives the same answer as before, so this gate has nothing to do. ` : ''}${explainSwitch(p, q, y, moving)}`);
  }
}
const press = (e, v) => { const on = String(!!v); if (e.getAttribute('aria-pressed') !== on) { e.setAttribute('aria-pressed', on); e.querySelector('b').textContent = v ? '1' : '0'; } };
const pins = () => { const i = nets.cell(bit, 8); return [gates.in[3 * i], gates.in[3 * i + 1], gates.first + i]; };

function showLevel(n) {
  if (n === level && panels[n].hidden === false) return false;
  level = n;
  panels.forEach((p, i) => { p.hidden = i !== n; });
  stops.forEach((s, i) => s.setAttribute('aria-pressed', String(i === n)));
  band.style.setProperty('--words', `${heights[n] ?? 280}px`);
  return true;
}

/* ---------- framing ---------- */
const narrow = matchMedia('(max-width: 960px)');
let heights = [];
function measure() {
  // How tall each level's words are, shown or not, so the camera knows where it's going before it leaves.
  const was = panels.map((p) => p.hidden); panels.forEach((p) => { p.hidden = false; });
  heights = panels.map((p) => p.offsetHeight); panels.forEach((p, i) => { p.hidden = was[i]; });
  band.style.setProperty('--words', `${heights[level]}px`);
  if (!scene) return;
  const view = $('[data-view]'), w = view.clientWidth, h = view.clientHeight;
  if (!narrow.matches) { const left = Math.max(0, (w - 1240) / 2) + 430, right = 150; scene.setAim({ x: (left - right) / 2 / w, y: -0.05, span: (w - left - right) / w, rise: 0.8 }); return; }
  scene.setAim(heights.map((tall) => { const free = clamp((h - tall) / h, 0.25, 1); return { x: -0.02, y: free / 2 - 0.5 + 0.01, span: 0.94, rise: free * 0.92 }; }));
}

/* ---------- run ---------- */
function compute() {
  story = runOn(gates, a, b); bit = story.bit;
  bitIn.value = String(bit); say($('[data-bit-out]'), String(bit));
  $('[data-count]').textContent = gates.kind.length.toLocaleString('en');
  scene?.load(story.prog, story.trace, bit);
  const n = settledAt(story.trace, nets), full = n >= SLOWEST - 2; slowest = Math.max(slowest, n);
  say($('[data-slow]'), full ? `Step ${n}. That’s about as slow as this adder gets: the carry walks through all 32 columns, one at a time. The clock has to leave room for it on every tick, needed or not.` : `This one settles at step ${n}. ${slowest > n ? `Your slowest so far is ${slowest}. ` : ''}Can you find an add that takes ${n < 40 ? 'over 70' : 'even longer'}?`);
}
function describe() {
  note.classList.remove('bad');
  const n = settledAt(story.trace, nets), P = story.trace.period;
  say(note, `On ${whose}, the sum settles ${n} steps into a clock of ${P}. The framed row is the add.`);
}
const fields = [...band.querySelectorAll('[data-a], [data-b]')];
/** Take a and b from the fields of one panel, and copy them to the other. */
function read(panel = $('[data-level="0"]')) {
  const [ia, ib] = [panel.querySelector('[data-a]'), panel.querySelector('[data-b]')], warn = panel.querySelector('[data-warn]') ?? note;
  if (!ia.checkValidity() || !ib.checkValidity() || ia.value === '' || ib.value === '') {
    warn.classList.add('bad'); say(warn, `Whole numbers from ${LIMIT[0]} to ${LIMIT[1]}. That’s all that fits inside one instruction.`); return false;
  }
  warn.classList.remove('bad');
  const x = Number(ia.value), y = Number(ib.value);
  for (const f of fields) if (!panel.contains(f)) f.value = 'a' in f.dataset ? ia.value : ib.value;
  if (x !== a || y !== b) { a = x; b = y; compute(); scene.seek(level === 2 ? scene.span().from : 0); if (level === 2 && !still) { held = false; setPlaying(true); } } else if (warn !== note) compute();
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
      if (scene?.flying && Math.abs(scene.want - zoom) < 0.05) band.classList.remove('el-flying');
      if (near === level) return;
      if (scene?.driven) endDriving();
      if (showLevel(near) && !scene?.flying) arrive();
      else if (scene?.flying && near === scene.want && !touring) { const w = scene.span(); if (Math.min(Math.abs(scene.time - w.from), Math.abs(scene.time - w.to)) > 4 && (scene.time < w.from || scene.time > w.to)) scene.seek(w.from); }
      if (scene) words(scene.time);
    },
    onEnd() {
      // On the tour, closer and closer. Then all the way back out, while the answer finds its register.
      if (touring) { if (level < LAST) go(level + 1); else { finale = true; go(0, { till: DONE * story.trace.period, secs: 8 }); } return; }
      setPlaying(false);
    },
    onLand(to) {
      band.classList.remove('el-flying'); put(scrollAtZoom(to)); showLevel(to);
      if (finale) { finale = touring = false; setPlaying(false); held = still; say(note, `c is ${a + b}, and it’s in register x7. Now go back down and change things: every level has something to flip.`); } else arrive();
    },
  });
  scene.load(story.prog, story.trace, bit);
  measure();
  await scene.start();
  window.chiploreElectron = scene;                         // for the console and the tests
  $('[data-view]').classList.add('ready');
}
/** At another level: show its stretch of time. Stay at this moment if it's in there. */
function arrive() {
  if (scene.driven) return;                                // they were quicker than the camera
  const w = scene.span(), t = scene.time;
  // A step or two back can be watched. Running a whole clock backwards makes every gate on the chip flash, so that's a cut.
  if (t < w.from - 0.01 || t >= w.to - 0.01 || (touring && t > w.from + 0.01)) { if (Math.abs(t - w.from) < 4) scene.glideTo(w.from); else scene.seek(w.from); }
  if (level && !held) setPlaying(true);
  bar(scene.time); words(scene.time);
}
function bar(t) {
  if (scene?.driven) return;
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

/* ---------- driving the gates yourself ---------- */
function drive(net, value) {
  touring = false; setPlaying(false);
  scene.drive(net, value); band.classList.add('el-driven');
  $('[data-back]').textContent = `Back to ${a} + ${b}`; words(scene.time);
}
function endDriving() { band.classList.remove('el-driven'); scene.letGo(); }

/* ---------- depth: scroll position and zoom are the same thing ---------- */
const top = () => band.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle($('.el-stage')).top);
const length = () => band.offsetHeight - $('.el-stage').offsetHeight;
/** Move the scroll position to where the camera is. During a flight the camera leads, and the page catches up when it lands. */
const put = (p) => { if (!still) scrollTo({ top: top() + clamp(p) * length(), behavior: 'instant' }); };
function go(to, opts) {
  const n = clamp(to, 0, LAST);
  if (flat) { showLevel(n); picture(); return; }
  if (Math.abs(n - scene.zoom) > 0.02) band.classList.add('el-flying');
  scene.fly(n, opts);
}
/** Someone took the wheel. */
function takeOver() {
  if (scene.flying) { put(scrollAtZoom(scene.halt())); band.classList.remove('el-flying'); }
  if (touring) { touring = finale = false; setPlaying(scene.playing); }
}

/* ---------- without 3D ---------- */
function picture() {
  $('[data-picture]').src = `${band.dataset.pictures}${level}.webp`;
  const w = windowOf(level, story.trace, nets, bit), m = moment(story.trace, nets, bit);
  words(level < 2 ? 4 * story.trace.period + (level ? 14 : 0) : level === 2 ? w.from + 14 : m + 0.45);
}
function flatten() {
  root.classList.add('el-flat'); root.classList.remove('el-still'); flat = true; band.classList.remove('el-flying', 'el-driven');
  scene = null; a = 25; b = 17; for (const f of fields) { f.value = 'a' in f.dataset ? a : b; f.disabled = true; } bitIn.disabled = true; band.querySelectorAll('[data-in], [data-row] button').forEach((e) => { e.disabled = true; });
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
  for (const el of fields) el.addEventListener('input', () => { touring = false; clearTimeout(typing); typing = setTimeout(() => read(el.closest('[data-level]')), 250); });
  const begin = () => { clearTimeout(typing); if (!read()) return; takeOver(); scene.seek(0); held = still; touring = !still; setPlaying(true); };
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
  band.querySelectorAll('[data-in]').forEach((e) => e.addEventListener('click', () => {
    const k = e.dataset.in, net = { a: nets.a[bit], b: nets.b[bit], c: nets.carryIn[bit], 0: pins()[0], 1: pins()[1] }[k];
    drive(net, e.getAttribute('aria-pressed') === 'true' ? 0 : 1);
  }));
  band.querySelectorAll('[data-row]').forEach((r) => r.addEventListener('click', () => { [...r.dataset.row].forEach((v, i) => drive(pins()[i], Number(v))); }));
  $('[data-back]').addEventListener('click', () => { endDriving(); held = still; setPlaying(!still); bar(scene.time); words(scene.time); $('[data-play]').focus(); });
  bitIn.addEventListener('input', () => { bit = Number(bitIn.value); say($('[data-bit-out]'), String(bit)); scene.setBit(bit); words(scene.time); });
  stops.forEach((s, i) => s.addEventListener('click', () => { takeOver(); go(i); }));

  // Scrolling moves the camera. Let go between two levels and it carries on to the next one, or drops back if you barely left.
  let idle = 0, before = scrollY, down = true, touching = false;
  const rest = () => {
    const p = (scrollY - top()) / length();
    if (touching || scene.flying || p <= 0 || p >= 1) return;
    const n = restAt(scene.want, down);
    if (Math.abs(n - scene.want) > 1e-3) go(n);
  };
  const scrolled = () => {
    if (scrollY !== before) { down = scrollY > before; before = scrollY; }
    if (still || !scene || scene.flying) return;
    scene.setZoom(zoomAtScroll((scrollY - top()) / length()));
    clearTimeout(idle); idle = setTimeout(rest, 170);
  };
  addEventListener('scroll', scrolled, { passive: true });
  addEventListener('touchstart', () => { touching = true; }, { passive: true });
  for (const e of ['touchend', 'touchcancel']) addEventListener(e, () => { touching = false; clearTimeout(idle); idle = setTimeout(rest, 170); }, { passive: true });
  for (const e of ['wheel', 'touchmove']) addEventListener(e, takeOver, { passive: true });
  addEventListener('keydown', (e) => { if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key) && !e.target.closest?.('input, button')) takeOver(); });
  if (matchMedia('(hover: hover)').matches) $('.el-stage').addEventListener('pointermove', (e) => scene?.lean((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1));
  const header = document.querySelector('.site-header');
  new ResizeObserver(() => { root.style.setProperty('--head', `${header.offsetHeight}px`); measure(); }).observe(header);
  document.fonts.ready.then(measure);
  addEventListener('resize', measure);
  if (!still) scene.setZoom(zoomAtScroll((scrollY - top()) / length()), true);
  scrolled();
}

// Anything going wrong with the 3D puts the pictures there.
start().catch((e) => { console.warn('The 3D version is unavailable, showing pictures instead.', e); flatten(); });
