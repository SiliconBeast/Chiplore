// Shared pieces for the 3D levels: colours, materials, and the few shapes everything is built from.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, InstancedMesh, Matrix4, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, SRGBColorSpace, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surface } from './surface.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** The site palette (global.css), plus the layer colours the chip design lessons already use. */
export const C = {
  bg: '#0D131C', raised: '#141C27', line2: '#273242', line3: '#3A4A5E', text: '#E7EAF0', text3: '#8A94A6',
  board: '#1B5E41', boardDeep: '#154A33', green: '#3FBF86', bright: '#63D9A4', gold: '#E7A93A',
  active: '#207A54', poly: '#F0697F', metal1: '#9DB8FF', metal2: '#C3A6FF', silicon: '#1C2736',
};

/** The layers of a chip. The metals and the polysilicon are really all silvery: these are the layout colours, toned down to a tint. */
export const LAYER = { silicon: '#39424E', trench: '#4A5B6C', active: '#2E8262', poly: '#C76C80', metal1: '#B4C1E4', metal2: '#C4B2E2', plug: '#A2A8B2', spacer: '#CFC7A8', glass: '#CFE6F2' };

export function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/* ---------- materials ---------- */

/**
 * The spotlight: everything fades into the page colour with distance from what the camera looks at, so the
 * subject stands alone and the words beside it stay readable. x: camera distance, y: fade starts, z: fade ends.
 */
export const focus = { value: new Vector3(10, 50, 60) };

/**
 * Standard material with two extras:
 *   nets  geometry made by ribbon() / tube() lights up where its net is 1 (see nets.js)
 *   cut   clipped by a plane: the inside reads as solid, and the edge of the cut glows
 * params.grain is what the surface is like: ['mould', { size: 2 }], see surface.js. A clearcoat makes it a coated material.
 */
export function material({ grain, ...params }, { nets, cut } = {}) {
  const m = new (params.clearcoat ? MeshPhysicalMaterial : MeshStandardMaterial)({ roughness: 0.6, metalness: 0, ...params });
  if (cut) { m.clippingPlanes = [cut.plane]; m.clipShadows = true; m.side = DoubleSide; }
  m.customProgramCacheKey = () => `dive-${nets ? nets.state.length : 0}-${cut ? 1 : 0}`;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFocus = focus;
    sh.fragmentShader = `uniform vec3 uFocus;\n${sh.fragmentShader}`.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      // Out of the light it's all page colour, so don't work out anything else there.
      float off = length(vViewPosition - vec3(0.0, 0.0, uFocus.x));
      if (off >= uFocus.z) { gl_FragColor = vec4(vec3(13.0, 19.0, 28.0) / 255.0, opacity); return; }`).replace('#include <fog_fragment>', `
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(13.0, 19.0, 28.0) / 255.0, smoothstep(uFocus.y, uFocus.z, off));`);
    if (nets) {
      sh.uniforms.uNet = nets.uniform; sh.uniforms.uNow = nets.now; sh.uniforms.uSpeed = { value: nets.speed };
      sh.vertexShader = `attribute vec2 aNet; varying vec2 vNet;\n${sh.vertexShader}`
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vNet = aNet;');
      sh.fragmentShader = `uniform vec3 uNet[${nets.state.length}]; uniform float uNow, uSpeed; varying vec2 vNet;\n${sh.fragmentShader}`
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 net = uNet[int(vNet.y + 0.5)];
          float front = (uNow - net.z) * uSpeed;
          float lit = vNet.x < front ? net.y : net.x;
          float tip = exp(-abs(vNet.x - front) / (uSpeed * 0.035));
          vec3 one = vec3(0.03, 0.46, 0.2);
          diffuseColor.rgb = mix(diffuseColor.rgb, one, lit * 0.93);`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += one * lit * 0.32 + vec3(0.25, 0.9, 0.55) * tip * 1.3;');
    }
    if (cut) {
      sh.uniforms.uGlow = cut.glow;
      sh.fragmentShader = `uniform float uGlow;\n${sh.fragmentShader}`
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>
          #if NUM_CLIPPING_PLANES > 0
            if (!gl_FrontFacing) gl_FragColor.rgb = diffuseColor.rgb * 0.62;
            float cutAt = clippingPlanes[0].w - dot(vClipPosition, clippingPlanes[0].xyz);
            gl_FragColor.rgb += vec3(0.12, 0.75, 0.4) * uGlow * smoothstep(0.045, 0.0, cutAt);
          #endif`);
    }
  };
  return grain ? surface(m, ...grain) : m;
}

export const gold = (x, o) => material({ color: C.gold, metalness: 0.85, roughness: 0.34, ...x }, o);
export const steel = (x, o) => material({ color: '#B9C2D0', metalness: 0.9, roughness: 0.36, ...x }, o);

