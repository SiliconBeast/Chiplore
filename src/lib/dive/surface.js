// What things are made of. Small tiling textures, worked out here so nothing is downloaded, and a way to put them on
// any shape: they're laid on from the side a face points to, so ribbons, boxes and instanced parts need no UVs.
//
// Each texture holds three things: red is height (it bends the light), green is roughness, blue is shade.
import { BackSide, Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, RepeatWrapping, RGBAFormat, Scene, SphereGeometry } from 'three';

const N = 256;
const dice = (seed) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const wrap = (i) => ((i % N) + N) % N;

/** Smooth noise that tiles, `cells` bumps across. 0 to 1. */
function smooth(seed, cells, down = cells) {
  const r = dice(seed), v = Float32Array.from({ length: cells * down }, r), ease = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const a = (x / N) * cells, b = (y / N) * down, i = Math.floor(a), j = Math.floor(b), s = ease(a - i), t = ease(b - j);
    const at = (p, q) => v[(((q % down) + down) % down) * cells + (((p % cells) + cells) % cells)];
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  };
}
/** Crystal grains: for each point, which grain it's in and how close the boundary is. */
function grains(seed, across) {
  const r = dice(seed), step = N / across, seeds = Array.from({ length: across * across }, (_, i) => [((i % across) + r()) * step, (((i / across) | 0) + r()) * step, r(), r() * 2 - 1, r() * 2 - 1]);
  return (x, y) => {
    const cx = Math.floor(x / step), cy = Math.floor(y / step); let d1 = 1e9, d2 = 1e9, best = null;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const s = seeds[(((cy + j) % across + across) % across) * across + (((cx + i) % across + across) % across)];
      let dx = Math.abs(x - s[0]), dy = Math.abs(y - s[1]); if (dx > N / 2) dx = N - dx; if (dy > N / 2) dy = N - dy;
      const d = Math.hypot(dx, dy); if (d < d1) { d2 = d1; d1 = d; best = s; } else if (d < d2) d2 = d;
    }
    return { edge: Math.min(1, (d2 - d1) / (step * 0.22)), tone: best[2], tilt: best[3] * (x - best[0]) + best[4] * (y - best[1]) };
  };
}

const RECIPES = {
  /** Moulded epoxy: glass beads in black resin. */
  mould() { const r = dice(3), a = smooth(5, 64), b = smooth(6, 9); return (x, y) => { const f = r(); return [0.35 * f + 0.5 * a(x, y) + 0.15 * b(x, y), 0.4 + 0.3 * f, 0.35 + 0.3 * a(x, y) + (f > 0.985 ? 0.35 : 0)]; }; },
  /** Rolled or drawn metal: fine lines one way. */
  brushed() { const a = smooth(11, 3, 128), b = smooth(12, 6, 64), c = smooth(13, 5); return (x, y) => { const l = 0.6 * a(x, y) + 0.4 * b(x, y); return [l, l, 0.35 + 0.2 * l + 0.2 * c(x, y)]; }; },
  /** Plated metal: soft unevenness, like cooled solder. */
  plated() { const a = smooth(21, 40), b = smooth(22, 11), r = dice(23); return (x, y) => { const f = r(); return [0.55 * a(x, y) + 0.45 * b(x, y), 0.3 + 0.5 * b(x, y), 0.4 + 0.12 * b(x, y) - 0.05 * f]; }; },
  /** Metal and polysilicon laid down as film are many small crystals, each catching the light its own way. */
  film() { const g = grains(31, 20), a = smooth(32, 80); return (x, y) => { const c = g(x, y); return [0.08 * c.edge + 0.1 * a(x, y) + 0.4 * c.tone, 0.2 + 0.5 * c.tone, 0.33 + 0.26 * c.tone - 0.05 * (1 - c.edge)]; }; },
  /** Woven glass under resin, the look of a bare circuit board. */
  weave() { const a = smooth(41, 90); return (x, y) => { const p = N / 16, i = Math.floor(x / p), j = Math.floor(y / p), u = ((x % p) / p) * Math.PI, v = ((y % p) / p) * Math.PI, over = (i + j) & 1; const h = over ? Math.sin(u) * (0.6 + 0.4 * Math.sin(v)) : Math.sin(v) * (0.6 + 0.4 * Math.sin(u)); return [0.8 * h + 0.2 * a(x, y), 0.4 + 0.2 * h, 0.3 + 0.28 * h + (over ? 0.07 : 0) + 0.08 * a(x, y)]; }; },
  /** Solder mask: a cured coat, slightly rippled like orange peel. */
  coat() { const a = smooth(51, 40), b = smooth(52, 90), c = smooth(53, 5); return (x, y) => [0.7 * a(x, y) + 0.3 * b(x, y), 0.3 + 0.3 * a(x, y), 0.42 + 0.16 * c(x, y)]; },
  /** Polished glass or silicon: nearly nothing, just enough to stop a flat face looking computed. */
  polished() { const a = smooth(61, 7), b = smooth(62, 110); return (x, y) => [0.25 * a(x, y) + 0.1 * b(x, y), 0.35 + 0.3 * a(x, y), 0.44 + 0.12 * a(x, y)]; },
  /** Fired ceramic. */
  ceramic() { const r = dice(71), a = smooth(72, 90), b = smooth(73, 14); return (x, y) => { const f = r(); return [0.6 * a(x, y) + 0.25 * f + 0.15 * b(x, y), 0.5 + 0.2 * f, 0.4 + 0.14 * b(x, y) + 0.08 * f]; }; },
};
const made = new Map();
/** The texture itself, made the first time it's asked for. */
export function grain(kind) {
  if (!made.has(kind)) {
    const at = RECIPES[kind](), px = new Uint8Array(N * N * 4), byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++) { const [h, r, s] = at(wrap(x), wrap(y)); px[i++] = byte(h); px[i++] = byte(r); px[i++] = byte(s); px[i++] = 255; }
    const t = new DataTexture(px, N, N, RGBAFormat);
    t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    made.set(kind, t);
  }
  return made.get(kind);
}

