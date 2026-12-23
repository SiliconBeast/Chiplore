// Friendly errors. Two sources:
//  1. Yosys diagnostics, rewritten into plain language (the raw text stays one click away).
//  2. A few checks of our own for things Yosys accepts but that bite beginners.

const TOKENS = {
  TOK_ENDMODULE: 'endmodule', TOK_MODULE: 'module', TOK_ID: 'a name', TOK_END: 'end', TOK_BEGIN: 'begin',
  TOK_ELSE: 'else', TOK_IF: 'if', TOK_ALWAYS: 'always', TOK_ASSIGN: 'assign', TOK_ENDCASE: 'endcase',
  TOK_CASE: 'case', TOK_INPUT: 'input', TOK_OUTPUT: 'output', TOK_WIRE: 'wire', TOK_REG: 'reg',
  TOK_CONSTVAL: 'a number', TOK_POSEDGE: 'posedge', TOK_NEGEDGE: 'negedge', OP_LE: '<=', OP_EQ: '==',
  TOK_INTEGER: 'integer', TOK_PARAMETER: 'parameter', TOK_LOCALPARAM: 'localparam',
};
const tok = (t) => TOKENS[t] ?? t.replace(/^'(.*)'$/, '$1');
const clean = (s) => s.replace(/\\([A-Za-z_][\w$]*)/g, '$1').replace(/`|'/g, '');
const lastName = (s) => clean(s).split('.').pop();

/** Rules: first match with something to say wins. Each returns { title, detail, line? }, or null to pass, given the regex match, the line and the source lines. */
const RULES = [
  [/syntax error, unexpected end of file/, () => ({
    title: 'The file ends before the module does',
    detail: "Yosys reached the end while still inside something. Look for a missing endmodule, a begin without its end, or a case without endcase.",
  })],
  // The usual one. Yosys only notices at the next word, so point at the line that needs it.
  [/syntax error, unexpected/, (m, line, src) => {
    const at = line ? unfinishedLine(src, line) : null;
    return at && { title: `Line ${at} needs a semicolon`, detail: `The statement on line ${at} never ends, so Yosys read straight on into line ${line} and got lost there.`, line: at };
  }],
  [/syntax error, unexpected TOK_ENDMODULE/, (m, line, src) => ({
    title: 'Something is unfinished right before endmodule',
    detail: 'Usually the statement above it is missing its semicolon, or a begin/case was never closed.',
    line: prevCodeLine(src, line),
  })],
  [/syntax error, unexpected OP_LE/, (m, line, src) => ({
    title: 'Unexpected <=',
    detail: "Two statements under one if/else need begin ... end around them. Without it, only the first statement belongs to the if, and the else after it has nothing to attach to.",
  })],
  [/syntax error, unexpected TOK_ELSE/, () => ({
    title: 'This else has no if to belong to',
    detail: "The if before it already ended. If the if branch has more than one statement, wrap them in begin ... end. Also check for a stray semicolon right after if (...).",
  })],
  [/syntax error, unexpected ([A-Z_]+|'.'|\S+)/, (m, line, src) => ({
    title: `Yosys got lost at ${tok(m[1])}`,
    detail: `The mistake is often on the line before: a missing semicolon, an unclosed parenthesis, or a missing begin/end.`,
  })],
  [/Identifier [`']?\\?(\S+?)'? is implicitly declared/, (m) => ({
    title: `${clean(m[1])} is used but never declared`,
    detail: `Typo? Verilog quietly invents a 1-bit wire for names it doesn't know, which is almost never what you meant. Declare it, or fix the spelling.`,
  })],
  [/reg '\\?(\S+?)' is assigned in a continuous assignment/, (m) => ({
    title: `${clean(m[1])} is a reg but driven by assign`,
    detail: 'assign drives wires. Either declare it as wire (or logic), or move the logic into an always block.',
  })],
  [/wire '\\?(\S+?)' is assigned in a block/, (m) => ({
    title: `${clean(m[1])} is a wire but assigned inside always`,
    detail: 'Anything assigned in an always block must be declared reg (or logic in SystemVerilog). It still becomes a plain wire if the block is combinational; the keyword is just bookkeeping.',
  })],
  [/Latch inferred for signal `?(\S+?)'? from process/, (m) => ({
    title: `${lastName(m[1])} turned into a latch`,
    detail: "In a combinational always block, some path leaves it unassigned, so the hardware has to remember the old value. Give it a default value at the top of the block, or add the missing else / default case.",
  })],
  [/multiple conflicting drivers for (\S+?):?$/m, (m) => ({
    title: `${lastName(m[1])} is driven from two places`,
    detail: 'Every signal gets exactly one owner: one always block or one assign. Merge the logic into a single block.',
  })],
  [/Replacing memory \\?(\S+?) with list of registers/, (m) => ({
    severity: 'info',
    title: `${lastName(m[1])} became plain registers`,
    detail: 'You declared an array, and because every entry is read or written in parallel, Yosys builds it from ordinary flip-flops instead of a memory block. That is what you want here. Nothing to fix.',
  })],
  [/found logic loop in module/, () => ({
    title: 'Combinational loop',
    detail: "A signal feeds back into itself with no flip-flop in between. Real hardware would oscillate or freeze. Usually one signal in the loop was meant to be a register.",
  })],
  [/Wire (\S+) is used but has no driver/, (m) => ({
    title: `${lastName(m[1])} is never driven`,
    detail: "Nothing assigns it, so it floats as x. Did you forget an assign, or assign a differently-named signal?",
  })],
  [/Module [`']?\\?(\S+?)'? (?:referenced|is not part of the design)/, (m) => ({
    title: `Can't find module ${clean(m[1])}`,
    detail: 'Check the spelling of the module name, and that it lives in this file.',
  })],
  [/is not declared|Identifier .* not declared|is not a port/i, (m, line, src, raw) => ({
    title: 'A name is not declared',
    detail: clean(raw),
  })],
];

