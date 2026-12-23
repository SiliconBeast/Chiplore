// A gym problem stores the working design and the bug as a small text edit, so the
// broken version can never drift away from the good one.

/** Apply [{ from, to }] edits. Every `from` must appear exactly once, or it throws. */
export function applyPatch(src, edits) {
  return edits.reduce((s, { from, to }) => {
    const n = s.split(from).length - 1;
    if (n !== 1) throw new Error(`"${from}" appears ${n} times in the design. A bug has to match exactly once.`);
    return s.replace(from, () => to);
  }, src);
}

/** Line diff (longest common subsequence): [{ kind: 'same'|'del'|'add', text }]. */
export function lineDiff(before, after) {
  const a = before.replace(/\s+$/, '').split('\n'), b = after.replace(/\s+$/, '').split('\n');
  const eq = (x, y) => x.trimEnd() === y.trimEnd();
  const L = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = eq(a[i], b[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && eq(a[i], b[j])) { out.push({ kind: 'same', text: a[i] }); i++; j++; }
    else if (i < a.length && (j >= b.length || L[i + 1][j] >= L[i][j + 1])) out.push({ kind: 'del', text: a[i++] });
    else out.push({ kind: 'add', text: b[j++] });
  }
  return out;
}

/** Lines touched by a change: a line edited in place counts once. */
export function linesChanged(diff) {
  return Math.max(diff.filter((d) => d.kind === 'del').length, diff.filter((d) => d.kind === 'add').length);
}
