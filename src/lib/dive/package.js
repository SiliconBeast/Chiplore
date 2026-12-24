// Level 1: the package. 1 unit = 2 mm, so the 12 mm body is 6 units wide. Black plastic around a copper
// frame, with the die (level 2) glued to the paddle and gold wires from the die to the pins.
import { ExtrudeGeometry, Group, Shape, SphereGeometry } from 'three';
import { Nets } from './nets.js';
import { ramp, ratio } from './rig.js';
import { block, gold, join, material, mesh, painted, ribbon, steel, tube } from './kit.js';
import { PADS } from './die.js';

export const BODY = 6, PINS = 12, PITCH = 0.4;
const LEAD_Y = 0.34, DIE_TOP = 0.42;

export function buildPackage(cut) {
  const group = new Group();
  const names = [...Array(4 * PINS)].map((_, i) => `pin${i}`);
  const nets = new Nets(names, 5);
  const k = ratio(2);

  // One lead: a finger inside the plastic, then the gull wing outside it.
  const wing = new Shape();
  const t = 0.07;
  wing.moveTo(2.9, LEAD_Y).lineTo(3.16, LEAD_Y).lineTo(3.3, 0.0).lineTo(3.62, 0.0).lineTo(3.62, t).lineTo(3.35, t).lineTo(3.21, LEAD_Y + t).lineTo(2.9, LEAD_Y + t).closePath();
  const wingGeo = new ExtrudeGeometry(wing, { depth: 0.17, bevelEnabled: false }).translate(0, 0, -0.085);
  const wings = [], fingers = [], tips = [], balls = [], wires = [];
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2, cos = Math.cos(a), sin = Math.sin(a);
    const turn = ([x, z]) => [x * cos - z * sin, x * sin + z * cos];
    for (let i = 0; i < PINS; i++) {
      const net = side * PINS + i, z = (i - (PINS - 1) / 2) * PITCH;
      wings.push(wingGeo.clone().translate(0, 0, z).rotateY(-a));
      const zi = z * 0.6, tip = 1.62 + Math.abs(z) * 0.1;
      fingers.push(ribbon([[tip, zi], [tip + 0.25, zi], [2.55, z], [2.95, z]].map(turn), 0.13, 0.05, LEAD_Y, net));
      tips.push(ribbon([[tip - 0.004, zi], [tip + 0.24, zi]].map(turn), 0.134, 0.054, LEAD_Y - 0.001, net));
      // Bond wire: up off the die pad, over, and down to the finger.
      const pad = turn(PADS.side(i).map((v) => v * k)), end = turn([tip + 0.12, zi]);
      const pts = [...Array(15)].map((_, j) => {
        const f = j / 14, lift = 0.34 * (1 - (2 * f - 0.72) ** 2 / 1.64) * Math.min(1, f * 5) * Math.min(1, (1 - f) * 2.2);
        return [pad[0] + (end[0] - pad[0]) * f, DIE_TOP + 0.01 + (LEAD_Y + 0.05 - DIE_TOP) * f + Math.max(0, lift), pad[1] + (end[1] - pad[1]) * f];
      });
      wires.push(tube(pts, 0.011, net));
      balls.push(new SphereGeometry(0.03, 12, 8).scale(1, 0.55, 1).translate(pad[0], DIE_TOP + 0.016, pad[1]));
    }
  }
  group.add(mesh(join(wings), steel({ color: '#B4B7BB', roughness: 0.36, grain: ['plated', { size: 0.9, bump: 0.7 }] })));
  // The frame is copper. Its tips are plated with silver, because that's what gold wire sticks to.
  const copper = { color: '#9C6B50', metalness: 0.9, roughness: 0.46, grain: ['brushed', { size: 0.8, bump: 0.6 }] }, frame = gold(copper, { nets });
  group.add(mesh(join(fingers), frame), mesh(join(tips), steel({ color: '#E3E3DF', roughness: 0.34, grain: ['plated', { size: 0.6 }] }, { nets })), mesh(join(wires), gold({ color: '#F0C15A', roughness: 0.22 }, { nets })), mesh(join(balls), gold({ color: '#F0C15A', roughness: 0.28 })));
  group.add(mesh(block(2.55, 0.06, 2.55, 0, 0.18, 0, 0.02), gold({ ...copper, roughness: 0.46 })));
  // The glue that holds the die: silver-filled epoxy, squeezed out a little all round.
  group.add(mesh(block(1.66, 0.07, 1.66, 0, 0.235, 0, 0.03), material({ color: '#8E9196', roughness: 0.6, metalness: 0.3, grain: ['mould', { size: 0.5, bump: 1.5 }] })));
  // Lower half of the plastic stays; the upper half is what the cut opens.
  group.add(mesh(block(BODY, 0.2, BODY, 0, 0.06, 0, 0.05), material({ color: '#212327', roughness: 0.86, grain: ['mould', { size: 1.1, bump: 2.2, shade: 0.5 }] })));

  const top = painted(1024, 1024, (g, w) => {
    g.fillStyle = '#202226'; g.fillRect(0, 0, w, w);
    g.fillStyle = '#17181B'; g.beginPath(); g.arc(120, 120, 36, 0, 7); g.fill();
    // The logo: a rising edge on a die, laser-marked.
    g.strokeStyle = g.fillStyle = '#8A8D90'; g.lineWidth = 16; g.lineCap = g.lineJoin = 'round';
    g.strokeRect(422, 226, 180, 180);
    g.beginPath(); g.moveTo(456, 362); g.lineTo(512, 362); g.lineTo(512, 270); g.lineTo(568, 270); g.stroke();
    g.font = '900 150px "Doto Variable", monospace'; g.textAlign = 'center'; g.fillText('CHIPLORE', 512, 610);
    g.font = '500 54px "Geist Mono Variable", monospace'; g.fillText('CL-130  GATE TO BOARD', 512, 716);
  });
  const lid = block(BODY, 0.5, BODY, 0, 0.26, 0, 0.09);
  // Only the top face carries the marking: project it straight down.
  const p = lid.attributes.position, uv = lid.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / BODY + 0.5, 0.5 - p.getZ(i) / BODY);
  const plastic = mesh(lid, material({ map: top, roughness: 0.66, grain: ['mould', { size: 1.4, bump: 1, shade: 0.3 }] }, { cut }));
  group.add(plastic);

  return {
    group, nets,
    labels: [
      { text: 'Bond wire', at: [1.15, 0.72, -0.5] }, { text: 'Die', at: [-0.3, 0.45, 0.2] }, { text: 'Pin', at: [3.5, 0.1, 1.4] }, { text: 'Plastic', at: [-2.3, 0.3, 2.5] },
    ],
    /** The cut crosses the plastic from left to right as we arrive. */
    update(now, z, place) {
      const f = ramp(z, 0.28, 0.86), x = -BODY / 2 - 0.1 + f * (BODY + 0.3);
      cut.plane.normal.set(1, 0, 0); cut.plane.constant = -(place.x + x * place.s);
      cut.glow.value = f > 0 && f < 1 ? Math.min(1, Math.sin(f * Math.PI) * 4) : 0;
      plastic.visible = f < 1;
    },
  };
}
