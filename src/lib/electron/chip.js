// Level 1: the whole CPU as placed gates. 1 unit = 50 µm. Every gate shows its own value at this moment, and flashes
// when it changes. The adder is left out: that's level 2, sitting in the hole. In front of the chip, the
// instructions stand beside the stage they're in.
import { BoxGeometry, Color, Group, Matrix4, Mesh, PlaneGeometry } from 'three';
import { C, block, material, mesh, painted, ribbon, rng, sheen } from '../dive/kit.js';
import { ramp } from '../dive/rig.js';
import { disasm } from '../riscv/isa.js';
import { runPipe } from '../riscv/pipeline.js';
import { PITCH, ROW, STAGES, WIDTH } from './place.js';
import { Crowd, crowdMaterial, numbered } from './live.js';
import { ADD_AT, UM } from './path.js';

const U = UM.chip;
const BAYS = { F: -3.3, D: -1.8, X: -0.1, M: 1.6, W: 3.1 };
const NAMES = { F: 'Fetch', D: 'Decode', X: 'Execute', M: 'Memory', W: 'Write back' };
const HEIGHT = [1.3, 1.3, 1.1, 1.7, 2.3, 2.5];
const TINT = { R: '#23413F', F: '#2B4A63', D: '#33506B', X: '#2C5560', M: '#3B4C6E', W: '#434B70' };

