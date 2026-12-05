// Reads every problem file the same way the site does (frontmatter + body).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from 'yaml';

const ROOT = new URL('../../src/content/problems/', import.meta.url).pathname;

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.md') ? [p] : [];
  });
}

export function loadProblems() {
  return walk(ROOT).map((file) => {
    const src = readFileSync(file, 'utf8');
    const m = src.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    if (!m) throw new Error(`${file}: no frontmatter`);
    const data = parse(m[1]);
    const slug = relative(ROOT, file).replace(/\.md$/, '').split('/').pop();
    return { ...data, slug, body: m[2], file };
  });
}
