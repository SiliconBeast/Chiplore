// "Your chip" in 3D: a die in an open ceramic package, the kind first silicon comes back in. Blocks are lowered onto
// the floorplan, a finished region gets its wires and bond wires, and the name is written in the top metal.
// Runs on the lesson figures' stage (src/lib/figures3d/stage.js). 1 unit = 1 unit of plan.js.
import { BufferAttribute, CanvasTexture, Color, Group, InstancedMesh, BoxGeometry, Matrix4, PlaneGeometry, Plane, Raycaster, RepeatWrapping, SRGBColorSpace, Vector2, Vector3 } from 'three';
import { C, block, boxes, gold, join, material, mesh, ribbon, sheen, steel, tube } from '../dive/kit.js';
import { Nets } from '../dive/nets.js';
import { eye, fit } from '../figures3d/orbit.js';
import { DIE, PADS, padAt } from './plan.js';
import { TINTS, letterAt, letters, scribed, tile } from './paint.js';

const FALL = 0.62, EVERY = 0.16, LIFT = 2.6, HEIGHT = { memory: 0.07, math: 0.1, logic: 0.085 }, WIRE = 0.15;
const out = (t) => 1 - (1 - t) ** 3;

/** A block of circuits: its pattern on top, dark sides, softened edges. The pattern lines up across the whole die. */
function chunk([x, z, w, d], h) {
  const g = block(w, h, d, x + w / 2, 0, z + d / 2, 0.014), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { uv.setXY(i, p.getX(i), -p.getZ(i)); col.fill(n.getY(i) > 0.4 ? 1 : 0.35, i * 3, i * 3 + 3); }
  g.setAttribute('color', new BufferAttribute(col, 3));
  return g;
}

