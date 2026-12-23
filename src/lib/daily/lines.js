// Which lines of a design can be the broken one, and which signals each of them decides.
// A line that sets something decides that signal. An if or case decides everything inside it.
// A constant decides whatever is worked out from it. Written for the small designs in
// src/content/daily, one statement per line; it isn't a Verilog parser.

const code = (line) => line.replace(/\/\/.*$/, '');
const words = (s) => s.match(/[A-Za-z_]\w*/g) ?? [];

/** Signals a single line assigns or declares. */
function sets(line) {
  const s = code(line), out = [];
  const decl = s.match(/^\s*(?:reg|wire)\b\s*(?:signed\b\s*)?(?:\[[^\]]*\]\s*)?([^=;]*)/);
  if (decl) return words(decl[1].replace(/\[[^\]]*\]/g, ''));
  const assign = s.match(/^\s*assign\s+(\w+)/);
  if (assign) return [assign[1]];
  // Statement position: the start of the line, or after ), begin, else, a case label or a semicolon.
  for (const m of s.matchAll(/(?:^|\)|\bbegin\b|\belse\b|:|;)\s*([A-Za-z_]\w*)(?:\s*\[[^\]]*\])?\s*(<=|=)(?!=)/g)) out.push(m[1]);
  return out;
}

/** The line a block opened on line i ends on. */
function closes(lines, i) {
  let depth = 0;
  for (let k = i; k < lines.length; k++) {
    for (const w of words(code(lines[k]))) {
      if (w === 'begin' || w === 'case') depth++;
      else if (w === 'end' || w === 'endcase') { if (k > i || depth > 0) depth--; if (k > i && depth === 0) return k; }
    }
  }
  return lines.length - 1;
}

/** [{ n: line number from 1, signals: [...] }] for every line a player can point at. */
export function suspects(src) {
  const lines = src.replace(/\s+$/, '').split('\n'), out = [];
  const body = lines.findIndex((l) => /^\s*\);/.test(l)) + 1;
  const list = lines.map((l, i) => (i < body ? [] : sets(l)));
  lines.forEach((line, i) => {
    if (i < body) return;
    const s = code(line);
    let signals = list[i];
    const constant = s.match(/^\s*localparam\s+(.*)/);
    if (constant) {
      const names = [...constant[1].matchAll(/(\w+)\s*=/g)].map((m) => m[1]);
      signals = lines.flatMap((l, k) => (k !== i && words(code(l)).some((w) => names.includes(w)) ? (list[k].length ? list[k] : inside(k)) : []));
    } else if (!signals.length && /\b(if|case)\b/.test(s)) signals = inside(i);
    if (signals.length) out.push({ n: i + 1, signals: [...new Set(signals)] });
  });
  return out;

  function inside(i) {
    // "end else if (...) begin": the end belongs to the block before.
    const own = lines.slice(); own[i] = own[i].replace(/^\s*end\b/, '');
    return list.slice(i + 1, closes(own, i)).flat();
  }
}
