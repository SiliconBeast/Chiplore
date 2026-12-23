// Reads every gym problem the way the site does.
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'yaml';
import { applyPatch } from '../../src/lib/gym/patch.js';

const ROOT = new URL('../../src/content/gym/', import.meta.url).pathname;

export function loadGym(kind) {
  return readdirSync(ROOT).filter((f) => f.endsWith('.md')).map((f) => {
    const m = readFileSync(ROOT + f, 'utf8').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    const d = { ...parse(m[1]), slug: f.slice(0, -3), body: m[2] };
    if (d.kind === 'fix') d.broken = applyPatch(d.design, d.bug);
    return d;
  }).filter((d) => !kind || d.kind === kind).sort((a, b) => a.order - b.order);
}
