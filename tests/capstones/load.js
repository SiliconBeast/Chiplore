// Reads every capstone stage the way the site does, and attaches each stage's
// reference library (the solutions of the earlier stages in the same capstone).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { refLibrary } from '../../src/data/capstones.js';

const ROOT = new URL('../../src/content/capstones/', import.meta.url).pathname;

export function loadStages() {
  const out = [];
  for (const dir of readdirSync(ROOT)) {
    const stages = readdirSync(join(ROOT, dir)).filter((f) => f.endsWith('.md')).map((f) => {
      const src = readFileSync(join(ROOT, dir, f), 'utf8');
      const m = src.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
      if (!m) throw new Error(`${dir}/${f}: no frontmatter`);
      return { ...parse(m[1]), slug: `${dir}/${f.replace(/\.md$/, '')}`, body: m[2], file: f };
    });
    for (const s of stages) out.push({ ...s, refLibrary: refLibrary(stages, s.stage) });
  }
  return out.sort((a, b) => a.capstone.localeCompare(b.capstone) || a.stage - b.stage);
}
