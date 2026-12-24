// The names that tie the site together: a skill is stored under its name, so a typo quietly loses a student's progress.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { courses, roadmaps, skillId } from '../src/data/courses.js';
import { capstones } from '../src/data/capstones.js';
import { tracks } from '../src/data/tracks.js';
import { cards } from '../src/data/review.js';

const root = new URL('../src/', import.meta.url);
const files = (dir) => readdirSync(new URL(dir, root), { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.mdx?$/.test(f.name)).map((f) => `${f.parentPath}/${f.name}`);
const taught = new Set(courses.flatMap((c) => c.units ?? []).flatMap((un) => un.skills));

test('every skill a problem, stage or lesson counts towards belongs to a course', () => {
  const used = [...capstones, ...tracks].flatMap((x) => x.skills ?? []);
  for (const f of ['content/problems', 'content/gym', 'content/capstones', 'content/lessons'].flatMap(files)) {
    const text = readFileSync(f, 'utf8');
    const list = text.match(/^skills: (\[.*\])$/m);
    if (list) used.push(...JSON.parse(list[1].replace(/'/g, '"')));
    used.push(...[...text.matchAll(/\bskill="([^"]+)"/g)].map((m) => m[1]));
  }
  assert.ok(used.length > 80, `only found ${used.length}`);
  assert.deepEqual([...new Set(used)].filter((s) => !taught.has(s)), []);
  assert.deepEqual(Object.keys(cards).filter((id) => ![...taught].some((s) => skillId(s) === id)), []);
});

test('a skill two courses share is the same skill in both', () => {
  // Skills are stored by name. These are taught twice on purpose; anything else with a shared name needs its own.
  const shared = ['Standard cells', 'Pin constraints', 'UART', 'Open toolchain'];
  const seen = new Map();
  for (const c of courses) for (const s of new Set((c.units ?? []).flatMap((un) => un.skills))) seen.set(s, [...(seen.get(s) ?? []), c.slug]);
  assert.deepEqual([...seen].filter(([s, where]) => where.length > 1 && !shared.includes(s)), []);
});

test('roadmap units are course skills, apart from the ones marked as not written yet', () => {
  for (const r of roadmaps) for (const s of r.stages) for (const name of s.units) {
    assert.equal(taught.has(name), !(r.planned ?? []).includes(name), `${r.id}: ${name}`);
  }
});

test('roadmap projects point at capstones and lessons that exist', () => {
  for (const p of roadmaps.flatMap((r) => r.projects)) {
    assert.ok(p.name);
    if (!p.href) continue;
    const [, kind, a, b] = p.href.split('/');
    if (kind === 'capstones') assert.ok(capstones.some((c) => c.slug === a), p.href);
    else assert.ok(existsSync(new URL(`content/lessons/${a}/${b}.mdx`, root)), p.href);
  }
});
