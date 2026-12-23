// Every icon a course or capstone asks for has been drawn (scripts/art/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { FRAMES, ICONS, PROPS, SIZE } from '../src/lib/art.js';
import { courses } from '../src/data/courses.js';

const file = (n) => new URL(`../public/art/${n}.webp`, import.meta.url);
/** Width and height from a WebP header with alpha (VP8X). */
const size = (url) => { const b = readFileSync(url); assert.equal(b.toString('latin1', 12, 16), 'VP8X'); return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]; };

test('each icon has a still and a full strip', () => {
  for (const n of ICONS) {
    assert.deepEqual(size(file(n)), [SIZE, SIZE], n);
    assert.deepEqual(size(file(`${n}-strip`)), [SIZE, SIZE * FRAMES], `${n}-strip`);
  }
  for (const n of PROPS) assert.deepEqual(size(file(n)), [SIZE, SIZE], n);
  assert.equal(readdirSync(new URL('../public/art/', import.meta.url)).length, ICONS.length * 2 + PROPS.length, 'nothing left over');
});

test('courses only use icons that exist', () => {
  for (const c of courses) assert.ok(ICONS.includes(c.art) && existsSync(file(c.art)), `${c.slug}: ${c.art}`);
});
