// What a set of placed blocks adds up to.
/** @returns {{ blocks: number, of: number, gates: number, done: object[] }} */
export function tally(plan, placed) {
  const all = plan.flatMap((r) => r.blocks), on = all.filter((b) => placed.has(b.id));
  return { blocks: on.length, of: all.length, gates: on.reduce((n, b) => n + b.gates, 0), done: plan.filter((r) => r.blocks.every((b) => placed.has(b.id))) };
}
export const count = (region, placed) => region.blocks.filter((b) => placed.has(b.id)).length;
export const nextBlock = (region, placed) => region.blocks.find((b) => !placed.has(b.id)) ?? null;
