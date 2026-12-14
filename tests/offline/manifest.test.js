// scripts/offline.mjs: which files every visitor downloads, and when a cache changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { buildManifest, urlFor } from '../../scripts/offline.mjs';

function site(files) {
  const dir = mkdtempSync(join(tmpdir(), 'chiplore-offline-'));
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), body);
  }
  return dir;
}

const BASIC = {
  'index.html': '<h1>home</h1>',
  'learn/gates/index.html': '<h1>gates</h1>',
  '404.html': 'lost',
  '_astro/page.abc123.js': 'x',
  '_astro/geist.woff2': 'w2',
  '_astro/KaTeX_Main.ttf': 'ttf',
  '_astro/KaTeX_Main.woff': 'woff',
  '_astro/page.abc123.js.map': '{}',
  '_astro/spice.worker-Zz9.js': 'ngspice',
  'engines/yosys/yosys.core.wasm': 'wasm',
  'engines/yosys/VERSION': '0.71',
  'pyodide/pyodide.mjs': 'py',
  'sw.js': 'old worker',
};

test('pages are cached under the URL a browser asks for', () => {
  assert.equal(urlFor('index.html', '/Chiplore/'), '/Chiplore/');
  assert.equal(urlFor('learn/gates/index.html', '/Chiplore/'), '/Chiplore/learn/gates/');
  assert.equal(urlFor('404.html', '/Chiplore/'), '/Chiplore/404.html');
});

test('the shell holds pages and small assets; engines, maps and fallback fonts stay out', () => {
  const dir = site(BASIC);
  try {
    const m = buildManifest(dir, '/Chiplore/');
    const shell = m.shell.files.map(([u]) => u);
    for (const u of ['/Chiplore/', '/Chiplore/learn/gates/', '/Chiplore/404.html', '/Chiplore/_astro/page.abc123.js', '/Chiplore/_astro/geist.woff2', '/Chiplore/offline-manifest.json']) assert.ok(shell.includes(u), u);
    const out = /\.(ttf|woff|map)$|sw\.js$|spice|\/engines\/|\/pyodide\/|VERSION$/;
    assert.deepEqual(shell.filter((u) => out.test(u)), []);
    const byId = Object.fromEntries(m.engines.map((e) => [e.id, e.files.map(([u]) => u)]));
    assert.deepEqual(byId.yosys, ['/Chiplore/engines/yosys/yosys.core.wasm']);
    assert.deepEqual(byId.cocotb, ['/Chiplore/pyodide/pyodide.mjs']);
    assert.deepEqual(byId.ngspice, ['/Chiplore/_astro/spice.worker-Zz9.js']);
    assert.ok(!byId.kicanvas, 'an engine with no files is left out');
    for (const g of [m.shell, ...m.engines]) assert.equal(g.cache, `chiplore-${g.id}-${g.hash}`);
  } finally { rmSync(dir, { recursive: true }); }
});

test('a lesson edit changes the shell cache and nothing else', () => {
  const a = site(BASIC);
  const b = site({ ...BASIC, 'learn/gates/index.html': '<h1>gates, fixed typo</h1>' });
  try {
    const ma = buildManifest(a), mb = buildManifest(b);
    assert.notEqual(ma.shell.cache, mb.shell.cache);
    assert.notEqual(ma.version, mb.version);
    assert.deepEqual(ma.engines.map((e) => e.cache), mb.engines.map((e) => e.cache));
    assert.deepEqual(buildManifest(a), ma, 'same files, same manifest');
  } finally { rmSync(a, { recursive: true }); rmSync(b, { recursive: true }); }
});

test('a big file with no engine fails the build instead of landing on every first visit', () => {
  const dir = site({ ...BASIC, '_astro/huge.js': Buffer.alloc(3_000_000) });
  try {
    assert.throws(() => buildManifest(dir), /huge\.js \(3\.0 MB\)/);
  } finally { rmSync(dir, { recursive: true }); }
});