export async function build(stage, plan) {
  await document.fonts.load('700 19px "Geist Variable"').catch(() => {});
  const group = new Group(), nets = new Nets(plan.map((r) => r.id), 4);

  /* ---------- the package ---------- */
  const ceramic = material({ color: '#2A2A2F', roughness: 0.72, grain: ['ceramic', { size: 1.1, bump: 1.4, shade: 0.45 }] }), lid = 4.2, ledge = 3.96, well = 3.16;
  const frame = (o, i, y0, y1) => [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([sx, sz]) => { const m = (o + i) / 2, t = o - i; return sx ? [t, y1 - y0, 2 * o, sx * m, y0, 0] : [2 * i, y1 - y0, t, 0, y0, sz * m]; });
  group.add(mesh(block(2 * lid, 0.3, 2 * lid, 0, -0.78, 0, 0.08), ceramic));
  group.add(boxes(frame(lid - 0.01, ledge, -0.5, 0.16), ceramic), boxes(frame(ledge + 0.01, well, -0.5, -0.12), material({ color: '#222227', roughness: 0.78, grain: ['ceramic', { size: 1.1, bump: 1.4, shade: 0.45 }] })));
  group.add(mesh(block(2 * well, 0.05, 2 * well, 0, -0.45, 0, 0.01), gold({ color: '#C79A4A', roughness: 0.42, grain: ['plated', { size: 1.4 }] })));
  const fingers = [], lands = [];
  for (let s = 0; s < 4; s++) for (let i = 0; i < PADS; i++) {
    const [x, z] = padAt(s, i), side = s % 2, k = 3.58 / 2.76, along = (side ? z : x) * 1.26, far = (side ? x : z) * k;
    lands.push(side ? [far * 0.97, along] : [along, far * 0.97]);
    fingers.push(side ? [0.56, 0.03, 0.12, far, -0.12, along] : [0.12, 0.03, 0.56, along, -0.12, far]);
  }
  group.add(boxes(fingers, gold({ color: '#D9A94E', roughness: 0.36, grain: ['plated', { size: 0.8 }] })));

  /* ---------- the bare die ---------- */
  group.add(mesh(block(DIE, 0.4, DIE, 0, -0.402, 0, 0.02), sheen(material({ color: '#4A5560', metalness: 0.55, roughness: 0.28 }), 0.05)));
  const map = new CanvasTexture(scribed(plan, 2048)); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  group.add(mesh(new PlaneGeometry(DIE - 0.04, DIE - 0.04).rotateX(-Math.PI / 2).translate(0, 0.001, 0), sheen(material({ map, metalness: 0.35, roughness: 0.36 }), 0.06), { cast: false }));
  const e = 2.94; group.add(mesh(ribbon([[-e, -e], [e, -e], [e, e], [-e, e], [-e, -e]], 0.03, 0.015, 0), steel({ color: '#A3A6A8' }), { cast: false }));
  const pads = new InstancedMesh(new BoxGeometry(0.2, 0.025, 0.2).translate(0, 0.0125, 0), steel({ color: '#ffffff', roughness: 0.38, grain: ['film', { size: 0.5, bump: 0.5, shade: 0.2 }] }), 4 * PADS);
  const mx = new Matrix4(), dull = new Color('#6A6E74'), bright = new Color('#A9ADB3');
  for (let s = 0; s < 4; s++) for (let i = 0; i < PADS; i++) { const [x, z] = padAt(s, i); pads.setMatrixAt(s * PADS + i, mx.makeTranslation(x, 0, z)); pads.setColorAt(s * PADS + i, dull); }
  pads.receiveShadow = true; group.add(pads);

  /* ---------- blocks ---------- */
  const skins = new Map();
  const skin = (look, tint) => {
    const k = look + tint;
    if (!skins.has(k)) { const t = new CanvasTexture(tile(look)); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 8; skins.set(k, sheen(material({ map: t, color: tint, vertexColors: true, metalness: 0.35, roughness: 0.4, grain: ['polished', { size: 1.2, bump: 0.3 }] }), 0.1)); }
    return skins.get(k);
  };
  const parts = new Map();
  plan.forEach((r, i) => r.blocks.forEach((b) => { const m = mesh(chunk(b.rect, HEIGHT[b.look]), skin(b.look, TINTS[i % TINTS.length])); m.visible = false; group.add(m); parts.set(b.id, { m, region: r, on: false, from: 0, down: false }); }));

  /* ---------- wires: over the top to the pads, then across to the package ---------- */
  const lead = steel({ color: '#8F959D', roughness: 0.36 }, { nets }), stud = steel({ color: '#8F959D', roughness: 0.36 }), bond = gold({ roughness: 0.28 });
  const arc = (s, i) => { const [x, z] = padAt(s, i), [X, Z] = lands[s * PADS + i]; return tube(Array.from({ length: 15 }, (_, k) => { const t = k / 14; return [x + (X - x) * t, 0.03 + (-0.12 + 0.03) * t + Math.sin(Math.PI * t ** 0.75) * 0.42, z + (Z - z) * t]; }), 0.018); };
  const looms = new Map(plan.map((r, n) => {
    const g = new Group(); g.visible = false;
    if (r.wires.length) {
      g.add(mesh(join(r.wires.flatMap(({ from, to }) => {
        const back = [to[0] + Math.sign(from[0] - to[0]) * 0.001, to[1] + Math.sign(from[1] - to[1]) * 0.001];
        return [ribbon([back, from], 0.05, 0.022, WIRE, n)];
      })), lead));
      g.add(boxes(r.wires.flatMap(({ from, to }) => [[0.07, WIRE - 0.02, 0.07, from[0], 0.02, from[1]], [0.07, WIRE - 0.06, 0.07, to[0], 0.06, to[1]]]), stud));
      g.add(mesh(join(r.wires.map((w) => arc(w.side, w.pad))), bond));
    }
    group.add(g); return [r.id, g];
  }));
  const power = new Group(); power.visible = false; group.add(power);
  power.add(mesh(join(Array.from({ length: PADS }, (_, i) => arc(2, i)).filter((_, i) => i % 3 !== 1)), bond));

  /* ---------- the name, and the outline round what you picked ---------- */
  let plate = null, ring = null, picked = null;
  const ringMat = material({ color: C.bright, emissive: C.bright, emissiveIntensity: 0.7 });
  function sign(name) {
    if (plate) { group.remove(plate); plate.geometry.dispose(); plate = null; }
    const { cols, on } = letters(name);
    if (on.length) group.add(plate = boxes(on.map((at) => { const [x, z, s] = letterAt(at, cols); return [s, 0.03, s, x + s / 2, 0, z + s / 2]; }), gold({ color: '#F0B548', roughness: 0.38, metalness: 0.7 })));
    stage.wake();
  }

  /* ---------- state ---------- */
  let placed = new Set(), clock = 0, landing = [], beat = 0, liveUntil = 0;
  const complete = (r) => r.blocks.every((b) => parts.get(b.id).down);
  function settle() {
    const live = new Set();
    for (const r of plan) { const ok = complete(r); looms.get(r.id).visible = ok; if (ok) r.wires.forEach((w) => live.add(w.side * PADS + w.pad)); }
    power.visible = [...parts.values()].some((p) => p.down);
    for (let i = 0; i < 4 * PADS; i++) pads.setColorAt(i, live.has(i) || (power.visible && i >= 2 * PADS && i < 3 * PADS) ? bright : dull);
    pads.instanceColor.needsUpdate = true;
  }

  const ray = new Raycaster(), top = new Plane(new Vector3(0, 1, 0), -0.08), hit = new Vector3();
  return {
    group,
    onPick: () => {},
    view: { az: 0.3, pol: 0.68, at: [0, -0.25, 0.3], size: () => [10.3, 8.7], range: [0.02, 1.32], light: 7 },
    labels: [{ text: () => picked?.title ?? '', at: () => picked && [picked.rect[0] + picked.rect[2] / 2, 0.2, picked.rect[1] + picked.rect[3] / 2] }],
    sign,
    /** Put these blocks on the die. Ones in `fresh` are lowered in, one after another; the rest are simply there. */
    set(ids, fresh = new Set()) {
      placed = new Set(ids); landing = [];
      let n = 0;
      const gap = Math.min(EVERY, 5 / Math.max(1, fresh.size));
      for (const r of plan) for (const { id } of r.blocks) {
        const p = parts.get(id); p.on = placed.has(id); p.m.visible = false; p.down = false;
        if (!p.on) continue;
        if (fresh.has(id) && !stage.still) { p.from = clock + 0.5 + n++ * gap; landing.push(p); } else { p.down = p.m.visible = true; p.m.position.y = 0.001; }
      }
      settle(); this.play(landing.length ? 0.5 + n * gap + FALL + 3 : 0); stage.wake();
    },
    pick(id) {
      picked = plan.find((r) => r.id === id) ?? null;
      if (ring) { group.remove(ring); ring.geometry.dispose(); ring = null; }
      if (picked) { const [x, z, w, d] = picked.rect; group.add(ring = mesh(ribbon([[x + w / 2, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z], [x + w / 2 + 0.001, z]], 0.035, 0.02, 0.125), ringMat, { cast: false })); if (complete(picked)) this.play(3); }
      stage.wake();
    },
    /** Anything still on its way down lands now. */
    settle() { for (const p of landing) { p.on = p.down = p.m.visible = true; p.m.position.y = 0.001; } landing = []; settle(); stage.wake(); },
    /** Run some traffic over the wires for a few seconds. */
    play(seconds) { if (!stage.still) { liveUntil = Math.max(liveUntil, clock + seconds); stage.wake(seconds); } },
    click({ x, y }) {
      ray.setFromCamera(new Vector2(x, y), stage.camera);
      if (!ray.ray.intersectPlane(top, hit)) return;
      this.onPick(plan.find(({ rect: [a, b, w, d] }) => hit.x > a && hit.x < a + w && hit.z > b && hit.z < b + d)?.id ?? null);
    },
    update(dt) {
      clock += Math.min(dt, 0.1); nets.now.value = clock;
      let moved = false;
      for (const p of landing) {
        const t = (clock - p.from) / FALL;
        if (t < 0) continue;
        p.m.visible = true; p.m.position.y = 0.001 + (1 - out(Math.min(1, t))) * LIFT;
        if (t >= 1 && !p.down) { p.down = moved = true; }
      }
      if (moved) { landing = landing.filter((p) => !p.down); settle(); }
      if (clock < liveUntil && clock > beat) { beat = clock + 0.45; plan.forEach((r, i) => { if (looms.get(r.id).visible && Math.random() < (picked === r ? 0.9 : 0.35)) nets.set(i, 1 - nets.state[i].after, clock); }); }
      nets.state.forEach((s, i) => nets.uniform.value[i].set(s.before, s.after, s.at));
      return landing.length > 0 || clock < liveUntil + 1;
    },
    /** A still of the chip on a canvas of its own, for the poster. Leaves the page's view as it was. */
    shoot(w, h) {
      const { renderer, camera, scene } = stage, ratio = renderer.getPixelRatio(), size = renderer.getSize(new Vector2()), aspect = camera.aspect, hidden = ring?.visible;
      if (ring) ring.visible = false;
      renderer.setPixelRatio(1); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      const at = [0, -0.1, 0.12];
      camera.position.set(...eye({ az: 0.3, pol: 0.6 }, fit([9.4, 8.7], camera.fov, camera.aspect), at)); camera.lookAt(...at); camera.updateMatrixWorld();
      renderer.render(scene, camera);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(renderer.domElement, 0, 0);
      if (ring) ring.visible = hidden;
      renderer.setPixelRatio(ratio); renderer.setSize(size.x, size.y, false); camera.aspect = aspect; camera.updateProjectionMatrix(); stage.wake();
      return cv;
    },
  };
}
