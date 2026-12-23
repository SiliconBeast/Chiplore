// Level 0: the program, as the five 32-bit words the compiler made of it. One tile per bit.
import { BoxGeometry, Group, InstancedMesh, Matrix4, Color, Mesh, PlaneGeometry } from 'three';
import { C, block, material, mesh, painted, ribbon } from '../dive/kit.js';
import { disasm } from '../riscv/isa.js';
import { ADD_AT, CLOCKS } from './path.js';
import { ramp } from '../dive/rig.js';

const N = 32, STEP = 0.2, GAP = 0.62, W = N * STEP;
const rowZ = (r) => (r - 2) * GAP;
/** The fields of the add, as [first bit, last bit, name]. */
const FIELDS = [[31, 25, ''], [24, 20, 'x6'], [19, 15, 'x5'], [14, 12, ''], [11, 7, 'x7'], [6, 0, 'add']];

export function buildProgram() {
  const group = new Group(), rows = [], mx = new Matrix4(), color = new Color();
  const on = new Color('#2FA874'), off = new Color('#24303F');
  group.add(mesh(block(W + 0.5, 0.12, 5 * GAP + 0.5, 0, -0.2, 0, 0.05), material({ color: '#111A25', roughness: 0.45, metalness: 0.3 })));
  const tile = material({ roughness: 0.4, metalness: 0.15 });
  for (let r = 0; r < 5; r++) {
    const row = new Group(); row.position.z = rowZ(r);
    const tiles = new InstancedMesh(new BoxGeometry(STEP * 0.84, 0.14, GAP * 0.62), tile, N);
    for (let b = 0; b < N; b++) { tiles.setMatrixAt(b, mx.makeTranslation((15.5 - b) * STEP, 0, 0)); tiles.setColorAt(b, off); }
    tiles.castShadow = tiles.receiveShadow = true; tiles.frustumCulled = false;
    const text = painted(2048, 128, () => {});
    const ink = new Mesh(new PlaneGeometry(W, GAP * 0.62).rotateX(-Math.PI / 2).translate(0, 0.074, 0), material({ map: text, transparent: true, emissive: '#ffffff', emissiveMap: text, emissiveIntensity: 0.7, depthWrite: false }));
    row.add(tiles, ink); group.add(row); rows.push({ row, tiles, ink, text });
  }
  const frameMat = material({ color: C.bright, emissive: C.bright, emissiveIntensity: 0.9 });
  const hw = W / 2 + 0.05, hz = GAP * 0.38;
  const frame = mesh(ribbon([[-hw, -hz], [hw, -hz], [hw, hz], [-hw, hz], [-hw, -hz]], 0.022, 0.03, 0.05), frameMat, { cast: false });
  rows[ADD_AT].row.add(frame);

  const labels = [
    ...FIELDS.filter(([, , t]) => t).map(([a, b, text]) => ({ text, at: [(15.5 - (a + b) / 2) * STEP, 0.3, rowZ(ADD_AT)] })),
  ];
  return {
    group, labels,
    load(words) {
      words.slice(0, 5).forEach((w, r) => {
        const { tiles, text } = rows[r];
        for (let b = 0; b < N; b++) tiles.setColorAt(b, color.copy((w >>> b) & 1 ? on : off));
        tiles.instanceColor.needsUpdate = true;
        const cv = text.image, g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
        g.font = '900 86px "Doto Variable"'; g.textAlign = 'center'; g.textBaseline = 'middle';
        for (let b = 0; b < N; b++) { const one = (w >>> b) & 1; g.fillStyle = one ? '#EFFFF7' : '#8A94A6'; g.fillText(one ? '1' : '0', (31.5 - b) * 64, 68); }
        text.needsUpdate = true;
      });
      this.words = words.map((w) => disasm(w));
    },
    /** The word being fetched lifts off the table. */
    update(t, period) {
      const clock = t / period;
      rows.forEach(({ row }, r) => {
        const up = ramp(clock, r - 0.02, r + 0.25) * (1 - ramp(clock, r + 0.8, r + 1.05));
        row.position.y = up * 0.3 + (r === ADD_AT ? 0.06 : 0);
      });
    },
    clocks: CLOCKS,
  };
}
