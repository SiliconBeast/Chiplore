// Levels 4 and 5: one NAND gate. 1 unit = 0.4 µm. Drawn after a 130 nm standard cell: 1.38 µm wide, 2.72 µm tall, 0.15 µm
// gates. The two PMOS sit side by side between the supply and the output, and the two NMOS in a row between the
// output and ground. At level 5 the front is sliced away through the NMOS pair. Built like the home page's inverter.
import { Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Shape, ShapeGeometry, SphereGeometry } from 'three';
import { C, boxes, join, material, mesh, painted, ribbon } from '../dive/kit.js';
import { clamp, ramp } from '../dive/rig.js';
import { Live, TRAVEL, wire } from './live.js';
import { CUT } from './path.js';

const GATE = 0.575, END = 1.15, DOTS = 18;
/** Where charge runs, as [x, y] in the section: from ground, under both gates, up to the output. */
const PATH = [[-1.15, 0.3], [-1.15, -0.14], [-0.8, -0.15], [-0.72, -0.035], [-0.42, -0.035], [-0.3, -0.13], [0.3, -0.13], [0.42, -0.035], [0.72, -0.035], [0.8, -0.15], [1.15, -0.14], [1.15, 0.9]];
const LEN = PATH.slice(1).map((p, i) => Math.hypot(p[0] - PATH[i][0], p[1] - PATH[i][1])), ALL = LEN.reduce((a, b) => a + b, 0);
function onPath(f) { let s = f * ALL, i = 0; while (i < LEN.length - 1 && s > LEN[i]) s -= LEN[i++]; const k = s / LEN[i]; return [PATH[i][0] + (PATH[i + 1][0] - PATH[i][0]) * k, PATH[i][1] + (PATH[i + 1][1] - PATH[i][1]) * k]; }

