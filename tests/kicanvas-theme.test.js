// The board viewer's colours (public/vendor/kicanvas/chiplore-theme.js) and the patch that installs them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import theme from '../public/vendor/kicanvas/chiplore-theme.js';

const bundle = readFileSync(new URL('../public/vendor/kicanvas/kicanvas.js', import.meta.url), 'utf8');

// Witch Hazel, as KiCanvas ships it, lists every colour key its painters read.
function witchHazel() {
  const start = bundle.indexOf('{name:"witchhazel"');
  const end = bundle.search(/\},\w+=\w+;var \w+=\{name:"kicad"/);
  assert.ok(start > 0 && end > start, 'Witch Hazel theme not found in kicanvas.js');
  const src = bundle.slice(start, end + 1).replace(/\b\w+\.from_css\(/g, '(');
  return Function(`return (${src})`)();
}
const keys = (o, pre = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v, `${pre}${k}.`) : [`${pre}${k}`]));

test('the bundle is patched: theme registered as the default, and its background painted', () => {
  assert.ok(bundle.startsWith('import chiploreThemeSrc from "./chiplore-theme.js";'));
  assert.match(bundle, /\/\* chiplore-theme \*\/.*default:\w+\[0\]/);
  assert.match(bundle, /clearColor\(\.\.\.e\.to_array\(\)\)\/\* chiplore-bg \*\//);
});

test('every colour KiCanvas reads has a Chiplore value (none falls back to white)', () => {
  const ours = new Set(keys(theme));
  const missing = keys(witchHazel()).filter((k) => !['name', 'friendly_name'].includes(k) && !ours.has(k));
  assert.deepEqual(missing, []);
});

test('colours come from the locked palette rules', () => {
  const hex = /^#[0-9A-F]{6}([0-9A-F]{2})?$/;
  for (const k of keys(theme)) if (!['name', 'friendly_name'].includes(k)) {
    const v = k.split('.').reduce((o, p) => o[p], theme);
    assert.match(v, hex, `${k} = ${v}`);
  }
  assert.equal(theme.board.background, '#0D131C');
  assert.equal(theme.schematic.background, '#0D131C');
  assert.equal(theme.board.copper.f, '#E7A93A', 'top copper matches <BoardStack />');
  assert.equal(theme.board.edge_cuts, '#3FBF86');
  // Red (#F0697F) only for errors.
  for (const k of keys(theme)) {
    const v = k.split('.').reduce((o, p) => o[p], theme);
    if (v.startsWith('#F0697F')) assert.match(k, /(drc|erc)_error$/, `${k} is red but is not an error`);
  }
});
