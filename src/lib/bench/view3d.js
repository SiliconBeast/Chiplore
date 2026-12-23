// The bench in 3D: the board, everything soldered to it, and the camera. It draws what the circuit says and answers
// "what's under this point"; the page does the rest. flat.js has the same methods for browsers without a GPU.
import {
  CanvasTexture, CatmullRomCurve3, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Plane, PlaneGeometry, Raycaster, Scene, ShadowMaterial, SRGBColorSpace, TorusGeometry,
  TubeGeometry, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { W, H } from './circuit.js';
import { C, copper, loft, materials, now, rod, slab, solid, SPEED, studio, trace, turned } from './looks.js';
import { kinds, spread } from './models.js';
import { paintBoard, PX } from './silk.js';
import { chipShape, PARTS, TRAY } from './parts.js';

const FOV = 26, TILT = 0.62, NEAR = 26, FAR = 170;
const wx = (x) => x - W / 2 + 0.5, wz = (y) => y - H / 2 + 0.5;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
/** What makes a part need rebuilding: the things that are printed or moulded into it. */
const look = (p, d) => `${p.hue}|${p.hz}|${p.top}|${d.size}|${JSON.stringify(d.in)}|${JSON.stringify(d.out)}`;

export function createView({ canvas, circuit, calm, onLost }) {
  const gl = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  gl.toneMapping = NeutralToneMapping; gl.shadowMap.enabled = true; gl.shadowMap.type = PCFShadowMap; gl.shadowMap.autoUpdate = false;
  const scene = new Scene(), cam = new PerspectiveCamera(FOV, 1, 5, 400), M = materials(), make = kinds(M);
  scene.environment = studio(gl); scene.environmentIntensity = 0.72;
  const key = new DirectionalLight('#FFF6E8', 2.3); key.position.set(-16, 30, -13); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.025; key.shadow.radius = 5;
  Object.assign(key.shadow.camera, { left: -34, right: 34, top: 27, bottom: -27, near: 1, far: 90 });
  scene.add(key, new HemisphereLight('#C6D8FF', '#2C4A44', 0.45));
  let ratio = Math.min(2, devicePixelRatio || 1), dirty = true, gone = false, shade = true; // shade: something that casts a shadow moved
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!gone) onLost?.(); }, { once: true });

  /* ---------- the board itself ---------- */
  const art = document.createElement('canvas'); art.width = W * PX; art.height = H * PX;
  const print = new CanvasTexture(art); print.colorSpace = SRGBColorSpace; print.anisotropy = gl.capabilities.getMaxAnisotropy();
  const mask = new MeshPhysicalMaterial({ map: print, roughness: 0.62, clearcoat: 0.22, clearcoatRoughness: 0.28, envMapIntensity: 0.6, specularIntensity: 0.45 });
  {
    const T = 0.62, edge = loft(W, H, 1.3, [[-T, 0], [-0.04, 0], [0, 0.04]]);
    const core = solid(edge, M.fr4); core.position.y = -0.012; scene.add(core);
    for (const y of [-0.05, -T + 0.03]) { const foil = solid(loft(W + 0.02, H + 0.02, 1.31, [[0, 0], [0.035, 0]]), new MeshBasicMaterial({ color: '#174A35' }), 0, y, 0); foil.castShadow = false; scene.add(foil); } // the mask, seen edge on
    const holes = [-1, 1].flatMap((a) => [-1, 1].map((b) => [a * (W / 2 - 1.15), b * (H / 2 - 1.15)]));
    const top = loft(W - 0.04, H - 0.04, 1.28, [[0, 0], [0.012, 0]]), pos = top.attributes.position, uv = top.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / W + 0.5, 0.5 - pos.getZ(i) / H);
    const sheet = solid(top, mask); sheet.castShadow = false; scene.add(sheet);
    for (const [x, z] of holes) { // brass standoff, washer, and a cross-head screw
      const turn = (x * 7 + z * 3) % 1.5;
      scene.add(solid(turned([[0, 0.1], [0.94, 0.1], [1.0, 0.05], [0.98, 0]], 40), M.gold, x, 0.012, z), solid(turned([[0, 0.5], [0.35, 0.49], [0.6, 0.4], [0.74, 0.24], [0.77, 0.1]], 40), M.nickel, x, 0.012, z), solid(rod(0.5, 2.2, 6), M.gold, x, -T - 2.2, z));
      for (const r of [0, Math.PI / 2]) { const cut = solid(slab(0.86, 0.06, 0.17, 0.02, 0.01), M.hole, x, 0.465, z); cut.rotation.y = turn + r; cut.castShadow = false; scene.add(cut); }
    }
    const desk = new Mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new ShadowMaterial({ color: '#000000', opacity: 0.5 })); desk.position.y = -T - 2.2; desk.receiveShadow = true; scene.add(desk);
  }
  const silk = () => { paintBoard(art.getContext('2d'), circuit, runs); print.needsUpdate = true; dirty = true; };

  /* ---------- parts ---------- */
  const meshes = new Map();
  /** Free what only this part used. Shapes and materials that other copies share stay. */
  function scrap(o) {
    o.traverse((m) => {
      if (!m.isMesh) return;
      if (!m.userData.shared) m.geometry.dispose();
      if (!m.userData.shared || m.userData.mine) { m.material.map?.dispose(); m.material.dispose(); }
    });
    o.removeFromParent();
  }
  function place(p) { const m = meshes.get(p.id), [w, h] = circuit.def(p).size; if (m) { m.g.position.x = wx(p.x) + w / 2 - 0.5; m.g.position.z = wz(p.y) + h / 2 - 0.5; } dirty = shade = true; }
  function parts(fresh) {
    shade = true;
    const { board } = circuit, here = new Map(board.p.map((p) => [p.id, p]));
    for (const [id, m] of meshes) { const p = here.get(id); if (!p || p.t !== m.t || m.look !== look(p, circuit.def(p))) { scrap(m.g); meshes.delete(id); } }
    for (const p of board.p) {
      if (!meshes.has(p.id)) { const d = circuit.def(p), m = make[p.t](p, d); m.t = p.t; m.look = look(p, d); m.lift = p.id === fresh && !calm ? 3 : 0; m.g.position.y = m.lift; meshes.set(p.id, m); scene.add(m.g); }
      place(p);
    }
  }

  /* ---------- copper ---------- */
  let runs = [], picked = null;
  const vias = new Group(); scene.add(vias);
  const barrel = turned([[0.2, -0.05], [0.24, 0.055], [0.42, 0.055], [0.47, 0]], 28), bore = rod(0.215, 0.02, 24);
  function wires(quick) {
    const old = new Map(runs.map((r) => [r.wire, r]));
    for (const r of runs) for (const m of r.ms) { m.geometry.dispose(); m.material.dispose(); m.removeFromParent(); }
    vias.clear();
    runs = circuit.route().map(({ wire, bits, path }, k) => {
      let len = 0;
      const pts = path.map((q, i) => { if (i) len += Math.hypot(q[0] - path[i - 1][0], q[1] - path[i - 1][1]); return [wx(q[0]), wz(q[1]), len, q[2]]; }), pieces = [[pts[0]]];
      for (let i = 1; i < pts.length; i++) {
        if (pts[i][3] === pts[i - 1][3]) { pieces.at(-1).push(pts[i]); continue; }
        pieces.push([pts[i]]);
        // One hole per wire, side by side across the direction the copper is running.
        const gap = spread(bits), s = bits > 1 ? gap * 0.98 : 1, [ax, az] = pts[i - 2] ?? pts[i - 1], [bx, bz] = pts[i + 1] ?? pts[i], l = Math.hypot(bx - ax, bz - az) || 1;
        for (let j = 0; j < bits; j++) {
          const off = (j - (bits - 1) / 2) * gap, x = pts[i][0] - (bz - az) / l * off, z = pts[i][1] + (bx - ax) / l * off, v = solid(barrel, M.gold, x, 0.02, z), h = solid(bore, M.hole, x, 0.05, z);
          v.scale.set(s, 1, s); h.scale.set(s, 1, s); vias.add(v, h);
        }
      }
      const run = { wire, bits, pts, len, ms: [], v: old.get(wire)?.v ?? circuit.value(wire), t: -9, grow: !old.has(wire) && !calm && !quick ? 0 : 1e4 };
      const straight = (q, i, l) => i && i < l.length - 1 && Math.abs(l[i + 1][0] - q[0] - (q[0] - l[i - 1][0])) + Math.abs(l[i + 1][1] - q[1] - (q[1] - l[i - 1][1])) < 0.01;
      const gap = spread(bits), wide = bits > 1 ? gap * 0.62 : 0.42;
      for (const under of [0, 1]) {
        const mine = pieces.filter((l) => l[0][3] === under && l.length > 1).map((l) => l.filter((q, i) => !straight(q, i, l)));
        if (!mine.length) continue;
        for (let b = 0; b < bits; b++) {
          const mat = copper(under), level = (run.v >> (bits - 1 - b)) & 1;
          mat.u.uA.value = mat.u.uB.value = level; mat.u.uShow.value = run.grow; mat.u.uPick.value = picked === wire ? 1 : 0;
          for (const l of mine) { const m = new Mesh(trace(l, wide, under ? 0.004 : 0.075, 0.014 + k * 0.0006, (b - (bits - 1) / 2) * gap), mat); m.castShadow = m.receiveShadow = !under; m.userData.bit = bits - 1 - b; run.ms.push(m); scene.add(m); }
        }
      }
      return run;
    });
    shade = true; silk();
  }

  /* ---------- rings round pins, and the jumper in your hand ---------- */
  const ringG = new TorusGeometry(0.85, 0.09, 8, 36).rotateX(Math.PI / 2), ringM = new MeshBasicMaterial({ color: C.bright }), rings = [];
  function ring(list) {
    while (rings.length < list.length) { const m = new Mesh(ringG, ringM); rings.push(m); scene.add(m); }
    rings.forEach((m, i) => { m.visible = !!list[i]; if (list[i]) m.position.set(wx(list[i].x), 0.75, wz(list[i].y)); });
    dirty = true;
  }
  let jumper = null;
  const plug = () => solid(loft(0.62, 0.62, 0.08, [[0, 0.04], [0.06, 0], [1.3, 0], [1.36, 0.05]]), M.black);
  const sleeve = new MeshPhysicalMaterial({ color: C.green, roughness: 0.42, clearcoat: 0.4 });
  function hold(from, to) {
    if (jumper) { jumper.traverse((m) => m.geometry?.dispose()); jumper.removeFromParent(); jumper = null; }
    dirty = shade = true;
    if (!from || !to) return;
    const a = new Vector3(wx(from.x), 1.5, wz(from.y)), b = new Vector3(wx(to.x), 1.5, wz(to.y)), h = 2.2 + a.distanceTo(b) * 0.14;
    const line = new CatmullRomCurve3([a, a.clone().lerp(b, 0.12).setY(h * 0.95), a.clone().lerp(b, 0.5).setY(h * 1.15), a.clone().lerp(b, 0.88).setY(h * 0.95), b]);
    jumper = new Group(); jumper.add(solid(new TubeGeometry(line, 48, from.bits > 1 ? 0.3 : 0.17, 12), sleeve));
    for (const e of [a, b]) { const p = plug(); p.position.set(e.x, 0.25, e.z); jumper.add(p); }
    scene.add(jumper);
  }

  /* ---------- camera ---------- */
  const home = { x: 0, z: 0, d: 90, turn: 0, tilt: TILT }, view = { ...home }, want = { ...home };
  let margin = { top: 0, bottom: 0 }, fitted = { ...home };
  function aim(v = view) {
    const r = Math.sin(v.tilt) * v.d;
    cam.position.set(v.x + Math.sin(v.turn) * r, Math.cos(v.tilt) * v.d, v.z + Math.cos(v.turn) * r); cam.lookAt(v.x, 0, v.z); cam.updateMatrixWorld();
  }
  const corner = new Vector3();
  /** Stand back just far enough that the whole board sits between the title and the line under it. */
  function fit(jump) {
    const h = canvas.clientHeight || 1, hi = 1 - 2 * margin.top / h, lo = -1 + 2 * margin.bottom / h, try1 = { ...home };
    let near = 20, far = 400;
    for (let k = 0; k < 24; k++) {
      try1.d = (near + far) / 2; try1.z = 0;
      let box;
      for (let j = 0; j < 4; j++) { // slide until it's centred in the space that's free
        aim(try1); box = [9, -9, 9];
        for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [-0.7, 1.6]) { corner.set(x * (W / 2 + 0.6), y, z * (H / 2 + 0.4)).project(cam); box = [Math.min(box[0], corner.y), Math.max(box[1], corner.y), Math.min(box[2], 1 - Math.abs(corner.x))]; }
        try1.z += ((hi + lo) / 2 - (box[0] + box[1]) / 2) * Math.tan(FOV * Math.PI / 360) * try1.d / Math.cos(try1.tilt);
      }
      if (box[2] < 0.02 || box[1] - box[0] > hi - lo) near = try1.d; else far = try1.d;
    }
    Object.assign(want, try1); fitted = { ...want };
    if (jump || calm) Object.assign(view, want);
    dirty = true;
  }
  let set = false;
  const size = () => { gl.setPixelRatio(ratio); gl.setSize(canvas.clientWidth, canvas.clientHeight, false); };
  function resize(m) {
    margin = m;
    if (!canvas.clientWidth || !canvas.clientHeight) return;
    size(); cam.aspect = canvas.clientWidth / canvas.clientHeight; cam.updateProjectionMatrix();
    const touched = set && ['x', 'z', 'd', 'turn', 'tilt'].some((k) => Math.abs(want[k] - fitted[k]) > 0.01), keep = { ...want };
    fit(true);
    if (touched) { Object.assign(want, keep); Object.assign(view, keep); }
    set = true;
  }
  const ray = new Raycaster(), v2 = new Vector2(), hit = new Vector3(), ground = new Plane(new Vector3(0, 1, 0), 0);
  /** The spot on the board under a point of the screen, in cells, at height y. */
  function at(cx, cy, y = 0) {
    const r = canvas.getBoundingClientRect(); aim();
    v2.set((cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2); ray.setFromCamera(v2, cam); ground.constant = -y;
    if (!ray.ray.intersectPlane(ground, hit)) return { x: -99, y: -99 };
    return { x: hit.x + W / 2, y: hit.z + H / 2 };
  }
  /** Where a spot on the board is on the screen. */
  function screen(x, y, h = 0.4) { aim(); const v = corner.set(x - W / 2, h, y - H / 2).project(cam), r = canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }
  function slide(dx, dy, from) {
    const k = 2 * Math.tan(FOV * Math.PI / 360) * view.d / canvas.clientHeight, a = -dx * k, b = -dy * k / Math.cos(view.tilt), c = Math.cos(view.turn), s = Math.sin(view.turn);
    want.x = view.x = clamp(from.x + a * c + b * s, -W / 2, W / 2); want.z = view.z = clamp(from.z - a * s + b * c, -H, H); dirty = true;
  }
  const turn = (dx, dy, from) => { want.turn = clamp(from.turn - dx * 0.006, -1.1, 1.1); want.tilt = clamp(from.tilt - dy * 0.005, 0.08, 1.2); dirty = true; };
  const zoom = (d) => { want.d = clamp(d, NEAR, FAR); dirty = true; };

  /* ---------- a frame ---------- */
  let slow = 16;
  function frame(ms, dt, dragging) {
    const t = ms / 1000; now.value = t;
    let busy = false;
    for (const p of circuit.board.p) {
      const m = meshes.get(p.id); if (!m) continue;
      const to = dragging === p.id ? 1.6 : 0;
      if (m.lift !== to) { m.lift = calm || Math.abs(m.lift - to) < 0.02 ? to : m.lift + (to - m.lift) * 0.28; m.g.position.y = m.lift; for (const c of m.g.children) if (c.name === 'contact') c.visible = m.lift < 0.4; busy = shade = true; }
      if (m.upd?.(circuit.run(p), p, t)) { busy = true; if (p.t !== 'speaker') shade = true; }
    }
    for (const r of runs) {
      const v = circuit.value(r.wire);
      if (v !== r.v) {
        for (const m of r.ms) { const u = m.material.u, a = (r.v >> m.userData.bit) & 1, b = (v >> m.userData.bit) & 1; if (a !== b) { u.uA.value = calm ? b : a; u.uB.value = b; u.uT.value = t; } }
        r.v = v; r.t = t;
      }
      if (t - r.t < r.len / SPEED + 0.2) busy = true;
      if (r.grow < 1e4) { r.grow += dt * 55; if (r.grow > r.len + 3) r.grow = 1e4; for (const m of r.ms) m.material.u.uShow.value = r.grow; busy = true; }
    }
    for (const k in want) if (view[k] !== want[k]) { view[k] = calm || Math.abs(view[k] - want[k]) < 0.002 ? want[k] : view[k] + (want[k] - view[k]) * 0.22; busy = true; }
    if (!busy && !dirty) return;
    dirty = false; aim(); gl.shadowMap.needsUpdate = shade; shade = false; gl.render(scene, cam);
    // A busy board on a slow GPU gives up sharpness before it gives up smoothness.
    if (dt > 0 && dt < 0.4) slow = slow * 0.9 + dt * 100;
    if (slow > 45 && ratio > 0.8) { slow = 16; ratio = Math.max(0.75, ratio * 0.75); size(); dirty = true; }
  }

  /** Photographs of every part for the tray, taken with the same light. */
  function photos() {
    const w = 240, h = 192, room = new Scene(), lens = new PerspectiveCamera(20, w / h, 1, 200), l = new DirectionalLight('#FFF6E8', 2.2), out = {};
    l.position.set(-9, 11, 2); room.add(l, new HemisphereLight('#C6D8FF', '#2C4A44', 2.4)); room.environment = scene.environment; room.environmentIntensity = 0.6;
    gl.setPixelRatio(1); gl.setSize(w, h, false);
    for (const t of TRAY) {
      const p = { t, v: 9, hz: 2, top: 'yours' }, d = t === 'verilog' ? chipShape([{ name: 'a', direction: 'input', width: 1 }, { name: 'b', direction: 'input', width: 1 }, { name: 'y', direction: 'output', width: 1 }]) : PARTS[t];
      const m = make[t](p, d); m.upd?.({ i: { a: 0, d: t === 'digit' ? 5 : 10 }, o: {} }, p, 0);
      m.g.traverse((o) => { if (o.name === 'halo' || o.name === 'contact') o.visible = false; });
      room.add(m.g);
      const far = Math.max(d.size[0] * 1.25, d.size[1] * 1.5, 5.5) * 2.75;
      lens.position.set(far * 0.3, far * 0.72, far * 0.68); lens.lookAt(0, 0.4, 0); gl.render(room, lens);
      out[t] = canvas.toDataURL(); scrap(m.g);
    }
    size(); dirty = shade = true;
    return out;
  }

  return {
    solid: true, parts, wires, place, silk, ring, hold, resize, at, screen, slide, turn, zoom, frame, photos,
    fit,
    get view() { return { ...want }; },
    get runs() { return runs; },
    pick(wire) { picked = wire; for (const r of runs) for (const m of r.ms) m.material.u.uPick.value = r.wire === wire ? 1 : 0; dirty = true; },
    touch() { dirty = true; },
    dispose() { gone = true; scene.traverse((m) => { m.geometry?.dispose?.(); }); gl.dispose(); },
  };
}