/**
 * Give a material a surface.
 *   kind   one of the recipes above
 *   size   how much of the model one tile covers, in the model's units
 *   bump   how deep it looks. rough and shade: how much it varies those
 *   close  only worth drawing from close up: further out, leave it off and save the work
 *   turn   lay it on the other way round (brush lines run along x unless you do)
 */
export function surface(m, kind, { size = 1, bump = 1, rough = 0.3, shade = 0.25, turn = false, close = false } = {}) {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey, u = { uGrain: { value: grain(kind) }, uGrainK: { value: [1 / size, bump, rough, shade] } };
  m.customProgramCacheKey = () => `${key.call(m)}-grain${turn ? 't' : ''}${close ? 'c' : ''}`;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = `varying vec3 vGrainP, vGrainN;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vGrainP = position; vGrainN = normal;
      #ifdef USE_INSTANCING
        vGrainP = (instanceMatrix * vec4(position, 1.0)).xyz; vGrainN = mat3(instanceMatrix) * normal;
      #endif`);
    sh.fragmentShader = `uniform sampler2D uGrain; uniform vec4 uGrainK; varying vec3 vGrainP, vGrainN;\n${sh.fragmentShader}`
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 grainSide = abs(vGrainN);
        vec2 grainAt = grainSide.y >= max(grainSide.x, grainSide.z) ? vGrainP.xz : (grainSide.x > grainSide.z ? vGrainP.zy : vGrainP.xy);
        vec2 grainUv = grainAt${turn ? '.yx' : ''} * uGrainK.x, grainDx = dFdx(grainUv), grainDy = dFdy(grainUv);
        float far = max(length(grainDx), length(grainDy)) * ${N}.0;
        ${close ? `vec4 grainHere = vec4(0.45);
        if (far < 3.0) grainHere = mix(textureGrad(uGrain, grainUv, grainDx, grainDy), grainHere, smoothstep(1.5, 3.0, far));` : 'vec4 grainHere = texture2D(uGrain, grainUv);'}
        diffuseColor.rgb *= 1.0 + (grainHere.b - 0.45) * 2.0 * uGrainK.w;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + (grainHere.g - 0.45) * uGrainK.z, 0.04, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 gx = dFdx(-vViewPosition), gy = dFdy(-vViewPosition), rx = cross(gy, normal), ry = cross(normal, gx);
          float gd = dot(gx, rx);
          vec2 slope = vec2(dFdx(grainHere.r), dFdy(grainHere.r)) * uGrainK.y * 0.0045 / uGrainK.x * length(gx) / max(1e-7, length(dFdx(vGrainP))) * (1.0 - smoothstep(1.0, 5.0, far)) * smoothstep(0.02, 0.35, far);
          if (abs(gd) > 1e-12) normal = normalize(abs(gd) * normal - sign(gd) * (slope.x * rx + slope.y * ry));
        }`);
  };
  return m;
}

/* ---------- light ---------- */
/** What shiny things reflect: a dim room with a big soft window, a strip light on the right and a little of the site's green. */
export function studio(renderer) {
  const s = new Scene(); s.add(new Mesh(new SphereGeometry(40, 24, 16), new MeshBasicMaterial({ color: '#2A3038', side: BackSide })));
  const panel = (w, h, at, color, k) => { const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(k), side: DoubleSide })); m.position.set(...at); m.lookAt(0, 0, 0); s.add(m); };
  for (const x of [-9, 0]) panel(8, 9, [x - 4, 17, -15], '#FFFDF6', 4.6); // two panes of a window
  panel(3, 26, [20, 11, 2], '#E6EEFF', 5);
  panel(30, 9, [2, 8, 22], '#E2EAFA', 1.5);
  panel(10, 7, [-22, 7, 6], '#BFE8D4', 1.2);
  panel(60, 60, [0, -20, 0], '#2A2D30', 1);
  const gen = new PMREMGenerator(renderer), map = gen.fromScene(s, 0.02).texture;
  gen.dispose(); s.traverse((m) => { m.geometry?.dispose(); m.material?.dispose(); });
  return map;
}
