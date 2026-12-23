// MDX strips two spaces from the start of every line inside code={`...`}, so lessons
// indent those lines by two extra. Without them the page shows flat Verilog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../src/content/lessons/', import.meta.url);

test('Verilog in lessons keeps its indentation', () => {
  let blocks = 0;
  for (const f of readdirSync(root, { recursive: true }).filter((n) => n.endsWith('.mdx'))) {
    for (const [, code] of readFileSync(new URL(f, root), 'utf8').matchAll(/code=\{`([^`]*)`\}/g)) {
      blocks++;
      for (const line of code.split('\n').slice(1)) {
        assert.ok(!line.trim() || line.startsWith('  '), `${f}: indent "${line}" by two extra spaces`);
      }
    }
  }
  assert.ok(blocks > 5, 'found the lessons');
});
