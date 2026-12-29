import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'yaml';

const ROOT = new URL('../../src/content/proofs/', import.meta.url);
export const loadProofs = () => readdirSync(ROOT).filter((f) => f.endsWith('.md')).map((f) => {
  const text = readFileSync(new URL(f, ROOT), 'utf8');
  return { slug: f.slice(0, -3), ...parse(text.match(/^---\n([\s\S]*?)\n---/)[1]) };
});
