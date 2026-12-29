// The regions of the chip, built from the content files the way the page builds them.
import { readFileSync } from 'node:fs';
import { regionsFrom } from '../../src/lib/chip/regions.js';
import { loadStages } from '../capstones/load.js';
import { loadProblems } from '../judge/load.js';
import { loadGym } from '../gym/load.js';
import { loadProofs } from '../formal/load.js';

export const gates = JSON.parse(readFileSync(new URL('../../src/data/chip-gates.json', import.meta.url), 'utf8'));
export const regions = () => regionsFrom({
  stages: loadStages().map((s) => ({ id: s.slug, title: s.title, top: s.top, capstone: s.capstone, stage: s.stage })),
  problems: loadProblems().map((p) => ({ id: `${p.track}/${p.slug}`, title: p.title, top: p.top, track: p.track, order: p.order })),
  gym: loadGym().map((g) => ({ id: g.slug, title: g.title, top: g.top, order: g.order })),
  proofs: loadProofs().map((p) => ({ id: p.slug, title: p.title, top: p.top })),
}, gates);
