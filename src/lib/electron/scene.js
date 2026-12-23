// Runs "Follow the electron": one renderer, one camera, and one clock. Everything drawn is a function of two numbers,
// the zoom and the time in steps. docs/electron.md explains the parts.
import { DirectionalLight, HemisphereLight, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Plane, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import { VIEW, clamp, fieldOfView, placeLevels, poseAt } from '../dive/rig.js';
import { C, focus } from '../dive/kit.js';
import { studio } from '../dive/scene.js';
import { LAST, SUM, adderNets, aimAt, columnX, makeLevels, rowZ, windowOf } from './path.js';
import { buildProgram } from './program.js';
import { buildChip } from './chip.js';
import { buildAdder } from './adder.js';
import { buildNand } from './nand.js';

const FOV = 28, NEED = 7.9, TALL = 4.6;
/** Zoom range in which each model is worth drawing: program, chip, adder, gate. */
const SHOWN = [[-1, 0.9], [-1, 9], [0.3, 9], [3.1, 9]];
/** Which camera level each model is drawn at. */
const MODEL = [0, 1, 2, 4];

/**
 * canvas, labels   where to draw, and an element over it for part names
 * onView           ({ zoom, mm }) when the camera moves
 * onTime           (t) when time moves
 * onEnd            () when a level's stretch of time has played to its end
 * still            no flying (reduced motion)
 */
export async function createElectron({ canvas, labels: host, gates, plan, onView = () => {}, onTime = () => {}, onEnd = () => {}, onLost = () => {}, still = false }) {
  await Promise.all(['900 40px "Doto Variable"', '600 20px "Geist Mono Variable"'].map((f) => document.fonts.load(f, '01 add'))).catch(() => {});
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  renderer.localClippingEnabled = true; renderer.setClearColor(C.bg);
  const scene = new Scene();
  scene.environment = studio(renderer); scene.environmentIntensity = 0.75;
  const key = new DirectionalLight('#ffffff', 1.9);
  key.position.set(-5, 11, -3.5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012; key.shadow.radius = 3;
  scene.add(key, new HemisphereLight('#cfe0ff', '#4a6a7a', 0.9));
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
  let trace = null, bit = 4, wantBit = 4, t = 0, tour = false, playing = false, wait = 0, rate = 1, glide = null;
  let zoom = 0, want = 0, last = 0, raf = 0, dirty = true, visible = true, ready = false;
  let aim = { x: 0, y: 0, span: 1, rise: 0.86 }, aimed = null, reach = 1;
  const lean = { x: 0, y: 0, tx: 0, ty: 0 };
  let ratioCap = Math.min(2, devicePixelRatio || 1), slow = 0, shadows = true, warm = 0;

  const near = () => Math.round(want);
  const span = () => windowOf(near(), trace, nets, Math.round(wantBit), tour);
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    size.set(w, h); renderer.setPixelRatio(ratioCap); renderer.setSize(w, h, false); camera.aspect = w / h; dirty = true;
  }
  /** Shift and pull back the camera so the subject fills the part of the picture that isn't words. */
  function frameUp(dt) {
    aimed ??= { ...aim };
    const k = still ? 1 : 1 - Math.exp(-dt * 6);
    let gap = 0;
    for (const n of ['x', 'y', 'span', 'rise']) { const d = aim[n] - aimed[n]; aimed[n] = Math.abs(d) < 5e-4 ? aim[n] : aimed[n] + d * k; gap += Math.abs(d); }
    camera.setViewOffset(size.x, size.y, -aimed.x * size.x, -aimed.y * size.y, size.x, size.y);
    const tall = 2 * VIEW * Math.tan((FOV * Math.PI) / 360), next = Math.max(NEED / (tall * camera.aspect * aimed.span), TALL / (tall * aimed.rise));
    if (next !== reach) { reach = next; report(); }
    return gap > 5e-4;
  }
  const report = () => { const p = poseAt(zoom, levels); onView({ zoom, mm: fieldOfView(p, 2 * VIEW * reach * Math.tan((FOV * Math.PI) / 360) * camera.aspect, levels) }); };
  const seek = (x) => { t = clamp(x, 0, trace.end - 0.01); onTime(t); dirty = true; };

  function draw() {
    aimAt(levels, plan, bit); adder.focus(bit);
    const pose = poseAt(zoom, levels), place = placeLevels(pose, levels);
    const az = pose.az + lean.x * 0.07, pol = Math.max(0.02, pose.pol + lean.y * 0.05), r = VIEW * reach;
    camera.position.set(Math.sin(az) * Math.sin(pol) * r, Math.cos(pol) * r, Math.cos(az) * Math.sin(pol) * r);
    camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
    focus.value.set(r, pose.light[0] * reach, pose.light[1] * reach);
    models.forEach((m, i) => {
      const p = place[MODEL[i]], [a, b] = SHOWN[i];
      m.group.visible = zoom >= a && zoom <= b;
      if (m.group.visible) { m.group.position.set(p.x, p.y, p.z); m.group.scale.setScalar(p.s); }
    });
    if (program.group.visible) program.update(t, trace.period);
    chip.update(trace, t, zoom);
    if (adder.group.visible) adder.update(trace, t, zoom);
    if (nand.group.visible) nand.update(trace, t, zoom, place[4]); else cut.plane.constant = 1e6;

    const v = new Vector3(), at = Math.round(zoom), settled = Math.abs(zoom - at) < 0.14, state = settled && at > 3 ? nand.state(trace, t) : null, stage = chip.stageOf(Math.floor(t / trace.period));
    for (const g of tags) {
      const on = settled && g.level === at && (!g.when || g.when());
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

  function frame(ms) {
    raf = requestAnimationFrame(frame);
    const gap = ms - last, dt = Math.min(0.1, gap / 1000 || 0); last = ms;
    if (!visible || !ready || !trace || document.hidden) return;
    const moving = Math.abs(want - zoom) > 1e-4;
    if (moving) { zoom = still || Math.abs(want - zoom) < 4e-4 ? want : zoom + (want - zoom) * (1 - Math.exp(-dt * 9)); report(); }
    if (Math.abs(wantBit - bit) > 1e-3) { bit = still || Math.abs(wantBit - bit) < 0.01 ? wantBit : bit + (wantBit - bit) * (1 - Math.exp(-dt * 6)); dirty = true; }
    const leaning = Math.abs(lean.tx - lean.x) + Math.abs(lean.ty - lean.y) > 1e-3;
    lean.x += (lean.tx - lean.x) * (1 - Math.exp(-dt * 5)); lean.y += (lean.ty - lean.y) * (1 - Math.exp(-dt * 5));
    const reframing = frameUp(dt);
    if (glide) {
      // Slide time to where the level starts, instead of cutting to it.
      glide.k = Math.min(1, glide.k + dt / 0.9);
      const e = glide.k * glide.k * (3 - 2 * glide.k);
      seek(glide.from + (glide.to - glide.from) * e);
      if (glide.k === 1) glide = null;
    } else if (playing && Math.abs(want - zoom) < 0.12) {
      const w = span();
      if (t < w.to - 1e-3) { seek(Math.min(w.to, t + ((w.to - w.from) / w.secs) * rate * dt)); wait = 0; } else if ((wait += dt) > 1.3) { wait = 0; onEnd(); }
    }
    if (!moving && !leaning && !reframing && !dirty) return;
    dirty = false; draw();
    // Too slow for this machine: fewer pixels first, then no shadows.
    warm += dt;
    if (gap < 400) slow = slow * 0.94 + gap * 0.06;
    if (warm > 2.5 && slow > 40) {
      if (ratioCap > 0.8) { ratioCap = Math.max(0.75, ratioCap * 0.75); resize(); } else if (shadows) { shadows = false; key.castShadow = false; }
      slow = 16;
    }
  }

  canvas.addEventListener('webglcontextlost', () => { cancelAnimationFrame(raf); onLost(); });
  const watch = new ResizeObserver(resize); watch.observe(canvas);
  const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; dirty = true; }); seen.observe(canvas);
  resize();

  const api = {
    nets, trace: () => trace,
    /** A new program: its words and the trace of running them. */
    load(prog, next, follow) { trace = next; program.load(prog.words); chip.load(prog); wantBit = follow; if (!ready) bit = follow; nand.aim(...api.pins(follow)); seek(Math.min(t, trace.end - 1)); },
    pins: (b) => { const i = nets.cell(b, SUM); return [gates.in[3 * i], gates.in[3 * i + 1], gates.first + i]; },
    gate: (at) => nand.state(trace, at),
    stageOf: (clock) => chip.stageOf(clock),
    setBit(b) { wantBit = b; nand.aim(...api.pins(b)); glide = null; const w = span(); if (near() > 2) api.glideTo(w.from); dirty = true; },
    setZoom(z, jump = false) { want = clamp(z, 0, LAST); if (jump) { zoom = want; report(); } dirty = true; },
    setAim(next) { aim = next; if (!ready) aimed = { ...next }; dirty = true; },
    lean(x, y) { if (!still) { lean.tx = x; lean.ty = y; } },
    seek(x) { glide = null; wait = 0; seek(x); },
    /** Slide to a moment. */
    glideTo(x) { wait = 0; if (still || Math.abs(x - t) < 0.05) { glide = null; seek(x); } else glide = { from: t, to: x, k: 0 }; },
    span, get time() { return t; },
    get playing() { return playing; },
    play(on, { asTour = tour } = {}) { playing = on; tour = asTour; wait = 0; dirty = true; },
    set rate(r) { rate = r; },
    /** Draw one exact picture now (for stills and tests). */
    async snap(z, at) { want = zoom = z; bit = wantBit; glide = null; playing = false; seek(at); aimed = { ...aim }; frameUp(1); draw(); draw(); },
    dispose() { cancelAnimationFrame(raf); watch.disconnect(); seen.disconnect(); renderer.dispose(); host.replaceChildren(); },
    async start() {
      models.forEach((m) => { m.group.visible = true; });
      await renderer.compileAsync(scene, camera);
      ready = true; frameUp(1); report(); draw();
      raf = requestAnimationFrame(frame);
    },
  };
  return api;
}
