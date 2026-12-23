// Level 4: one inverter. 1 unit = 0.4 µm. Drawn after a 130 nm standard cell: 1.38 µm wide, 2.72 µm tall,
// a 0.15 µm gate, a 1 µm PMOS and a 0.65 µm NMOS. On arrival the front is sliced away through the NMOS, so
// you look at the textbook cross-section: source, gate, drain, and the channel that forms between them.
import { Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Shape, ShapeGeometry, SphereGeometry } from 'three';
import { Nets } from './nets.js';
import { ramp } from './rig.js';
import { C, boxes, join, material, mesh, painted, ribbon } from './kit.js';

const CUT = 1.66;                          // through the middle of the NMOS
const DOTS = 16, FLOW = 1.5;               // seconds of current per switch
/** Where charge runs, as [x, y] in the section: up from the source, through the channel, to the drain. */
const PATH = [[-0.72, -0.12], [-0.3, -0.13], [-0.17, -0.035], [0.17, -0.035], [0.3, -0.13], [0.72, -0.12]];

function onPath(f) {
  const seg = PATH.slice(1).map((p, i) => Math.hypot(p[0] - PATH[i][0], p[1] - PATH[i][1]));
  let s = f * seg.reduce((a, b) => a + b, 0), i = 0;
  while (i < seg.length - 1 && s > seg[i]) s -= seg[i++];
  const k = s / seg[i];
  return [PATH[i][0] + (PATH[i + 1][0] - PATH[i][0]) * k, PATH[i][1] + (PATH[i + 1][1] - PATH[i][1]) * k];
}

