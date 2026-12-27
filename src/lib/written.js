// How much of a course exists, counted from its items in src/data/courses.js. An item with an href has a page and one
// without is still to come. tests/courses.test.js keeps that true in both directions, so the labels can't go stale.
export const hasPages = (unit) => unit.items.some((it) => it.href);

export function written(course) {
  const items = (course.units ?? []).flatMap((un) => un.items);
  const lessons = items.filter((it) => it.kind === 'lesson' && it.href).length, planned = items.filter((it) => !it.href).length;
  const label = lessons ? `${lessons} ${lessons === 1 ? 'lesson' : 'lessons'}` : 'No lessons yet';
  return { lessons, planned, label: planned ? `${label} · ${planned} planned` : label };
}