/** The line above an error, if it's an assignment or declaration that plainly stops short of its semicolon. */
function unfinishedLine(src, line) {
  const code = stripComments(src.join('\n')).split('\n');
  let i = line - 2;
  while (i >= 0 && !code[i].trim()) i--;
  if (i < 0) return null;
  const text = code[i].trim();
  if (!/[\w)\]}'"]$/.test(text) || /\b(begin|end|else|endcase)$/.test(text)) return null;
  // Every bracket closed on the line, or it may simply carry on below.
  if ((text.match(/[([{]/g) ?? []).length !== (text.match(/[)\]}]/g) ?? []).length) return null;
  const statement = text.replace(/^(?:always(?:_ff)?\s*@\s*(?:\*|\([^)]*\))\s*|always_comb\s+)?(?:(?:end\s+)?else\s+)?(?:if\s*\((?:[^()]|\([^()]*\))*\)\s*)?(?:[\w']+\s*:\s*)?/, '');
  // A line starting with ? or : or an operator below means the expression goes on.
  if (/^\s*[?:&|^+\-*/=]/.test(code[line - 1] ?? '')) return null;
  const assigns = /^(?:assign\s+)?(?:[A-Za-z_]\w*(?:\[[^\]]*\])*|\{[^}]*\})\s*<?=[^=]/.test(statement);
  const declares = /^(?:wire|reg|logic|integer|localparam)\b/.test(statement);
  return assigns || declares ? i + 1 : null;
}

function prevCodeLine(src, line) {
  for (let i = line - 2; i >= 0; i--) if (src[i] && src[i].trim() && !src[i].trim().startsWith('//')) return i + 1;
  return line;
}

/**
 * Turn simulator diagnostics into friendly ones.
 * @param {{file?:string, line?:number, severity:string, message:string}[]} diagnostics
 * @param {string} code learner's source
 */
export function explain(diagnostics, code = '') {
  const src = code.split('\n');
  const out = [];
  const seen = new Set();
  for (const d of diagnostics ?? []) {
    const raw = String(d.message ?? '').replace(/\x1b\[[0-9;]*m/g, '').trim();
    let f = null;
    for (const [re, fn] of RULES) {
      const m = raw.match(re);
      if (m) f = fn(m, d.line, src, raw);
      if (f) break;
    }
    if (!f) f = { title: d.severity === 'error' ? 'Yosys reported an error' : 'Yosys has a warning', detail: raw };
    const item = { severity: f.severity ?? (d.severity === 'error' ? 'error' : d.severity === 'info' ? 'info' : 'warning'), line: f.line ?? d.line ?? null, title: f.title, detail: f.detail, raw };
    const key = `${item.title}|${item.line}`;
    if (!seen.has(key)) { seen.add(key); out.push(item); }
  }
  return out;
}

/** Verilator's errors, with the commonest one reworded and pointed at the right line. */
export function explainVerilator(diagnostics, code) {
  const src = stripComments(code).split('\n');
  return diagnostics.filter((d) => d.message !== 'Cannot continue').map((d) => {
    if (!d.line || !/^syntax error, unexpected .*expecting ';'$/.test(d.message)) return d;
    const line = prevCodeLine(src, d.line);
    return line === d.line ? d : { ...d, line, message: `Line ${line} needs a semicolon.` };
  });
}

/** Strip comments but keep line numbers. */
function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
}
const lineOf = (code, index) => code.slice(0, index).split('\n').length;

