// Runs the dive: one renderer, five levels, one camera. The page (Dive.astro) tells it where to be.
// docs/dive.md explains the parts and how a simulation can drive the wires.
import {
  Color, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Plane, PlaneGeometry,
  PMREMGenerator, Scene, SphereGeometry, BackSide, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { LAST, LEVELS, VIEW, clamp, fieldOfView, placeLevels, poseAt, smooth } from './rig.js';
import { C, focus, rng } from './kit.js';
import { buildBoard } from './board.js';
import { buildPackage } from './package.js';
import { buildDie } from './die.js';
import { buildCells } from './cells.js';
import { buildInverter } from './inverter.js';

const FOV = 28;
const NEED = 7.9, TALL = 4.3; // world units the subject needs across, and up and down
const INTRO = 1.9;          // seconds from the flat plan view to the tilted one
/** Zoom range in which each level is worth drawing. */
const SHOWN = [[-1, 1.02], [-1, 2.15], [0.2, 2.92], [1.35, 9], [2.1, 9]];

export function studio(renderer) {
  // Reflections come from a made-up photo studio: a dark room, soft panels, a little green from the side.
  const s = new Scene();
  s.add(new Mesh(new SphereGeometry(30, 16, 12), new MeshBasicMaterial({ color: '#0b1017', side: BackSide })));
  const panel = (w, h, x, y, z, color, power) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: 2 }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(14, 8, -6, 16, -8, '#ffffff', 5); panel(5, 16, 17, 8, 3, '#dfe8ff', 3.2); panel(16, 3, 0, 5, 18, '#cfe0ff', 1.6); panel(8, 6, -18, 5, 6, '#7fe0b4', 1.6);
  const gen = new PMREMGenerator(renderer), map = gen.fromScene(s, 0.03).texture;
  gen.dispose();
  return map;
}

/**
 * canvas    where to draw
 * labels    an element laid over the canvas; part names go in here
 * onView    called when the zoom changes: ({ zoom, mm }) with the field of view in millimetres
 * onLost    called if the browser takes the GPU away
 * onInput   called when the inverter's input changes, with the new value
 * still     no idle traffic, no intro, no drift (reduced motion)
 */
