// The names that tie the site together: a skill is stored under its name, so a typo quietly loses a student's progress.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { courses, roadmaps, skillId } from '../src/data/courses.js';
import { capstones } from '../src/data/capstones.js';
import { tracks } from '../src/data/tracks.js';
import { cards } from '../src/data/review.js';
import { drills } from '../src/data/drills.js';
import { written } from '../src/lib/written.js';

const root = new URL('../src/', import.meta.url);
const files = (dir) => readdirSync(new URL(dir, root), { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.mdx?$/.test(f.name)).map((f) => `${f.parentPath}/${f.name}`);
const taught = new Set(courses.flatMap((c) => c.units ?? []).flatMap((un) => un.skills));

test('every skill a problem, stage or lesson counts towards belongs to a course', () => {
  const used = [...capstones, ...tracks].flatMap((x) => x.skills ?? []);
  for (const f of ['content/problems', 'content/gym', 'content/proofs', 'content/capstones', 'content/lessons'].flatMap(files)) {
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

/** Skills with something to pass: a no-code exercise, a graded problem, a gym problem or a capstone stage. */
function earnable() {
  const out = new Set(drills.map((d) => d.skill));
  const list = (text) => JSON.parse((text.match(/^skills: (\[.*\])$/m)?.[1] ?? '[]').replace(/'/g, '"'));
  for (const f of ['content/problems', 'content/gym', 'content/proofs', 'content/capstones'].flatMap(files)) {
    const text = readFileSync(f, 'utf8'), own = list(text);
    const track = tracks.find((t) => t.id === text.match(/^track: (\S+)$/m)?.[1]);
    for (const s of own.length ? own : track?.skills ?? []) out.add(s);
  }
  for (const s of capstones.flatMap((c) => c.skills ?? [])) out.add(s);
  return out;
}

test('every digital logic and FPGA skill has an exercise that can earn it', () => {
  const can = earnable();
  for (const slug of ['digital-logic', 'fpga']) {
    const skills = courses.find((c) => c.slug === slug).units.flatMap((un) => un.skills);
    assert.deepEqual(skills.filter((s) => !can.has(s)), [], slug);
  }
});

test('each no-code exercise has a page, and is in the unit that teaches its skill', () => {
  for (const d of drills) {
    const { units } = courses.find((c) => c.slug === (d.course ?? 'digital-logic'));
    assert.ok(existsSync(new URL(`pages/practice/${d.id}.astro`, root)), d.id);
    const un = units[d.unit - 1];
    assert.ok(un.skills.includes(d.skill), `${d.id}: ${d.skill} isn't in unit ${d.unit}`);
    assert.equal(un.items.find((it) => it.href === `/practice/${d.id}/`)?.title, d.title);
  }
});

test('every lesson is on a course page, so nothing written is still called planned', () => {
  const listed = new Set(courses.flatMap((c) => c.units ?? []).flatMap((un) => un.items).map((it) => it.href));
  const lessons = files('content/lessons').map((f) => `/learn/${f.split('content/lessons/')[1].replace(/\.mdx$/, '')}/`);
  assert.ok(lessons.length > 50);
  assert.deepEqual(lessons.filter((href) => !listed.has(href)), [], 'add the href to its item in src/data/courses.js');
});

test('course labels count what is written and what is planned', () => {
  const lesson = { kind: 'lesson', href: '/learn/a/b/' }, planned = { kind: 'lesson' };
  const label = (...items) => written({ units: [{ items: items.slice(0, 1) }, { items: items.slice(1) }] }).label;
  assert.equal(label(lesson, planned, { kind: 'practice' }), '1 lesson · 2 planned');
  assert.equal(label(lesson, lesson, { kind: 'lab', href: '/board/' }), '2 lessons');
  assert.equal(label({ kind: 'lab', href: '/board/' }, planned), 'No lessons yet · 1 planned');
  assert.equal(written({}).label, 'No lessons yet');
});

test('course pages link to lessons, problems and gym problems that exist', () => {
  const missing = courses.flatMap((c) => c.units ?? []).flatMap((un) => un.items).filter((it) => {
    const [, kind, ...rest] = (it.href ?? '').split('/').filter((x, i) => x || !i);
    if (kind === 'learn') return !existsSync(new URL(`content/lessons/${rest.join('/')}.mdx`, root));
    if (kind === 'gym' && rest.length) return !existsSync(new URL(`content/gym/${rest[0]}.md`, root));
    if (kind === 'prove') return !existsSync(new URL(`content/proofs/${rest[0]}.md`, root));
    if (kind === 'practice') return !(existsSync(new URL(`content/problems/${rest.join('/')}.md`, root)) || drills.some((d) => d.id === rest[0]));
    return false;
  });
  assert.deepEqual(missing.map((it) => it.href), []);
});