/** A thin rainbow that shifts with the viewing angle, the way fine wiring on bare silicon splits light. */
export function sheen(m, amount = 0.16) {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.customProgramCacheKey = () => `${key()}-sheen${amount}`;
  m.onBeforeCompile = (sh, r) => {
    before(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec3 eye = normalize(vViewPosition);
      float band = eye.x * 5.0 + eye.y * 3.4 + dot(normal, eye) * 7.0;
      vec3 split = 0.5 + 0.5 * cos(band + vec3(2.4, 0.4, 5.0));
      totalEmissiveRadiance += split * split * vec3(0.55, 1.0, 0.9) * diffuseColor.rgb * ${(amount * 6).toFixed(3)};`);
  };
  return m;
}

/* ---------- shapes ---------- */


/** Length of a polyline at every point. */
function along(pts) {
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(...pts[i].map((v, k) => v - pts[i - 1][k])));
  return s;
}

/** A flat wire: a polyline in the ground plane [x, z], mitred corners, `w` wide and `h` tall, sitting at height y. */
export function ribbon(pts, w, h, y, net = 0) {
  const n = pts.length, s = along(pts);
  const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const left = [], right = [];
  for (let i = 0; i < n; i++) {
    const a = i ? dir(pts[i - 1], pts[i]) : dir(pts[0], pts[1]);
    const b = i < n - 1 ? dir(pts[i], pts[i + 1]) : a;
    let nx = -(a[1] + b[1]), nz = a[0] + b[0];
    const l = Math.hypot(nx, nz); nx /= l; nz /= l;
    const m = (w / 2) / Math.max(0.35, nx * -b[1] + nz * b[0]);
    left.push([pts[i][0] + nx * m, pts[i][1] + nz * m]);
    right.push([pts[i][0] - nx * m, pts[i][1] - nz * m]);
  }
  const pos = [], nor = [], nets = [];
  const quad = (p0, p1, p2, p3, nv, s0, s1) => {
    // p0,p1 at the start of the piece, p2,p3 at its end
    for (const [p, at] of [[p0, s0], [p1, s0], [p2, s1], [p2, s1], [p1, s0], [p3, s1]]) { pos.push(...p); nor.push(...nv); nets.push(at, net); }
  };
  const t = y + h;
  for (let i = 0; i < n - 1; i++) {
    const L0 = left[i], L1 = left[i + 1], R0 = right[i], R1 = right[i + 1];
    const d = dir(pts[i], pts[i + 1]);
    quad([R0[0], t, R0[1]], [L0[0], t, L0[1]], [R1[0], t, R1[1]], [L1[0], t, L1[1]], [0, 1, 0], s[i], s[i + 1]);
    quad([L0[0], t, L0[1]], [L0[0], y, L0[1]], [L1[0], t, L1[1]], [L1[0], y, L1[1]], [-d[1], 0, d[0]], s[i], s[i + 1]);
    quad([R0[0], y, R0[1]], [R0[0], t, R0[1]], [R1[0], y, R1[1]], [R1[0], t, R1[1]], [d[1], 0, -d[0]], s[i], s[i + 1]);
  }
  for (const [i, sign] of [[0, -1], [n - 1, 1]]) {
    const d = i ? dir(pts[n - 2], pts[n - 1]) : dir(pts[0], pts[1]);
    const L = left[i], R = right[i], nv = [d[0] * sign, 0, d[1] * sign];
    const a = [L[0], y, L[1]], b = [L[0], t, L[1]], c = [R[0], y, R[1]], e = [R[0], t, R[1]];
    if (sign > 0) quad(a, c, b, e, nv, s[i], s[i]); else quad(c, a, e, b, nv, s[i], s[i]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('aNet', new BufferAttribute(new Float32Array(nets), 2));
  return g;
}

/** A round wire through 3D points (a bond wire). */
export function tube(pts, r, net = 0, sides = 6) {
  const s = along(pts), pos = [], nor = [], nets = [], idx = [];
  const up = new Vector3(0, 1, 0), d = new Vector3(), a = new Vector3(), b = new Vector3();
  pts.forEach((p, i) => {
    const q = pts[Math.max(0, i - 1)], e = pts[Math.min(pts.length - 1, i + 1)];
    d.set(e[0] - q[0], e[1] - q[1], e[2] - q[2]).normalize();
    a.crossVectors(d, up).normalize(); b.crossVectors(a, d);
    for (let k = 0; k < sides; k++) {
      const t = (k / sides) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t);
      const v = [0, 1, 2].map((j) => a.getComponent(j) * c + b.getComponent(j) * sn);
      pos.push(p[0] + v[0] * r, p[1] + v[1] * r, p[2] + v[2] * r); nor.push(...v); nets.push(s[i], net);
      if (i) { const o = (i - 1) * sides, k2 = (k + 1) % sides; idx.push(o + k, o + sides + k, o + k2, o + k2, o + sides + k, o + sides + k2); }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('aNet', new BufferAttribute(new Float32Array(nets), 2));
  g.setIndex(idx);
  return g;
}

export const join = (list) => mergeGeometries(list);

export function mesh(geometry, mat, { cast = true, receive = true } = {}) {
  const m = new Mesh(geometry, mat);
  m.castShadow = cast; m.receiveShadow = receive;
  return m;
}

/** A box with softened edges, placed by its bottom centre. */
export function block(w, h, d, x, y, z, r = Math.min(w, h, d) * 0.12) {
  return new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y + h / 2, z);
}

/** Many boxes in one draw call. Each: [w, h, d, x, y (bottom), z, colour?]. */
export function boxes(list, mat, opts) {
  const m = new InstancedMesh(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), mat, list.length);
  const mx = new Matrix4(), c = new Color(), tinted = list.some((b) => b[6]);
  list.forEach(([w, h, d, x, y, z, tint], i) => {
    mx.makeScale(w, h, d).setPosition(x, y, z);
    m.setMatrixAt(i, mx);
    if (tinted) m.setColorAt(i, c.set(tint ?? '#ffffff'));
  });
  m.castShadow = opts?.cast ?? true; m.receiveShadow = opts?.receive ?? true;
  m.frustumCulled = false;
  return m;
}

/** A texture painted on a 2D canvas. */
export function painted(w, h, paint, maxAniso = 8) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  paint(cv.getContext('2d'), w, h);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace; t.anisotropy = maxAniso;
  return t;
}

