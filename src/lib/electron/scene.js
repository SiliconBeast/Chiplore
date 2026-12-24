// Runs "Follow the electron": one renderer, one camera, and one clock. Everything drawn is a function of two numbers,
// the zoom and the time in steps. docs/electron.md explains the parts.
import { DirectionalLight, HemisphereLight, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Plane, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import { VIEW, clamp, fieldOfView, placeLevels, poseAt, ramp } from '../dive/rig.js';
import { C, focus } from '../dive/kit.js';
import { studio } from '../dive/surface.js';
import { LAST, SUM, adderNets, aimAt, columnX, depthOf, flightTime, makeLevels, rowZ, windowOf, zoomOf } from './path.js';
import { bench, columnCells } from './bench.js';
import { buildProgram } from './program.js';
import { buildChip } from './chip.js';
import { buildAdder } from './adder.js';
import { buildNand } from './nand.js';

const FOV = 28, NEED = 7.9, TALL = 4.6;
/** The most pixels worth drawing. A big sharp screen has four times as many, and a laptop's GPU can't fill them 60 times a second. */
const PIXELS = 3.2e6;
/** Steps a second when you drive the inputs: the column, the gate, the transistors. */
const DRIVEN = { 3: 2.2, 4: 1.2, 5: 1.2 };
/** Zoom range in which each model is worth drawing: program, chip, adder, gate. */
const SHOWN = [[-1, 0.9], [-1, 9], [0.3, 9], [3.1, 9]];
/** Which camera level each model is drawn at. */
const MODEL = [0, 1, 2, 4];

/**
 * canvas, labels   where to draw, and an element over it for part names
 * onView           ({ zoom, mm }) when the camera moves
 * onTime           (t) when time moves
 * onEnd            () when a level's stretch of time has played to its end
 * onLand           (level) when a flight has arrived
 * still            no flying (reduced motion)
 */
export async function createElectron({ canvas, labels: host, gates, plan, onView = () => {}, onTime = () => {}, onEnd = () => {}, onLand = () => {}, onLost = () => {}, still = false }) {
  await Promise.all(['900 40px "Doto Variable"', '600 20px "Geist Mono Variable"'].map((f) => document.fonts.load(f, '01 add'))).catch(() => {});
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.localClippingEnabled = true; renderer.setClearColor(C.bg);
  const scene = new Scene();
  scene.environment = studio(renderer); scene.environmentIntensity = 0.8;
  const key = new DirectionalLight('#FFF6EA', 2.2);
  key.position.set(-5, 11, -3.5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012; key.shadow.radius = 4;
  scene.add(key, new HemisphereLight('#D4DEF2', '#4C5257', 0.6));
  const camera = new PerspectiveCamera(FOV, 1, 0.3, 80);

  const levels = makeLevels(), nets = adderNets(gates);
  const cut = { plane: new Plane(new Vector3(1, 0, 0), 1e6), glow: { value: 0 } };
  const program = buildProgram(), chip = buildChip(gates, plan, cut), adder = buildAdder(gates, nets, cut), nand = buildNand(cut);
  const models = [program, chip, adder, nand];
  for (const m of models) scene.add(m.group);
  const tags = models.flatMap((m, i) => m.labels.map((d) => {
    const el = document.createElement('span');
    el.className = `el-tag${d.below ? ' below' : ''}${d.flat ? ' flat' : ''}${d.left ? ' left' : ''}`; el.textContent = d.text ?? '';
    host.append(el);
    return { ...d, el, model: i, level: d.level ?? MODEL[i], on: false };
  }));
  // Names at the ends of the followed column.
  const ends = [['a', nets.a, -1, 0], ['b', nets.b, -1, 1], ['Carry in', nets.carryIn, 0, 0], ['Sum', nets.sum, 1, 0], ['Carry out', nets.carry, 0, 1]].map(([text, list, where, k]) => {
    const el = document.createElement('span'); el.className = `el-tag${text === 'Carry in' ? ' below' : ''}`; host.append(el);
    const z = where < 0 ? rowZ(-0.55) : where > 0 ? rowZ(8.75) : k ? rowZ(5) : rowZ(4.1);
    return { el, model: 2, level: 3, on: false, text, list, at: [0, 0.3, z], dx: where < 0 ? (k ? 0.09 : -0.09) : where > 0 ? 0 : k ? -0.32 : 0.14 };
  });
  tags.push(...ends);

  const size = new Vector2();
  let trace = null, run = null, bit = 4, wantBit = 4, t = 0, tour = false, playing = false, wait = 0, rate = 1, glide = null;
  let zoom = 0, want = 0, speed = 0, flight = null, last = 0, raf = 0, dirty = true, visible = true, ready = false, warming = false;
  let aims = Array(LAST + 1).fill({ x: 0, y: 0, span: 1, rise: 0.86 }), aimed = null, reach = 1, shadowAt = '';
  const lean = { x: 0, y: 0, tx: 0, ty: 0 };
  let sharp = 1, pace = { n: 0, ms: 0, was: 0, done: false };

  const near = () => Math.round(want);
  const span = () => windowOf(near(), run, nets, Math.round(wantBit), tour);
  const base = () => Math.min(2, devicePixelRatio || 1, Math.sqrt(PIXELS / Math.max(1, size.x * size.y)));
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    size.set(w, h); renderer.setPixelRatio(sharp * base()); renderer.setSize(w, h, false); camera.aspect = w / h;
    if (ready) { frameUp(0); draw(); }                      // a new size empties the canvas, so fill it before it's shown
  }
  /** Shift and pull back the camera so the subject fills the part of the picture that isn't words. Halfway between two levels, use half of each. */
  function frameUp(dt) {
    const i = Math.min(LAST - 1, Math.floor(zoom)), f = ramp(zoom, i, i + 1), k = still || !aimed ? 1 : 1 - Math.exp(-dt * 8);
    let gap = 0;
    const to = Object.fromEntries(['x', 'y', 'span', 'rise'].map((n) => [n, aims[i][n] + (aims[i + 1][n] - aims[i][n]) * f]));
    aimed ??= to;
    for (const n in to) { const d = to[n] - aimed[n]; aimed[n] = Math.abs(d) < 5e-4 ? to[n] : aimed[n] + d * k; gap += Math.abs(d); }
    camera.setViewOffset(size.x, size.y, -aimed.x * size.x, -aimed.y * size.y, size.x, size.y);
    const tall = 2 * VIEW * Math.tan((FOV * Math.PI) / 360), next = Math.max(NEED / (tall * camera.aspect * aimed.span), TALL / (tall * aimed.rise));
    if (next !== reach) { reach = next; report(); }
    return gap > 5e-4;
  }
  const report = () => { if (warming) return; const p = poseAt(zoom, levels); onView({ zoom, mm: fieldOfView(p, 2 * VIEW * reach * Math.tan((FOV * Math.PI) / 360) * camera.aspect, levels) }); };
  const seek = (x) => { t = clamp(x, 0, trace.end - 0.01); onTime(t); dirty = true; };

  function draw() {
    aimAt(levels, plan, bit); adder.focus(bit);
    const pose = poseAt(zoom, levels), place = placeLevels(pose, levels);
    const az = pose.az + lean.x * 0.04, pol = Math.max(0.02, pose.pol + lean.y * 0.03), r = VIEW * reach;
    camera.position.set(Math.sin(az) * Math.sin(pol) * r, Math.cos(pol) * r, Math.cos(az) * Math.sin(pol) * r);
    camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
    focus.value.set(r, pose.light[0] * reach, pose.light[1] * reach);
    models.forEach((m, i) => {
      const p = place[MODEL[i]], [a, b] = SHOWN[i];
      m.group.visible = zoom >= a && zoom <= b;
      if (m.group.visible) { m.group.position.set(p.x, p.y, p.z); m.group.scale.setScalar(p.s); }
    });
    if (program.group.visible) program.update(t, trace.period);
    const c = place[1], [sx, , sz] = levels[2].slot, lit = pose.light[1] * reach;
    chip.update(trace, t, zoom, zoom < 1.5 ? Infinity : lit / c.s + Math.hypot(sx + c.x / c.s, c.y / c.s, sz + c.z / c.s) + 0.1);
    if (adder.group.visible) adder.update(trace, t, zoom);
    if (nand.group.visible) nand.update(trace, t, zoom, place[4]); else cut.plane.constant = 1e6;

    // Shadows only need drawing again when something moved, and once a level is reached only its lights change.
    const now = `${zoom} ${bit} ${reach} ${ready}`;
    if (now !== shadowAt || program.group.visible) { shadowAt = now; renderer.shadowMap.needsUpdate = true; }

    const v = new Vector3(), at = Math.round(zoom), settled = Math.abs(zoom - at) < 0.14, state = settled && at > 3 ? nand.state(trace, t) : null, stage = chip.stageOf(Math.floor(t / trace.period));
    for (const g of tags) {
      const on = settled && (!flight || flight.to === at) && g.level === at && (!g.when || g.when());
      if (on !== g.on) { g.on = on; g.el.classList.toggle('on', on); }
      if (!on) continue;
      const p = place[MODEL[g.model]], x = g.dx === undefined ? g.at[0] : columnX(bit) + g.dx;
      v.set(p.x + x * p.s, p.y + g.at[1] * p.s, p.z + g.at[2] * p.s).project(camera);
      g.el.style.transform = `translate(${((v.x + 1) / 2 * size.x).toFixed(1)}px, ${((1 - v.y) / 2 * size.y).toFixed(1)}px)`;
      let text = g.text;
      if (g.list) text = `${g.text} = ${trace.at(g.list[Math.round(bit)], t)}`;
      else if (g.nums) text = g.nums.map(([name, list]) => `${name} = ${trace.word(nets[list], t) | 0}`).join(', ');
      else if (g.key !== undefined) text = `${g.text} = ${state[g.key]}`;
      if (g.el.textContent !== text) g.el.textContent = text;
      if (g.stage) g.el.classList.toggle('mine', g.stage === stage);
    }
    renderer.render(scene, camera);
  }

  /** Move the camera for one frame: along a flight, or after the scroll position on a spring. Returns false when it's at rest. */
  function travel(dt) {
    if (flight) {
      const f = flight; f.k = Math.min(1, f.k + dt / f.secs);
      const e = f.k ** 3 * (f.k * (6 * f.k - 15) + 10);       // starts and stops gently
      zoom = f.k === 1 ? f.to : zoomOf(f.a + (f.b - f.a) * e);
      if (f.till !== undefined) seek(f.since + (f.till - f.since) * e);
      report();
      if (f.k === 1) { flight = null; speed = 0; onLand(f.to); }
      return true;
    }
    if (Math.abs(want - zoom) < 4e-4 && Math.abs(speed) < 4e-3) { if (zoom === want) return false; zoom = want; speed = 0; report(); return true; }
    if (still) zoom = want;
    else { const w = 11, x = zoom - want, q = (speed + w * x) * dt, e = Math.exp(-w * dt); speed = (speed - w * q) * e; zoom = clamp(want + (x + q) * e, 0, LAST); }
    report(); return true;
  }
  /** Time: held during a flight, then played at the pace of the level. */
  function tick(dt) {
    if (glide) {
      glide.k = Math.min(1, glide.k + dt / 0.9);
      seek(glide.from + (glide.to - glide.from) * ramp(glide.k, 0, 1));
      if (glide.k === 1) glide = null;
    } else if (trace !== run) {
      if (t < trace.quiet + 2) seek(Math.min(trace.quiet + 2, t + (DRIVEN[near()] ?? 2) * rate * dt));
    } else if (playing && !flight && Math.abs(want - zoom) < 0.12) {
      const w = span();
      if (t < w.to - 1e-3) { seek(Math.min(w.to, t + ((w.to - w.from) / w.secs) * rate * dt)); wait = 0; } else if ((wait += dt * rate) > 0.9) { wait = 0; onEnd(); }
    }
  }
  /** Too slow for this machine: draw fewer pixels. If that doesn't help, it isn't the pixels (or the screen runs at 30), so put them back. */
  function keepUp(gap) {
    if (pace.done || gap > 600) return;
    pace.n++; pace.ms += gap;
    if (pace.n < 8 || (pace.n < 40 && pace.ms < 1500)) return;
    const ms = pace.ms / pace.n, least = Math.min(1, 0.75 / base());
    if (pace.was && ms > pace.was * 0.92) { sharp = pace.before; pace.done = true; resize(); return; }
    if (ms <= 21 || sharp <= least) { pace = { n: 0, ms: 0, was: 0, done: sharp <= least }; return; }
    pace = { n: 0, ms: 0, was: ms, before: sharp, done: false };
    sharp = Math.max(least, sharp * clamp(Math.sqrt(17 / ms), 0.6, 0.85)); resize();
  }
  let drew = false;
  function frame(ms) {
    raf = requestAnimationFrame(frame);
    const gap = ms - last, dt = Math.min(0.1, gap / 1000 || 0); last = ms;
    if (!visible || !ready || !trace || document.hidden) { drew = false; return; }
    if (drew) keepUp(gap);
    const moving = travel(dt);
    if (Math.abs(wantBit - bit) > 1e-3) { bit = still || Math.abs(wantBit - bit) < 0.01 ? wantBit : bit + (wantBit - bit) * (1 - Math.exp(-dt * 6)); dirty = true; }
    const leaning = Math.abs(lean.tx - lean.x) + Math.abs(lean.ty - lean.y) > 1e-3;
    lean.x += (lean.tx - lean.x) * (1 - Math.exp(-dt * 5)); lean.y += (lean.ty - lean.y) * (1 - Math.exp(-dt * 5));
    const reframing = frameUp(dt);
    tick(dt);
    drew = moving || leaning || reframing || dirty;
    if (drew) { dirty = false; draw(); }
  }

  canvas.addEventListener('webglcontextlost', () => { cancelAnimationFrame(raf); onLost(); });
  const watch = new ResizeObserver(resize); watch.observe(canvas);
  const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; dirty = true; }); seen.observe(canvas);
  resize();

  const api = {
    nets, trace: () => trace,
    /** A new program: its words and the trace of running them. */
    load(prog, next, follow) { trace = run = next; program.load(prog.words); chip.load(prog); wantBit = follow; if (!ready) bit = follow; nand.aim(...api.pins(follow)); seek(Math.min(t, run.end - 1)); },
    pins: (b) => { const i = nets.cell(b, SUM); return [gates.in[3 * i], gates.in[3 * i + 1], gates.first + i]; },
    gate: (at) => nand.state(trace, at),
    stageOf: (clock) => chip.stageOf(clock),
    setBit(b) { api.letGo(); wantBit = b; nand.aim(...api.pins(b)); glide = null; const w = span(); if (near() > 2) api.glideTo(w.from); dirty = true; },
    setZoom(z, jump = false) { flight = null; want = clamp(z, 0, LAST); if (jump) { zoom = want; speed = 0; report(); } dirty = true; },
    /** Fly to a level. `till`: let time run to there on the way. */
    fly(to, { till, secs } = {}) {
      if (still) { if (till !== undefined) seek(till); api.setZoom(to, true); onLand(to); return; }
      glide = null; speed = 0; want = to;
      flight = { to, a: depthOf(zoom), b: depthOf(to), k: 0, secs: (secs ?? flightTime(zoom, to)) / Math.max(1, rate / 3), since: t, till };
    },
    /** Stop where we are. Returns the zoom. */
    halt() { if (flight) { flight = null; want = zoom; speed = 0; } return zoom; },
    get flying() { return !!flight; }, get zoom() { return zoom; }, get want() { return want; },
    /** Take over an input of the column (level 3) or of the gate (4 and 5). The run waits until letGo(). */
    drive(net, value) {
      if (trace === run) {
        const b = Math.round(wantBit), cells = columnCells(gates, nets, b), hold = 5 * run.period - 1;
        trace = bench(run, hold, near() === 3 ? cells : [cells[SUM]]); glide = null; t = hold;
      }
      trace.set(net, value, t); seek(t);
    },
    get driven() { return trace !== run; },
    letGo() { if (trace !== run) { trace = run; seek(span().from); } },
    /** How to frame each level: a list, or one for all. */
    setAim(next) { aims = Array.isArray(next) ? next : Array(LAST + 1).fill(next); if (!ready) aimed = null; dirty = true; },
    lean(x, y) { if (!still) { lean.tx = x; lean.ty = y; } },
    seek(x) { glide = null; wait = 0; seek(x); },
    /** Slide to a moment. */
    glideTo(x) { wait = 0; if (still || Math.abs(x - t) < 0.05) { glide = null; seek(x); } else glide = { from: t, to: x, k: 0 }; },
    span, get time() { return t; },
    get playing() { return playing; },
    play(on, { asTour = tour } = {}) { playing = on; tour = asTour; wait = 0; dirty = true; },
    set rate(r) { rate = r; },
    /** Draw one exact picture now (for stills and tests). */
    async snap(z, at) { api.setZoom(z, true); bit = wantBit; glide = null; playing = false; seek(at); aimed = null; frameUp(1); draw(); draw(); },
    dispose() { cancelAnimationFrame(raf); watch.disconnect(); seen.disconnect(); renderer.dispose(); host.replaceChildren(); },
    async start() {
      models.forEach((m) => { m.group.visible = true; });
      await renderer.compileAsync(scene, camera);
      // Fly through everything once behind the curtain. What a level needs is sent to the GPU the first time it's drawn, and that would be a stumble mid-flight.
      const first = zoom; warming = true;
      for (let z = 0; z <= LAST; z += 0.5) { zoom = z; frameUp(1); draw(); await new Promise((done) => requestAnimationFrame(done)); }
      zoom = first; aimed = null; ready = true; warming = false; frameUp(1); report(); draw();
      raf = requestAnimationFrame(frame);
    },
  };
  return api;
}