export async function createDive({ canvas, labels: labelHost, onView = () => {}, onInput = () => {}, onLost = () => {}, still = false }) {
  // The chip and the board are printed with the site's own fonts.
  await Promise.all(['900 40px "Doto Variable"', '600 20px "Geist Mono Variable"'].map((f) => document.fonts.load(f, 'CHIPLORE'))).catch(() => {});
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  renderer.localClippingEnabled = true;
  renderer.setClearColor(C.bg);

  const scene = new Scene();
  scene.environment = studio(renderer); scene.environmentIntensity = 0.75;
  const key = new DirectionalLight('#ffffff', 1.9);
  key.position.set(-5, 11, -3.5); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012; key.shadow.radius = 3;
  scene.add(key, new HemisphereLight('#cfe0ff', '#4a6a7a', 0.9));
  const camera = new PerspectiveCamera(FOV, 1, 0.3, 80);

  const makeCut = () => ({ plane: new Plane(new Vector3(1, 0, 0), 1e6), glow: { value: 0 } });
  const plastic = makeCut(), section = makeCut();
  const levels = [buildBoard, () => buildPackage(plastic), buildDie, () => buildCells(section), () => buildInverter(section)].map((make) => make());
  const inverter = levels[LAST], dice = rng(9);
  for (const l of levels) { scene.add(l.group); if (l !== inverter) l.nets.seed(dice); }

  // Part names.
  const tags = levels.flatMap((l, i) => l.labels.map((d) => {
    const el = document.createElement('span');
    el.className = `dive-tag${d.below ? ' below' : ''}`; el.textContent = d.text;
    labelHost.append(el);
    return { ...d, el, level: i, on: false };
  }));

  const size = new Vector2();
  let zoom = 0, want = 0, now = 0, last = 0, raf = 0, dirty = true;
  let visible = true, paused = still, ready = false, born = null;
  let aim = { x: 0, y: 0, span: 1, rise: 0.86 }, aimed = null, placed = false, reach = 1;
  const lean = { x: 0, y: 0, tx: 0, ty: 0 };
  let nextFlip = 3, input = 0, touched = false;
  let ratioCap = Math.min(2, devicePixelRatio || 1), slow = 0, shadows = true;

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    size.set(w, h);
    renderer.setPixelRatio(ratioCap); renderer.setSize(w, h, false);
    camera.aspect = w / h;
    dirty = true;
  }
  /** Shift and pull back the camera so the subject fills the part of the picture that isn't words. */
  function frameUp(dt) {
    aimed ??= { ...aim };
    const k = still ? 1 : 1 - Math.exp(-dt * 6);
    let gap = 0;
    for (const n of ['x', 'y', 'span', 'rise']) { const d = aim[n] - aimed[n]; aimed[n] = Math.abs(d) < 5e-4 ? aim[n] : aimed[n] + d * k; gap += Math.abs(d); }
    camera.setViewOffset(size.x, size.y, -aimed.x * size.x, -aimed.y * size.y, size.x, size.y);
    const tall = 2 * VIEW * Math.tan((FOV * Math.PI) / 360);
    const next = Math.max(NEED / (tall * camera.aspect * aimed.span), TALL / (tall * aimed.rise));
    if (next !== reach) { reach = next; report(); }
    return gap > 5e-4;
  }

  function draw() {
    const pose = poseAt(zoom);
    const place = placeLevels(pose);
    // Arrive looking straight down, like the drawing, then tilt.
    const f = still || !born ? 1 : smooth((now - born) / INTRO);
    const lower = zoom < 1 ? f + (1 - f) * zoom : 1;
    const az = pose.az * lower + lean.x * 0.07, pol = Math.max(0.02, pose.pol * lower + lean.y * 0.05), r = VIEW * reach * (1 + (1 - lower) * 0.16);
    camera.position.set(Math.sin(az) * Math.sin(pol) * r, Math.cos(pol) * r, Math.cos(az) * Math.sin(pol) * r);
    camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
    focus.value.set(r, pose.light[0] * reach, pose.light[1] * reach);

    levels.forEach((l, i) => {
      const p = place[i], [a, b] = SHOWN[i];
      l.group.visible = zoom >= a && zoom <= b;
      l.nets.now.value = now;
      if (l.nets.version !== l.seen) { l.seen = l.nets.version; l.nets.state.forEach((s, n) => l.nets.uniform.value[n].set(s.before, s.after, s.at)); }
      if (!l.group.visible) return;
      l.group.position.set(p.x, p.y, p.z); l.group.scale.setScalar(p.s);
      l.update?.(now, zoom, p);
      if (l === inverter && l.nets.get('a') !== input) onInput(input = l.nets.get('a'));
    });

    const v = new Vector3(), near = Math.round(zoom), settled = Math.abs(zoom - near) < 0.14 && lower > 0.98;
    for (const t of tags) {
      const on = settled && t.level === near;
      if (on !== t.on) { t.on = on; t.el.classList.toggle('on', on); }
      if (!on) continue;
      const p = place[t.level];
      v.set(p.x + t.at[0] * p.s, p.y + t.at[1] * p.s, p.z + t.at[2] * p.s).project(camera);
      t.el.style.transform = `translate(${((v.x + 1) / 2 * size.x).toFixed(1)}px, ${((1 - v.y) / 2 * size.y).toFixed(1)}px)`;
      if (t.key) {
        const s = t.key === 'p' ? 1 - inverter.nets.get('a') : inverter.nets.get(t.key);
        const text = t.key === 'p' ? `PMOS ${s ? 'on' : 'off'}` : `${t.text} = ${s}`;
        if (t.el.textContent !== text) t.el.textContent = text;
      }
    }
    renderer.render(scene, camera);
  }

  function frame(ms) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (ms - last) / 1000 || 0), gap = ms - last; last = ms;
    if (!visible || !ready || document.hidden) return;
    const moving = Math.abs(want - zoom) > 1e-4;
    if (moving) { zoom = still || Math.abs(want - zoom) < 4e-4 ? want : zoom + (want - zoom) * (1 - Math.exp(-dt * 9)); report(); }
    const leaning = Math.abs(lean.tx - lean.x) + Math.abs(lean.ty - lean.y) > 1e-3;
    lean.x += (lean.tx - lean.x) * (1 - Math.exp(-dt * 5)); lean.y += (lean.ty - lean.y) * (1 - Math.exp(-dt * 5));
    const reframing = frameUp(dt);
    // Paused means the signals hold still. The clock still runs long enough for anything in flight to land.
    now += dt;
    if (!paused) {
      levels.forEach((l, i) => { if (i < LAST && l.group.visible) l.nets.idle(now); });
      if (zoom > 3.5 && !touched && !inverter.nets.driven && now > nextFlip) { nextFlip = now + 2.8; inverter.input(1 - inverter.nets.get('a'), now); }
    }
    if (paused && !moving && !leaning && !reframing && !dirty && now > busyUntil) return;
    dirty = false;
    draw();
    // Too slow for this machine: fewer pixels first, then no shadows. 40 ms leaves alone browsers that cap at 30 a second to save power.
    if (gap < 400) slow = slow * 0.94 + gap * 0.06;
    if (now > 2.5 && slow > 40) {
      if (ratioCap > 0.8) { ratioCap = Math.max(0.75, ratioCap * 0.75); resize(); }
      else if (shadows) { shadows = false; key.castShadow = false; }
      slow = 16;
    }
  }
  let busyUntil = 0;
  const report = () => onView({ zoom, mm: fieldOfView(poseAt(zoom), 2 * VIEW * reach * Math.tan((FOV * Math.PI) / 360) * camera.aspect) });

  canvas.addEventListener('webglcontextlost', () => { cancelAnimationFrame(raf); onLost(); });
  const watch = new ResizeObserver(resize); watch.observe(canvas);
  const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; dirty = true; }); seen.observe(canvas);
  resize();
  // Compile every shader up front, so the first trip down doesn't stutter.
  levels.forEach((l) => { l.group.visible = true; });
  await renderer.compileAsync(scene, camera);
  ready = true; born = now; frameUp(1); report();
  raf = requestAnimationFrame(frame);

  return {
    /** Go to a zoom level, 0 (board) to 4 (transistor). `jump` skips the easing. */
    setZoom(z, jump = false) { want = clamp(z, 0, LAST); if (jump) { zoom = want; report(); } dirty = true; },
    /** Where the subject sits: x, y off centre and the span and rise it may fill, all as fractions of the canvas. */
    setAim(next) { aim = next; if (!placed) { placed = true; aimed = { ...next }; } dirty = true; },
    lean(x, y) { if (!still) { lean.tx = x; lean.ty = y; } },
    get paused() { return paused; },
    setPaused(p) { paused = p; dirty = true; },
    /** Flip the inverter's input. From now on it waits for the visitor. */
    flip() { touched = true; busyUntil = now + 2.6; const v = 1 - inverter.nets.get('a'); inverter.input(v, now); return v; },
    /** Put real values on a level's wires: drive('board', { io0: 1 }). Net names: docs/dive.md. */
    drive(id, values) {
      const i = LEVELS.findIndex((l) => l.id === id);
      busyUntil = now + 2.6;
      if (i === LAST && 'a' in values) { levels[i].nets.driven = true; inverter.input(values.a ? 1 : 0, now); } else levels[i].nets.drive(values, now);
    },
    nets: (id) => levels[LEVELS.findIndex((l) => l.id === id)].nets.names,
    dispose() { cancelAnimationFrame(raf); watch.disconnect(); seen.disconnect(); renderer.dispose(); labelHost.replaceChildren(); },
  };
}
