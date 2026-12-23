// One small 3D figure: renderer, light, a camera you can turn, and part names. It only draws when something moves.
import {
  BackSide, Color, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera,
  PlaneGeometry, PMREMGenerator, Scene, SphereGeometry, Vector3, WebGLRenderer,
} from 'three';
import { approach, clamp, eye, fit } from './orbit.js';

const FOV = 26;

function room(renderer) {
  const s = new Scene();
  s.add(new Mesh(new SphereGeometry(30, 16, 12), new MeshBasicMaterial({ color: '#141c27', side: BackSide })));
  const panel = (w, h, at, color, power) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: 2 }));
    m.position.set(...at); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(16, 9, [-6, 16, -8], '#ffffff', 5); panel(6, 16, [17, 8, 4], '#dfe8ff', 3); panel(18, 4, [0, 6, 18], '#cfe0ff', 2); panel(8, 6, [-18, 5, 6], '#9fe8c6', 1.4);
  const gen = new PMREMGenerator(renderer), map = gen.fromScene(s, 0.03).texture;
  gen.dispose();
  return map;
}

export function createStage({ canvas, labels: host, still = false, onLost = () => {} }) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene(), camera = new PerspectiveCamera(FOV, 1, 0.1, 200);
  scene.environment = room(renderer); scene.environmentIntensity = 0.8;
  const key = new DirectionalLight('#ffffff', 2);
  key.position.set(-5, 11, 4); key.castShadow = true; key.shadow.mapSize.set(1536, 1536);
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.015; key.shadow.radius = 3;
  scene.add(key, new HemisphereLight('#cfe0ff', '#4a6a7a', 0.8));

  const home = { az: 0.6, pol: 0.95 }, now = { ...home }, want = { ...home };
  let model = null, view = null, tags = [], raf = 0, last = 0, time = 0, until = 0, dirty = true, visible = true, running = false, reach = 0;
  let ratio = Math.min(2, devicePixelRatio || 1), slow = 16;
  const v = new Vector3();

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    wake();
  }
  function draw() {
    const at = view.at, dist = fit(reach, FOV, camera.aspect);
    camera.position.set(...eye(now, dist, at)); camera.lookAt(...at); camera.updateMatrixWorld();
    const w = canvas.clientWidth, h = canvas.clientHeight;
    for (const t of tags) {
      const at3 = t.at(), text = typeof t.text === 'function' ? t.text() : t.text;
      t.el.classList.toggle('on', !!at3 && !!text);
      if (!at3 || !text) continue;
      if (t.el.textContent !== text) t.el.textContent = text;
      v.set(...at3).project(camera);
      t.el.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(1)}px, ${((1 - v.y) / 2 * h).toFixed(1)}px)`;
    }
    renderer.render(scene, camera);
  }
  function frame(ms) {
    raf = 0; running = true;
    const gap = ms - last, dt = Math.min(0.05, gap / 1000 || 0); last = ms;
    if (!visible || document.hidden) { running = false; return; } // the observers wake it again
    time += dt;
    // Too slow for this machine: fewer pixels, then no shadows.
    if (gap > 0 && gap < 400) slow = slow * 0.9 + gap * 0.1;
    if (slow > 40) { slow = 16; if (ratio > 0.8) { ratio = Math.max(0.75, ratio * 0.75); resize(); } else key.castShadow = false; }
    for (const k of ['az', 'pol']) now[k] = still ? want[k] : approach(now[k], want[k], dt, 12);
    const size = view.size();
    reach = reach && !still ? reach.map((r, i) => approach(r, size[i], dt, 6)) : size;
    const busy = model.update?.(still ? 1e3 : dt, time) || time < until;
    dirty = false;
    draw();
    if (busy || dirty || now.az !== want.az || now.pol !== want.pol || reach.some((r, i) => r !== size[i])) wake();
    else running = false;
  }
  /** Draw again soon, and keep drawing for `seconds`. */
  function wake(seconds = 0) {
    dirty = true; until = Math.max(until, time + seconds);
    if (!raf && model) { if (!running) last = performance.now(); raf = requestAnimationFrame(frame); }
  }

  /* Turning it. A sideways drag turns, and on a touch screen an up-and-down drag still scrolls the page. */
  let drag = null;
  const turn = (dx, dy) => { want.az -= dx; want.pol = clamp(want.pol - dy, view.pol[0], view.pol[1]); wake(); };
  canvas.addEventListener('pointerdown', (e) => { if (e.button) return; drag = { x: e.clientX, y: e.clientY, far: 0 }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX; drag.y = e.clientY; drag.far += Math.abs(dx) + Math.abs(dy);
    if (drag.far > 4) turn(dx * 0.009, dy * 0.007);
  });
  canvas.addEventListener('pointerup', (e) => { if (drag && drag.far <= 4 && model?.click) model.click(point(e)); drag = null; });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: [0.2, 0], ArrowRight: [-0.2, 0], ArrowUp: [0, 0.14], ArrowDown: [0, -0.14] }[e.key];
    if (by) { e.preventDefault(); turn(...by); }
  });
  const point = (e) => { const r = canvas.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY - r.top) / r.height) * 2 }; };

  canvas.addEventListener('webglcontextlost', () => onLost(), { once: true });
  const size = new ResizeObserver(resize); size.observe(canvas);
  const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); }); seen.observe(canvas);
  const back = () => { if (!document.hidden) wake(); };
  document.addEventListener('visibilitychange', back);

  return {
    scene, camera, renderer, still, wake,
    /**
     * model.view: { az, pol, at, size: () => [w, h], range: [lowest, highest pol], light: half-width of the shadowed area }
     * model.labels: [{ text or () => text, at: () => [x, y, z] or null, below }]
     * model.update(dt, time): move things, return true while anything is still moving
     */
    async start(m) {
      view = { at: [0, 0, 0], range: [0.05, 1.5], light: 5, ...m.view }; view.pol = view.range;
      Object.assign(home, { az: m.view.az, pol: m.view.pol }); Object.assign(now, home); Object.assign(want, home);
      reach = view.size();
      const l = view.light; Object.assign(key.shadow.camera, { left: -l, right: l, top: l, bottom: -l, near: 1, far: 30 }); key.shadow.camera.updateProjectionMatrix();
      tags = (m.labels ?? []).map((t) => { const el = document.createElement('span'); el.className = `s3-tag${t.below ? ' below' : ''}`; host.append(el); return { ...t, el }; });
      scene.add(m.group);
      resize();
      model = m;
      m.update?.(1e3, 0);
      await renderer.compileAsync(scene, camera);
      wake();
    },
    reset() { want.az = home.az + Math.round((now.az - home.az) / (Math.PI * 2)) * Math.PI * 2; want.pol = home.pol; wake(); },
    look(az, pol) { want.az = az; want.pol = pol; wake(); },
    dispose() { cancelAnimationFrame(raf); model = null; size.disconnect(); seen.disconnect(); document.removeEventListener('visibilitychange', back); renderer.dispose(); host.replaceChildren(); },
  };
}
