import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshStandardMaterial, ShaderChunk, ShaderLib } from 'three';
import { grain, surface } from '../../src/lib/dive/surface.js';

const KINDS = ['mould', 'brushed', 'plated', 'film', 'weave', 'coat', 'polished', 'ceramic'];

test('every texture tiles: the seam is no rougher than the rest', () => {
  for (const kind of KINDS) {
    const { data, width: n } = grain(kind).image, at = (x, y) => data[(y * n + x) * 4];
    const step = (x0, x1) => { let s = 0; for (let y = 0; y < n; y++) s += Math.abs(at(x0, y) - at(x1, y)); return s / n; };
    let worst = 0; for (let x = 0; x < n - 1; x++) worst = Math.max(worst, step(x, x + 1));
    assert.ok(step(n - 1, 0) <= worst * 1.3 + 1, `${kind}: seam ${step(n - 1, 0)}, worst inside ${worst}`);
  }
});

test('a texture is made once, and changes the look without tinting it much', () => {
  for (const kind of KINDS) {
    assert.equal(grain(kind), grain(kind));
    const { data } = grain(kind).image; let shade = 0; for (let i = 2; i < data.length; i += 4) shade += data[i];
    const mean = shade / (data.length / 4) / 255; assert.ok(mean > 0.33 && mean < 0.62, `${kind} averages ${mean}`);
  }
});

test('the hooks it uses are still in three.js, and what a material already did is kept', () => {
  const m = new MeshStandardMaterial(); let kept = false; m.onBeforeCompile = () => { kept = true; };
  surface(m, 'film', { size: 2 });
  const sh = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  m.onBeforeCompile(sh);
  assert.ok(kept); assert.ok(ShaderChunk.normal_fragment_maps);
  for (const s of ['vGrainP = position']) assert.ok(sh.vertexShader.includes(s));
  for (const s of ['grainHere.b', 'grainHere.g', 'slope']) assert.ok(sh.fragmentShader.includes(s), s);
});
