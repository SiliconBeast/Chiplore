// What's on the die: one region per capstone, one per track of the problem bank, and one each for the debugging gym and the proof lab.
// Every graded design in them is a block. Adding a problem or a stage adds its block by itself.
import { capstones } from '../../data/capstones.js';
import { tracks } from '../../data/tracks.js';

/** What a block looks like from above, by its module name: memory, arithmetic, or rows of gates. */
const MEMORY = /^(regfile|regs|tag_store|tags|cache|la_capture|async_fifo|fifo|bram_fifo|stack4|queue|life_board|lru4|synth_player)$/;
const MATH = /^(alu|fir8|fir_serial|moving_avg|synth_voice|life_row|mac|divider|add4|sat_add|popcount8|next_pc)$/;
export const looks = (top) => (MEMORY.test(top) ? 'memory' : MATH.test(top) ? 'math' : 'logic');

/** On the poster, where a capstone's own short name wouldn't read as a thing on a list. */
const NAMES = {
  'serial-console': 'a serial console', 'tiny-synth': 'a synth', 'audio-filter': 'an audio filter', 'riscv-cache': 'a data cache', 'riscv-soc': 'a bus with interrupts', 'riscv-c': 'a CPU that runs C',
  arbiters: 'arbiters', memory: 'memories and FIFOs', cdc: 'clock crossings', gym: 'the debugging gym', prove: 'the proof lab',
};
const named = (id, fallback) => NAMES[id] ?? fallback[0].toLowerCase() + fallback.slice(1);

const stageSlug = (id) => id.split('/').pop().replace(/^\d+-/, '');
const block = (gates, id, { title, top }, href) => ({ id, title, href, gates: gates[id] ?? 60, look: looks(top) });

/**
 * @param {{ stages: object[], problems: object[], gym: object[], proofs?: object[] }} content  { id, title, top, ... } of each
 * @param {Record<string, number>} gates  src/data/chip-gates.json. A design that isn't in it yet gets a middling size.
 */
export function regionsFrom({ stages, problems, gym, proofs = [] }, gates) {
  const order = (a, b) => a.order - b.order;
  return [
    ...capstones.map((c) => ({
      id: c.slug, title: c.title, name: named(c.slug, c.short), href: `/capstones/${c.slug}/`,
      blocks: stages.filter((s) => s.capstone === c.slug).sort((a, b) => a.stage - b.stage).map((s) => ({ ...block(gates, s.id, s, `/capstones/${c.slug}/${stageSlug(s.id)}/`), big: true })),
    })),
    ...tracks.map((t) => ({
      id: t.id, title: t.title, name: named(t.id, t.title), href: `/practice/#${t.id}`,
      blocks: problems.filter((p) => p.track === t.id).sort(order).map((p) => block(gates, p.id, p, `/practice/${p.id}/`)),
    })),
    { id: 'gym', title: 'Debugging gym', name: NAMES.gym, href: '/gym/', blocks: [...gym].sort(order).map((g) => block(gates, `gym/${g.id}`, g, `/gym/${g.id}/`)) },
    { id: 'prove', title: 'Proof lab', name: NAMES.prove, href: '/prove/', blocks: [...proofs].sort((a, b) => a.id.localeCompare(b.id)).map((p) => block(gates, `prove/${p.id}`, p, `/prove/${p.id}/`)) },
  ].filter((r) => r.blocks.length);
}