export function buildInverter(cut) {
  const group = new Group();
  const nets = new Nets(['a', 'y'], 9);
  nets.set('y', 1, -100);
  const metal = (color, extra) => material({ color, metalness: 0.35, roughness: 0.42 }, { cut, ...extra });

  // In the ground: source and drain of both transistors.
  const sd = (x, z, d) => [0.93, 0.03, d, x, 0.004, z];
  group.add(boxes([sd(-0.64, -1.45, 2.2), sd(0.64, -1.45, 2.2), sd(-0.64, 1.65, 1.6), sd(0.64, 1.65, 1.6)], metal(C.active)));
  // Gate: a sliver of oxide, then poly across both transistors, with a pad for its contact.
  group.add(boxes([[0.38, 0.05, 5.55, 0, 0.0, -0.03]], metal('#D9FBEA')));
  const poly = metal(C.poly, { nets });
  group.add(mesh(join([ribbon([[0, 0.25], [0, -2.8]], 0.38, 0.45, 0.05, 0), ribbon([[0, 0.25], [0, 2.75]], 0.38, 0.45, 0.05, 0), ribbon([[-0.95, 0.25], [-0.15, 0.25]], 0.5, 0.449, 0.05, 0)]), poly));
  // Tungsten plugs up to the first metal.
  const plug = (x, z, y = 0.02) => [0.4, 1.1 - y, 0.4, x, y, z];
  group.add(boxes([plug(-0.7, -2.0), plug(-0.7, -1.1), plug(0.7, -2.0), plug(0.7, -1.1), plug(-0.7, 1.66), plug(0.7, 1.66), plug(-0.7, 0.25, 0.5)], metal('#C3CAD6')));
  // Metal: supply and ground rails with their straps, the input, the output.
  group.add(boxes([[3.45, 0.32, 1.24, 0, 1.095, -3.4], [3.45, 0.32, 1.24, 0, 1.095, 3.4], [0.46, 0.3, 1.94, -0.7, 1.1, -1.82], [0.46, 0.3, 1.5, -0.7, 1.1, 2.15]], metal(C.metal1)));
  group.add(mesh(join([ribbon([[-1.72, 0.25], [-0.47, 0.25]], 0.46, 0.3, 1.1, 0), ribbon([[0.7, -2.25], [0.7, 0.25], [1.72, 0.25]], 0.46, 0.3, 1.1, 1), ribbon([[0.7, 0.25], [0.7, 1.95]], 0.459, 0.299, 1.1, 1)]), metal(C.metal1, { nets })));

  // The face of the cut: silicon, with the section drawn on it.
  const face = new Group();
  const wall = new Mesh(new PlaneGeometry(240, 40).translate(0, -20, 0), material({
    color: '#000000', emissive: '#ffffff', emissiveMap: painted(8, 512, (g, w, h) => { const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#22303F'); f.addColorStop(0.12, '#18222E'); f.addColorStop(0.45, C.bg); f.addColorStop(1, C.bg); g.fillStyle = f; g.fillRect(0, 0, w, h); }),
  }));
  face.add(wall);
  const section = new Group();
  const flatShape = (pts, color, z) => { const m = new Mesh(new ShapeGeometry(pts, 12), new MeshBasicMaterial({ color, toneMapped: false })); m.position.z = z; section.add(m); return m; };
  const well = (a, b, depth) => { const s = new Shape(), q = 0.3; s.moveTo(a, 0).lineTo(a, -depth + q).quadraticCurveTo(a, -depth, a + q, -depth).lineTo(b - q, -depth).quadraticCurveTo(b, -depth, b, -depth + q).lineTo(b, 0).closePath(); return s; };
  const slab = (a, b, y0, y1) => new Shape().moveTo(a, y0).lineTo(b, y0).lineTo(b, y1).lineTo(a, y1).closePath();
  for (const s of [-1, 1]) flatShape(slab(...(s < 0 ? [-2.3, -1.1] : [1.1, 2.3]), -0.72, 0), '#30415A', 0.004);  // trench oxide between neighbours
  flatShape(well(-1.1, -0.16, 0.5), C.active, 0.006);
  flatShape(well(0.16, 1.1, 0.5), C.active, 0.006);
  // Above the ground: oxide, gate, plugs and metal, cut through like everything else.
  flatShape(slab(-0.19, 0.19, 0, 0.05), '#D9FBEA', 0.01);
  const gate = flatShape(slab(-0.19, 0.19, 0.05, 0.5), C.poly, 0.01);
  for (const x of [-0.7, 0.7]) flatShape(slab(x - 0.2, x + 0.2, 0.02, 1.1), '#98A2B1', 0.01);
  flatShape(slab(-0.93, -0.47, 1.1, 1.4), '#7F97D6', 0.01);
  const drain = flatShape(slab(0.47, 0.93, 1.1, 1.4), '#2FA874', 0.01); // the output starts at 1
  const lit = new Color('#2FA874'), tint = { gate: new Color('#C9576A'), drain: new Color('#7F97D6') };
  const channel = flatShape(slab(-0.18, 0.18, -0.07, 0), C.bright, 0.008);
  channel.material.transparent = true; channel.material.opacity = 0;
  face.add(section);
  group.add(face);

  // Charge. It moves only while the output is changing, which is the whole point of CMOS.
  const dots = (color) => { const m = new InstancedMesh(new SphereGeometry(0.06, 12, 8), new MeshBasicMaterial({ color, toneMapped: false }), DOTS); m.frustumCulled = false; group.add(m); return m; };
  const electrons = dots('#F2FFF9'), holes = dots('#FFD58A');
  const mx = new Matrix4();
  const run = (m, since, at, on) => {
    const live = on && since > 0 && since < FLOW + 0.5;
    m.visible = live;
    if (!live) return;
    for (let i = 0; i < DOTS; i++) {
      const born = (i / DOTS) * FLOW * 0.75, f = (since - born) / 0.75;
      const s = f <= 0 || f >= 1 ? 0 : Math.min(1, f * 8, (1 - f) * 8);
      mx.makeScale(s, s, s).setPosition(...at(Math.min(1, Math.max(0, f)), i));
      m.setMatrixAt(i, mx);
    }
    m.instanceMatrix.needsUpdate = true;
  };

  let due = null;
  const dive = {
    group, nets,
    labels: [
      { text: 'In', key: 'a', at: [-1.72, 1.4, 0.25] }, { text: 'Out', key: 'y', at: [1.72, 1.4, 0.25] },
      { text: 'Supply', at: [0.9, 1.4, -3.4] }, { text: 'Gate', at: [0, 0.5, 1.6] },
      { text: 'Source', at: [-0.85, -0.42, 1.7], below: true }, { text: 'Drain', at: [0.85, -0.42, 1.7], below: true }, { text: 'PMOS', key: 'p', at: [0, 0.5, -2.7] },
    ],
    /** Set the input. The output follows once the gate has charged, as an inverter's does. */
    input(v, now) { if (nets.set('a', v, now)) due = { at: now + 0.3, v: 1 - v }; },
    update(now, z, place) {
      if (due && now >= due.at) { nets.set('y', due.v, due.at); due = null; }
      const f = ramp(z, 3.3, 3.92);
      const at = f <= 0 ? 400 : CUT + (1 - f) * 34;
      cut.plane.normal.set(0, 0, -1); cut.plane.constant = place.z + at * place.s;
      cut.glow.value = f > 0 && f < 1 ? Math.min(1, Math.sin(f * Math.PI) * 4) : 0;
      face.visible = f > 0; face.position.z = at; section.visible = at < 2.4;
      const a = nets.get('a'), since = now - nets.state[0].at - 0.3;
      channel.material.opacity += ((a ? 0.95 : 0) - channel.material.opacity) * 0.15;
      gate.material.color.lerp(a ? lit : tint.gate, 0.25);
      drain.material.color.lerp(nets.get('y') ? lit : tint.drain, 0.25);
      const show = z > 3.7;
      run(electrons, since, (q) => { const [x, y] = onPath(q); return [x, y, at + 0.07]; }, a === 1 && show);
      run(holes, since, (q, i) => [-0.75 + q * 1.5, 0.09, -1.45 + ((i * 7) % 5 - 2) * 0.33], a === 0 && show && since < 90);
    },
  };
  return dive;
}
