// The pipelined CPU as 11,000 placed gates, for "Follow the electron". Built from the capstone's own
// solutions, like cpu.json.js, so it's the CPU learners are graded on. docs/electron.md says how.
import { getCollection } from 'astro:content';
import { toGates } from '../../lib/electron/synth.js';
import { place } from '../../lib/electron/place.js';
import { pack } from '../../lib/electron/pack.js';

export async function GET() {
  const last = (await getCollection('capstones', (s) => s.id === 'riscv-pipeline/05-pipelined-cpu'))[0];
  const parts = await getCollection('capstones', (s) => last.data.uses.includes(s.id) || (s.data.capstone === 'riscv-pipeline' && s.data.stage < 5 && s.data.top !== 'five_stages'));
  const all = [...parts, last], g = await toGates(Object.fromEntries(all.map((s) => [`${s.data.top}.v`, s.data.solution])));
  // The parts go along too: someone who has only written some of their own gets ours for the rest.
  const files = all.map((s) => ({ id: s.id, top: s.data.top, code: s.data.solution }));
  return new Response(JSON.stringify({ ...pack(g, place(g)), files }), { headers: { 'Content-Type': 'application/json' } });
}