export function buildChip(gates, plan, cut) {
  const group = new Group(), r = rng(5), color = new Color();
  const w = plan.width / U, d = plan.depth / U, front = d / 2 + 0.12;
  group.add(mesh(block(w + 0.36, 0.3, d + 0.36, 0, -0.303, 0, 0.02), sheen(material({ color: '#2B353E', metalness: 0.3, roughness: 0.55, grain: ['polished', { close: true, size: 1 }] }, { cut }), 0.05)));
  const crowd = new Crowd(gates.kind.length), [ax, az] = plan.regions.A;
  // Nearest to the adder first. Close up, the light only reaches the first few, and the rest needn't be drawn.
  const away = (i) => Math.hypot(plan.x[i] - ax, plan.z[i] - az) / U, ids = [...gates.kind.keys()].filter((i) => gates.adder[i] < 0).sort((i, j) => away(i) - away(j)), far = ids.map(away);
  const within = (d) => { let lo = 0, hi = far.length; while (lo < hi) { const m = (lo + hi) >> 1; if (far[m] < d) lo = m + 1; else hi = m; } return lo; };
  const cells = numbered(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), crowdMaterial({ roughness: 0.42, metalness: 0.25 }, crowd, { cut }), ids, (mx, k) => {
    const i = ids[k], q = gates.kind[i];
    mx.makeScale((WIDTH[q] * PITCH - 0.22) / U, HEIGHT[q] / U, (ROW - 0.42) / U).setPosition(plan.x[i] / U, 0, plan.z[i] / U);
  });
  ids.forEach((i, k) => cells.setColorAt(k, color.set(TINT[plan.home[i]]).multiplyScalar(0.72 + r() * 0.5)));
  group.add(cells);

  const box = Object.fromEntries(Object.entries(plan.regions).map(([k, b]) => [k, b.map((v) => v / U)]));
  const outline = ([x, z, bw, bd], pad, thick) => { const a = bw / 2 + pad, b = bd / 2 + pad; return ribbon([[x - a, z - b], [x + a, z - b], [x + a, z + b], [x - a, z + b], [x - a, z - b]], thick, 0.02, 0.002); };
  const frames = {}, line = () => material({ color: C.line3, emissive: C.bright, emissiveIntensity: 0, roughness: 0.6 });
  for (const s of STAGES) {
    const [x, z, , bd] = box[s], m = line(), g = new Group();
    g.add(mesh(outline(box[s], 0.045, 0.022), m, { cast: false }));
    g.add(mesh(ribbon([[x, z + bd / 2 + 0.05], [x, front + 0.2], [BAYS[s], front + 0.42], [BAYS[s], front + 0.62]], 0.022, 0.015, -0.1), m, { cast: false }));
    group.add(g); frames[s] = m;
  }
  const adderFrame = material({ color: C.bright, emissive: C.bright, emissiveIntensity: 0.9, transparent: true });
  const ring = mesh(outline(box.A, 0.035, 0.022), adderFrame, { cast: false });
  group.add(ring);

  // The instructions, standing up like place cards.
  const cards = new Group(); cards.position.set(0, 0.02, front + 0.98); group.add(cards);
  let run = null, list = [];
  const write = (g, text, mine) => {
    g.clearRect(0, 0, 512, 160); g.fillStyle = mine ? '#0E3A29' : '#1A2532'; g.fillRect(0, 0, 512, 160);
    g.fillStyle = mine ? '#63D9A4' : '#3A4A5E'; g.fillRect(0, 0, 512, 7);
    const [name, ...rest] = text.split(' ');
    g.fillStyle = mine ? '#EFFFF7' : '#C9D0DC'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.font = '600 58px "Geist Mono Variable"'; g.fillText(name, 28, 54); g.font = '500 40px "Geist Mono Variable"'; g.fillText(rest.join(' '), 28, 114);
  };

  return {
    group,
    labels: [
      ...STAGES.map((s) => ({ text: NAMES[s], stage: s, at: [BAYS[s] - 0.62, 0.02, front + 1.42], flat: true })),
      { text: 'The 32 registers', at: [box.R[0] - 1.4, 0.06, box.R[1] - 0.6] }, { text: 'a + b happens here', at: [box.A[0], 0.06, box.A[1]] },
    ],
    load(prog) {
      run = runPipe(prog);
      for (const c of list) { c.card.geometry.dispose(); c.card.material.map.dispose(); c.card.material.dispose(); cards.remove(c.card); }
      list = run.insts.slice(0, 7).map((inst, k) => {
        const mine = k === ADD_AT, map = painted(512, 160, (g) => write(g, k < prog.words.length ? disasm(inst.word) : 'not ours', mine));
        const card = new Mesh(new PlaneGeometry(1.36, 0.425).translate(0, 0.21, 0).rotateX(-0.72), material({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.55, roughness: 0.8, transparent: true }));
        cards.add(card);
        const where = STAGES.flatMap((s) => (inst.at[s] ?? []).map((c) => [c, s])).sort((a, b) => a[0] - b[0]);
        return { card, where, killed: inst.killed ?? null, mine };
      });
    },
    /** Which stage the add is in on a clock, or null. */
    stageOf(clock) { return list[ADD_AT]?.where.find(([c]) => c === clock)?.[1] ?? null; },
    /** `reach`: how far from the adder the light gets, in units of this level. */
    update(trace, t, zoom, reach = Infinity) {
      cells.count = within(reach); cells.visible = cells.count > 0;
      // Far out a whole clock goes by in a second or two, so a flash has to last longer than a step to be seen.
      crowd.follow(trace, gates.first, t, zoom < 1.5 ? 9 : 3, ids, cells.count);
      crowd.dim.value = 1 - 0.72 * ramp(zoom, 1.4, 1.95);
      adderFrame.opacity = 1 - ramp(zoom, 1.3, 1.75); ring.visible = adderFrame.opacity > 0;
      const at = Math.min(t, trace.held ?? Infinity) / trace.period, clock = Math.floor(at), k = ramp(at - clock, 0, 0.2);
      for (const { card, where, killed } of list) {
        const i = where.findIndex(([c]) => c === clock), prev = where.find(([c]) => c === clock - 1);
        const past = i < 0 && prev && killed === null, to = i >= 0 ? BAYS[where[i][1]] : past ? BAYS.W + 1.1 : 0;
        const from = prev ? BAYS[prev[1]] : BAYS.F - 1.1;
        card.visible = i >= 0 || !!prev;
        if (!card.visible) continue;
        const x = i < 0 && !past ? from : from + (to - from) * k;
        card.position.set(x, Math.sin(k * Math.PI) * 0.12 * (to !== from), 0);
        card.material.opacity = i < 0 ? 1 - k : prev ? 1 : k;
      }
      const mine = this.stageOf(clock);
      for (const s of STAGES) frames[s].emissiveIntensity = s === mine ? 0.95 : 0;
      adderFrame.emissiveIntensity = mine === 'X' ? 1.3 : 0.35;
    },
  };
}