/**
 * Our own checks, before Yosys runs. Cheap regex work: these are nudges, not proofs,
 * so they never fail a submission on their own (except a wrong module name).
 */
export function lint(code, { top } = {}) {
  const c = stripComments(code);
  const out = [];
  const mods = [...c.matchAll(/\bmodule\s+([A-Za-z_]\w*)/g)];
  if (!mods.length) {
    out.push({ severity: 'error', line: 1, title: 'No module found', detail: `The grader looks for "module ${top ?? '...'}". Did the first line get deleted?` });
  } else if (top && !mods.some((m) => m[1] === top)) {
    const m = mods[0];
    out.push({ severity: 'error', line: lineOf(c, m.index), title: `The module must be called ${top}`, detail: `The grader looks for module ${top}, and this file defines ${mods.map((x) => x[1]).join(', ')}. Rename it back and keep the port names from the table.` });
  }

  // Walk always blocks: find "always ... @(...)" headers and the statement region until the next always/assign/endmodule.
  const re = /\b(always_ff|always_comb|always_latch|always)\b\s*(@\s*(\([^)]*\)|\*))?/g;
  let m;
  const starts = [];
  while ((m = re.exec(c))) starts.push({ kw: m[1], sens: m[3] ?? m[2] ?? '', index: m.index, after: re.lastIndex });
  for (let i = 0; i < starts.length; i++) {
    const s = starts[i];
    const stop = c.slice(s.after).search(/\b(always|always_ff|always_comb|assign|endmodule)\b/);
    // Blank out declarations after the block (wire x = ...) and for (...) headers, keeping positions:
    // their = and <= aren't assignments to registers.
    const body = c.slice(s.after, stop < 0 ? undefined : s.after + stop)
      .replace(/\b(wire|reg|logic|integer|localparam|parameter)\b[^;]*;|\bfor\s*\([^)]*\)/g, (m) => m.replace(/[^\n]/g, ' '));
    const clocked = s.kw === 'always_ff' || /\b(posedge|negedge)\b/.test(s.sens);
    const comb = s.kw === 'always_comb' || /^\s*\*\s*$|^\(\s*\*\s*\)$/.test(s.sens.trim());
    if (clocked) {
      const b = body.match(/(^|[^<>=!])=(?!=)/m);
      if (b) out.push({ severity: 'warning', line: lineOf(c, s.after + b.index + b[1].length), title: 'Blocking = in a clocked block', detail: 'Use <= for registers in always @(posedge clk). With =, the order of your lines starts to matter, and simulation can disagree with the hardware you get.' });
    } else if (comb) {
      const b = body.match(/<=/);
      if (b) {
        // <= inside an if (a <= b) comparison is fine; only flag statement-position <=.
        const st = body.match(/(^|[;\n]|\bbegin\b|\belse\b|\)\s*)\s*[A-Za-z_][\w\[\]:]*\s*<=/m);
        if (st) out.push({ severity: 'warning', line: lineOf(c, s.after + st.index + st[0].length - 2), title: 'Non-blocking <= in a combinational block', detail: 'In always @(*), use = . With <=, later lines read the old value, so the block can need several passes to settle and simulation gets confusing.' });
      }
    }
  }
  const init = c.match(/\binitial\b/);
  if (init) out.push({ severity: 'info', line: lineOf(c, init.index), title: 'initial blocks are not reset', detail: 'An initial block sets a starting value in simulation and on most FPGAs, but a real chip powers up in a random state. The grader respects it, but use the reset if the problem gives you one.' });
  const delay = c.match(/#\s*\d/);
  if (delay) out.push({ severity: 'info', line: lineOf(c, delay.index), title: 'Delays are ignored', detail: 'Synthesis throws away #delays, and so does the grader. Timing in hardware comes from the clock.' });
  return out;
}
