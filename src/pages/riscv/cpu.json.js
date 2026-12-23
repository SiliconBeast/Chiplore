// The reference CPU as a netlist, so the lessons can run it without downloading Yosys.
// Built from the capstone's own solutions, so it can't drift from what learners are graded on.
import { getCollection } from 'astro:content';
import { elaborate } from '../../sim/index.js';

export async function GET() {
  const stages = await getCollection('capstones', (s) => s.data.capstone === 'riscv-cpu');
  const r = await elaborate({ files: Object.fromEntries(stages.map((s) => [`${s.data.top}.v`, s.data.solution])), top: 'cpu' });
  if (!r.ok) throw new Error(`The reference CPU doesn't build: ${r.diagnostics.map((d) => d.message).join('; ')}`);
  return new Response(JSON.stringify(r.netlist), { headers: { 'Content-Type': 'application/json' } });
}
