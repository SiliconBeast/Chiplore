// Level 4: one inverter. 1 unit = 0.4 µm. Drawn after a 130 nm standard cell: 1.38 µm wide, 2.72 µm tall,
// a 0.15 µm gate, a 1 µm PMOS and a 0.65 µm NMOS. On arrival the front is sliced away through the NMOS, so
// you look at the textbook cross-section: source, gate, drain, and the channel that forms between them.
import { Group, InstancedMesh, Matrix4, MeshBasicMaterial, SphereGeometry } from 'three';
import { Nets } from './nets.js';
import { ramp } from './rig.js';
import { LAYER, boxes, join, material, mesh, ribbon } from './kit.js';
import { buildSection } from './section.js';

const CUT = 1.66;                          // through the middle of the NMOS
const DOTS = 16, FLOW = 1.5;               // seconds of current per switch
/** Where charge runs, as [x, y] in the section: up from the source, through the channel, to the drain. */
const PATH = [[-0.72, -0.12], [-0.34, -0.09], [-0.19, -0.035], [0.19, -0.035], [0.34, -0.09], [0.72, -0.12]];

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
  const film = (color, extra, look) => material({ color, metalness: 0.2, roughness: 0.5, grain: ['film', { size: 0.9, bump: 0.5, shade: 0.3 }], ...look }, { cut, ...extra });
  const metal = (color, extra) => film(color, extra, { metalness: 0.7, roughness: 0.4, grain: ['film', { size: 1.8, bump: 0.35, shade: 0.18 }] });

  // In the ground: source and drain of both transistors.
  const sd = (x, z, d) => [0.93, 0.03, d, x, 0.004, z];
  group.add(boxes([sd(-0.64, -1.45, 2.2), sd(0.64, -1.45, 2.2), sd(-0.64, 1.65, 1.6), sd(0.64, 1.65, 1.6)], film(LAYER.active, {}, { grain: ['polished', { size: 2 }] })));
  // Gate: spacers down its sides, a sliver of oxide, then poly across both transistors, with a pad for its contact.
  group.add(boxes([[0.38, 0.05, 5.55, 0, 0.0, -0.03]], film('#E8F4F1')));
  group.add(boxes([-1, 1].flatMap((s) => [[0.07, 0.42, 5.5, s * 0.225, 0.02, -0.03], [0.06, 0.24, 5.5, s * 0.285, 0.02, -0.03]]), film(LAYER.spacer, {}, { metalness: 0, grain: ['polished', { size: 2 }] })));
  const poly = film(LAYER.poly, { nets });
  group.add(mesh(join([ribbon([[0, 0.25], [0, -2.8]], 0.38, 0.45, 0.05, 0), ribbon([[0, 0.25], [0, 2.75]], 0.38, 0.45, 0.05, 0), ribbon([[-0.95, 0.25], [-0.15, 0.25]], 0.5, 0.449, 0.05, 0)]), poly));
  // Tungsten plugs up to the first metal.
  const plug = (x, z, y = 0.02) => [0.4, 1.1 - y, 0.4, x, y, z];
  group.add(boxes([plug(-0.7, -2.0), plug(-0.7, -1.1), plug(0.7, -2.0), plug(0.7, -1.1), plug(-0.7, 1.66), plug(0.7, 1.66), plug(-0.7, 0.25, 0.5)], metal(LAYER.plug)));
  // Metal: supply and ground rails with their straps, the input, the output.
  group.add(boxes([[3.45, 0.32, 1.24, 0, 1.095, -3.4], [3.45, 0.32, 1.24, 0, 1.095, 3.4], [0.46, 0.3, 1.94, -0.7, 1.1, -1.82], [0.46, 0.3, 1.5, -0.7, 1.1, 2.15]], metal(LAYER.metal1)));
  group.add(mesh(join([ribbon([[-1.72, 0.25], [-0.47, 0.25]], 0.46, 0.3, 1.1, 0), ribbon([[0.7, -2.25], [0.7, 0.25], [1.72, 0.25]], 0.46, 0.3, 1.1, 1), ribbon([[0.7, 0.25], [0.7, 1.95]], 0.459, 0.299, 1.1, 1)]), metal(LAYER.metal1, { nets })));

  const { face, section, gates: [gate], channels: [channel], wires: [, drain] } = buildSection({
    gates: [0], doped: [[-1.1, -0.17], [0.17, 1.1]], trench: [[-2.3, -1.1], [1.1, 2.3]], plugs: [[-0.7, 0.2], [0.7, 0.2]], wires: [[-0.7, 0.23], [0.7, 0.23]],
  });
  drain.opacity = 0.85;                      // the output starts at 1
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
      { text: 'Channel', at: [0, -0.05, 1.7], below: true, when: () => channel.opacity > 0.5 }, { text: 'Glass trench', at: [1.75, -0.78, 1.7], below: true },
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
      channel.opacity += ((a ? 0.95 : 0) - channel.opacity) * 0.15;
      gate.opacity += ((a ? 0.85 : 0) - gate.opacity) * 0.25;
      drain.opacity += ((nets.get('y') ? 0.85 : 0) - drain.opacity) * 0.25;
      const show = z > 3.7;
      run(electrons, since, (q) => { const [x, y] = onPath(q); return [x, y, at + 0.07]; }, a === 1 && show);
      run(holes, since, (q, i) => [-0.75 + q * 1.5, 0.05, -1.45 + ((i * 7) % 5 - 2) * 0.33], a === 0 && show && since < 90);
    },
  };
  return dive;
}
