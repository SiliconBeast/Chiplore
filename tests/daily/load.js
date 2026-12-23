// Reads the daily bug's designs the way the site does.
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'yaml';

const ROOT = new URL('../../src/content/daily/', import.meta.url).pathname;
export const loadDaily = () => Object.fromEntries(readdirSync(ROOT).filter((f) => f.endsWith('.yaml')).map((f) => [f.slice(0, -5), parse(readFileSync(ROOT + f, 'utf8'))]));