export function buildNand(cut) {
  const group = new Group(), live = new Live(3);
  const plain = (color, extra) => material({ color, metalness: 0.35, roughness: 0.42, ...extra }, { cut });
  const lit = (color, extra) => wire({ color, metalness: 0.35, roughness: 0.42, ...extra }, live, { cut });
  /** Wires here are short, so an edge crosses them in a fixed part of a step instead of at a speed. */
  const strip = (pts, w, h, y, net, from = 0, to = 1) => { const g = ribbon(pts, w, h, y, net), n = g.attributes.aNet; let top = 0; for (let i = 0; i < n.count; i++) top = Math.max(top, n.getX(i)); for (let i = 0; i < n.count; i++) n.setX(i, from + (n.getX(i) / top) * (to - from)); return g; };

  group.add(boxes([[3.0, 0.03, 2.2, 0, 0.004, -1.45], [3.0, 0.03, 1.6, 0, 0.004, 1.65]], plain(C.active)));
  group.add(boxes([-GATE, GATE].map((x) => [0.38, 0.05, 5.55, x, 0, -0.03]), plain('#D9FBEA')));
  // Polysilicon: one bar over a PMOS and an NMOS each. The value arrives from the wire above, at the end of its trip.
  const pad = { a: 0.12, b: 0.9 };
  group.add(mesh(join([[-GATE, 0, pad.a], [GATE, 1, pad.b]].flatMap(([x, n, z]) => [strip([[x, z], [x, -2.8]], 0.38, 0.45, 0.05, n, TRAVEL, TRAVEL + 0.12), strip([[x, z], [x, 2.75]], 0.38, 0.45, 0.05, n, TRAVEL, TRAVEL + 0.12), strip([[x - 0.26, z], [x + 0.26, z]], 0.5, 0.449, 0.05, n, TRAVEL - 0.05, TRAVEL)])), lit(C.poly)));
  const plug = (x, z, y = 0.02) => [0.34, 1.1 - y, 0.34, x, y, z];
  group.add(boxes([plug(-END, -2), plug(-END, -1.1), plug(END, -2), plug(END, -1.1), plug(0, -1.9), plug(0, -1.0), plug(-END, CUT), plug(END, CUT), plug(-GATE, pad.a, 0.5), plug(GATE, pad.b, 0.5)], plain('#C3CAD6')));
  group.add(boxes([[3.45, 0.32, 1.24, 0, 1.095, -3.4], [3.45, 0.32, 1.24, 0, 1.095, 3.4], [0.44, 0.3, 2.0, -END, 1.1, -1.9], [0.44, 0.3, 2.0, END, 1.1, -1.9], [0.44, 0.3, 1.6, -END, 1.1, 2.1]], plain(C.metal1)));
  // The output joins the middle of the PMOS pair to the end of the NMOS pair.
  const Y = 0.3, metal = lit(C.metal1);
  group.add(mesh(join([strip([[END, CUT + 0.25], [END, -0.65], [0, -0.65], [0, -2.1]], 0.44, Y, 1.1, 2, 0, 0.45), strip([[-GATE - 0.2, pad.a], [-GATE + 0.2, pad.a]], 0.44, Y, 1.1, 0, TRAVEL - 0.1, TRAVEL - 0.05), strip([[GATE - 0.2, pad.b], [GATE + 0.12, pad.b]], 0.44, Y, 1.1, 1, TRAVEL - 0.1, TRAVEL - 0.05)]), metal));

  /* ---------- the face of the cut ---------- */
  const face = new Group();
  face.add(new Mesh(new PlaneGeometry(240, 40).translate(0, -20, 0), material({
    color: '#000000', emissive: '#ffffff', emissiveMap: painted(8, 512, (g, w, h) => { const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#22303F'); f.addColorStop(0.12, '#18222E'); f.addColorStop(0.45, C.bg); f.addColorStop(1, C.bg); g.fillStyle = f; g.fillRect(0, 0, w, h); }),
  })));
  const section = new Group();
  const flat = (shape, color, z) => { const m = new Mesh(new ShapeGeometry(shape, 12), new MeshBasicMaterial({ color, toneMapped: false })); m.position.z = z; section.add(m); return m; };
  const well = (a, b, d) => { const s = new Shape(), q = Math.min(0.3, (b - a) / 2.2); s.moveTo(a, 0).lineTo(a, -d + q).quadraticCurveTo(a, -d, a + q, -d).lineTo(b - q, -d).quadraticCurveTo(b, -d, b, -d + q).lineTo(b, 0).closePath(); return s; };
  const slab = (a, b, y0, y1) => new Shape().moveTo(a, y0).lineTo(b, y0).lineTo(b, y1).lineTo(a, y1).closePath();
  for (const s of [-1, 1]) flat(s < 0 ? slab(-2.3, -1.5, -0.72, 0) : slab(1.5, 2.3, -0.72, 0), '#30415A', 0.004);
  const middle = flat(well(-0.41, 0.41, 0.5), C.active, 0.006); flat(well(-1.5, -0.74, 0.5), C.active, 0.006); const drain = flat(well(0.74, 1.5, 0.5), C.active, 0.006);
  const gates = [-GATE, GATE].map((x) => { flat(slab(x - 0.19, x + 0.19, 0, 0.05), '#D9FBEA', 0.01); return flat(slab(x - 0.19, x + 0.19, 0.05, 0.5), C.poly, 0.01); });
  for (const x of [-END, END]) flat(slab(x - 0.17, x + 0.17, 0.02, 1.1), '#98A2B1', 0.01);
  flat(slab(-END - 0.22, -END + 0.22, 1.1, 1.4), '#7F97D6', 0.01);
  const top = flat(slab(END - 0.22, END + 0.22, 1.1, 1.4), '#7F97D6', 0.01);
  const channels = [-GATE, GATE].map((x) => { const m = flat(slab(x - 0.18, x + 0.18, -0.07, 0), C.bright, 0.008); m.material.transparent = true; return m; });
  face.add(section); group.add(face);
  const green = new Color('#2FA874'), pink = new Color('#C9576A'), blue = new Color('#7F97D6'), n = new Color(C.active), charged = new Color('#2F9A6C');

  const electrons = new InstancedMesh(new SphereGeometry(0.055, 12, 8), new MeshBasicMaterial({ color: '#F2FFF9', toneMapped: false }), DOTS);
  electrons.frustumCulled = false; group.add(electrons);
  const holes = new InstancedMesh(new SphereGeometry(0.06, 12, 8), new MeshBasicMaterial({ color: '#FFD58A', toneMapped: false }), DOTS);
  holes.frustumCulled = false; group.add(holes);
  const mx = new Matrix4();
  /** A stream of dots, worked out from how far through the switch we are, so it runs backwards too. */
  const stream = (m, f, at) => {
    m.visible = f > 0 && f < 1;
    if (!m.visible) return;
    for (let i = 0; i < DOTS; i++) { const q = f * 1.9 - (i / DOTS) * 0.9, s = clamp(Math.min(q * 9, (1 - q) * 9)); mx.makeScale(s, s, s).setPosition(...at(clamp(q), i)); m.setMatrixAt(i, mx); }
    m.instanceMatrix.needsUpdate = true;
  };

  let nets = [0, 0, 0];
  return {
    group, live,
    labels: [
      { level: 4, text: 'A', key: 0, at: [-GATE, 1.4, 0.12] }, { level: 4, text: 'B', key: 1, at: [GATE, 1.4, 0.9] }, { level: 4, text: 'Out', key: 2, at: [END, 1.4, -0.65] }, { level: 4, text: 'Supply', at: [-1.3, 1.42, -3.4] }, { level: 4, text: 'Ground', at: [-1.3, 1.42, 3.4] },
      { level: 5, text: 'Ground', at: [-END, 1.4, CUT] }, { level: 5, text: 'A', key: 0, at: [-GATE, 0.5, CUT] }, { level: 5, text: 'B', key: 1, at: [GATE, 0.5, CUT] }, { level: 5, text: 'Out', key: 2, at: [END, 1.4, CUT] },
      { level: 5, text: 'Channel', at: [-GATE, -0.07, CUT], below: true, when: () => channels[0].material.opacity > 0.5 }, { level: 5, text: 'Silicon', at: [1.9, -0.8, CUT], below: true },
    ],
    aim(a, b, y) { nets = [a, b, y]; },
    /** The gate's inputs and output as they stand at its own terminals. */
    state(trace, t) { return [trace.at(nets[0], t - TRAVEL), trace.at(nets[1], t - TRAVEL), trace.at(nets[2], t)]; },
    update(trace, t, z, place) {
      live.follow(trace, nets, t);
      const f = ramp(z, 4.1, 4.85), at = f <= 0 ? 400 : CUT + (1 - f) * 12;
      cut.plane.normal.set(0, 0, -1); cut.plane.constant = place.z + at * place.s;
      cut.glow.value = f > 0 && f < 1 ? Math.min(1, Math.sin(f * Math.PI) * 4) : 0;
      face.visible = f > 0; face.position.z = at; section.visible = at < 2.4;
      const N0 = nets.slice(0, 2).map((net) => { const v = trace.at(net, t - TRAVEL), age = t - TRAVEL - trace.last(net, t - TRAVEL), k = ramp(age, 0, 0.1); return v ? k : 1 - k; });
      N0.forEach((k, i) => { channels[i].material.opacity = 0.95 * k; gates[i].material.color.copy(pink).lerp(green, k); });
      const y = trace.at(nets[2], t), age = t - trace.last(nets[2], t), k = ramp(age, 0, 0.7), hi = y ? k : 1 - k;
      top.material.color.copy(blue).lerp(green, hi); drain.material.color.copy(n).lerp(charged, hi); middle.material.color.copy(n).lerp(charged, hi * N0[1]);
      // Charge moves only while the output is on its way to its new value.
      const show = z > 3.9;
      stream(electrons, show && !y ? age / 0.95 : 0, (q) => { const [px, py] = onPath(q); return [px, py, at < 5 ? at + 0.07 : CUT]; });
      const open = N0[0] < 0.5 ? -1 : 1;
      stream(holes, show && y ? age / 0.95 : 0, (q, i) => [open * (END - q * END), 0.09, -1.45 + ((i * 7) % 5 - 2) * 0.33]);
      electrons.visible &&= at < 5;
    },
  };
}
