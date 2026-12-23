// How far to indent a line, and which `end` closes which `begin`. Plain string work with
// no editor in it, so tests/editor can check it in Node.
//
// Verilog has no brackets around its blocks, so both answers come from one walk over the
// words: openers go on a stack, closers take them off.

/** Opener → the words that close it. */
const PAIRS = {
  begin: ['end'], case: ['endcase'], casez: ['endcase'], casex: ['endcase'], fork: ['join', 'join_any', 'join_none'],
  module: ['endmodule'], interface: ['endinterface'], package: ['endpackage'], function: ['endfunction'], task: ['endtask'],
  class: ['endclass'], covergroup: ['endgroup'], property: ['endproperty'], sequence: ['endsequence'],
  generate: ['endgenerate'], clocking: ['endclocking'], '(': [')'], '[': [']'], '{': ['}'],
};
const CLOSERS = new Set(Object.values(PAIRS).flat());
export const INDENT_ON = /^\s*(?:end|endcase|endmodule|endinterface|endpackage|endfunction|endtask|endclass|endgroup|endproperty|endsequence|endgenerate|join|join_any|join_none|else|[)\]}])$/;

const blank = (m) => m.replace(/[^\n]/g, ' ');
/** Comments and strings turned to spaces, so every other character keeps its place. */
export const stripVerilog = (src) => src.replace(/\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:[^"\\\n]|\\.)*"?/g, blank);

/** Words that look like openers but declare or refer instead: `disable fork`, `assert property`, `extern function`. */
function opens(word, before) {
  if (word === 'fork') return !/\b(disable|wait)\s+$/.test(before);
  if (word === 'property' || word === 'sequence') return !/\b(assert|assume|cover|restrict)\s+$/.test(before);
  if (word === 'interface') return !/\bvirtual\s+$/.test(before);
  if (word === 'class') return !/\btypedef\s+$/.test(before);
  if (word === 'function' || word === 'task') return !/\b(extern|import|export|pure)\b[^;]*$/.test(before);
  return true;
}

/** Every opener and closer up to `end`, paired: { open, close }, each { word, from, to } or null. */
export function blocks(src, end = src.length) {
  const code = stripVerilog(src).slice(0, end);
  const stack = [], out = [];
  for (const m of code.matchAll(/[A-Za-z_$`][\w$]*|[()[\]{}]/g)) {
    const word = m[0], at = { word, from: m.index, to: m.index + word.length };
    if (Object.hasOwn(PAIRS, word) && opens(word, code.slice(Math.max(0, m.index - 80), m.index))) {
      const b = { open: at, close: null };
      stack.push(b); out.push(b);
    } else if (CLOSERS.has(word)) {
      // A closer that doesn't fit the top means something is missing in between: skip to the opener it does fit.
      let i = stack.length - 1;
      while (i >= 0 && !PAIRS[stack[i].open.word].includes(word)) i--;
      if (i < 0) out.push({ open: null, close: at });
      else { stack[i].close = at; stack.length = i; }
    }
  }
  return { all: out, open: stack };
}

/** The begin/end (or case/endcase, module/endmodule ...) pair with the cursor on one of its words. */
export function pairAt(src, pos) {
  const on = (t) => t && t.from <= pos && pos <= t.to;
  return blocks(src).all.find((b) => /^\w/.test((b.open ?? b.close).word) && (on(b.open) || on(b.close))) ?? null;
}

const lead = (line) => /^[ \t]*/.exec(line)[0].replace(/\t/g, '  ').length;
/** A line that promises one more statement: `if (x)`, `else`, `always @(posedge clk)`, `2'b01:`. */
const HANGING = /^\s*(?:(?:end\s+)?else\b(?:\s*if\s*\(.*\))?|(?:if|for|foreach|while|repeat)\s*\(.*\)|always(?:_ff)?\s*@\s*(?:\*|\(.*\))|always_comb|always_latch|initial|final|forever|[\w'?,\s]+:)\s*$/;

function verilogIndent(before, line, unit) {
  const src = before.join('\n');
  const code = stripVerilog(src).split('\n');
  const starts = [0];
  for (const l of before) starts.push(starts.at(-1) + l.length + 1);
  const lineAt = (pos) => { let i = starts.findIndex((s) => s > pos); return i < 0 ? before.length - 1 : i - 1; };
  const { open } = blocks(src);
  const top = open.at(-1);

  const first = /^\s*([A-Za-z_]\w*|[)\]}])/.exec(line)?.[1];
  if (first && CLOSERS.has(first)) {
    const mate = [...open].reverse().find((b) => PAIRS[b.open.word].includes(first));
    if (mate) return lead(before[lineAt(mate.open.from)]);
  }
  const base = top ? lead(before[lineAt(top.open.from)]) + unit : 0;
  let p = code.length - 1;
  while (p >= 0 && !code[p].trim()) p--;
  if (p < 0) return base;
  // One statement hangs off an if, an else or an always with no begin.
  // Compare with the block's own depth: a header inside a deeper bracket doesn't count.
  const inBracket = top && /[([{]/.test(top.open.word);
  if (!inBracket && HANGING.test(code[p]) && !(first === 'begin' && !/:\s*$/.test(code[p]))) return lead(before[p]) + unit;
  if (first === 'begin' && HANGING.test(code[p])) return lead(before[p]);
  if (first === 'else') {
    // Line up with the nearest if at this depth or shallower.
    for (let i = p; i >= 0 && (!top || i >= lineAt(top.open.from)); i--) if (/^\s*(?:(?:end\s+)?else\s+)?if\b/.test(code[i]) && lead(before[i]) <= lead(before[p])) return lead(before[i]);
  }
  return base;
}

function pythonIndent(before, unit) {
  let p = before.length - 1;
  while (p >= 0 && !before[p].trim()) p--;
  if (p < 0) return 0;
  const line = before[p].replace(/#.*$/, '').trimEnd();
  if (/:$/.test(line)) return lead(line) + unit;
  if (/[([{]$/.test(line)) return lead(line) + unit;
  if (/^\s*(return|pass|break|continue|raise)\b/.test(line)) return Math.max(0, lead(line) - unit);
  return lead(line);
}

/**
 * Spaces for a line, given the lines above it.
 * @param {string[]} before  the lines above
 * @param {string} line      what the line holds so far
 * @param {'verilog'|'sv'|'python'|'asm'} lang
 */
export function indentFor(before, line = '', lang = 'verilog') {
  if (lang === 'python') return pythonIndent(before, 4);
  if (lang === 'asm') return /^\s*[\w.]+:/.test(line) || !before.length ? 0 : /^\s*[\w.]+:\s*(#.*)?$/.test(before.at(-1)) ? 2 : lead(before.at(-1));
  return verilogIndent(before, line, 2);
}
