// Tokenizer for the SystemVerilog subset that Chiplore's teaching simulator runs.
// Tokens: { t: kind, v: text, line, col }. Kinds: id, sys ($name), num, str, op, kw, eof.
// Numbers keep their parsed value: { value (number|null for X), width (null = unsized), signed }.

export class SvError extends Error {
  constructor(message, line, col, extra = {}) {
    super(message);
    this.line = line;
    this.col = col;
    Object.assign(this, extra);
  }
}

const KEYWORDS = new Set(`module endmodule interface endinterface modport class endclass extends function endfunction task endtask
begin end fork join join_any join_none if else case casez casex endcase default for foreach repeat while do forever return break continue
initial always always_comb always_ff final assign posedge negedge or and not iff
logic bit int integer byte shortint longint reg wire string void event mailbox enum typedef struct packed signed unsigned
rand randc constraint solve before dist inside soft with new null this super virtual local protected static automatic const pure extern
input output inout ref
covergroup endgroup coverpoint cross bins ignore_bins illegal_bins wildcard binsof intersect option type_option
property endproperty sequence endsequence assert assume cover expect disable intersect throughout within first_match
wait parameter localparam unique priority`.split(/\s+/));

// Longest first.
const OPS = [
  '<<<=', '>>>=', '|->', '|=>', '<->', '===', '!==', '==?', '!=?', '<<<', '>>>', '<<=', '>>=', '##', '->', ':=', ':/', '::',
  '==', '!=', '<=', '>=', '&&', '||', '<<', '>>', '**', '~&', '~|', '~^', '^~', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '++', '--',
  "'{", '+', '-', '*', '/', '%', '<', '>', '!', '~', '&', '|', '^', '?', ':', ';', ',', '.', '(', ')', '[', ']', '{', '}', '#', '@', '=', '$', "'",
];

function parseBased(text, size, line, col) {
  // text like 8'hFF, 'b1010, 4'sd3, 'x
  const m = /^(\d*)'([sS]?)([bBoOdDhH])([0-9a-fA-FxXzZ_?]+)$/.exec(text);
  if (!m) throw new SvError(`I can't read the number ${text}.`, line, col);
  const width = m[1] ? parseInt(m[1], 10) : null;
  const base = { b: 2, o: 8, d: 10, h: 16 }[m[3].toLowerCase()];
  const digits = m[4].replace(/_/g, '');
  if (/[xXzZ?]/.test(digits)) return { value: null, width, signed: !!m[2] };
  let value = parseInt(digits, base);
  if (width && width < 32) value &= (1 << width) - 1;
  else if (width === 32) value >>>= 0;
  return { value, width, signed: !!m[2] };
}

export function lex(src) {
  const out = [];
  let i = 0;
  let line = 1;
  let col = 1;
  const n = src.length;
  const adv = (k) => {
    for (let j = 0; j < k; j++) {
      if (src[i] === '\n') { line++; col = 1; } else col++;
      i++;
    }
  };
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n') { adv(1); continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') adv(1); continue; }
    if (c === '/' && src[i + 1] === '*') {
      const l0 = line; const c0 = col;
      adv(2);
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) adv(1);
      if (i >= n) throw new SvError('This /* comment is never closed with */.', l0, c0);
      adv(2);
      continue;
    }
    const L = line; const C = col;
    // `timescale and other compiler directives: skip the line.
    if (c === '`') {
      const m = /^`(\w+)/.exec(src.slice(i));
      if (m && ['timescale', 'default_nettype', 'resetall'].includes(m[1])) { while (i < n && src[i] !== '\n') adv(1); continue; }
      throw new SvError(`Compiler directives like \`${m ? m[1] : ''} aren't supported in the browser simulator.`, L, C);
    }
    if (c === '"') {
      let j = i + 1; let s = '';
      while (j < n && src[j] !== '"') {
        if (src[j] === '\n') throw new SvError('This string is missing its closing quote.', L, C);
        if (src[j] === '\\' && j + 1 < n) {
          const e = src[j + 1];
          s += e === 'n' ? '\n' : e === 't' ? '\t' : e === '\\' ? '\\' : e === '"' ? '"' : e;
          j += 2;
        } else { s += src[j]; j++; }
      }
      if (j >= n) throw new SvError('This string is missing its closing quote.', L, C);
      adv(j + 1 - i);
      out.push({ t: 'str', v: s, line: L, col: C });
      continue;
    }
    // Numbers: 12, 1_000, 8'hFF, 'b0, 'x, 1.5 (time literals like 10ns too).
    const num = /^(\d[\d_]*)?\s*'[sS]?[bBoOdDhH]\s*[0-9a-fA-FxXzZ_?]+|^\d[\d_]*(\.\d+)?(fs|ps|ns|us|ms|s)?\b|^'[01xXzZ](?![\w'])/.exec(src.slice(i));
    if (num && (/\d/.test(c) || c === "'")) {
      const text = num[0];
      let tok;
      if (/^'[01xXzZ]$/.test(text)) {
        // unbased unsized fill: '0 '1 'x
        const ch = text[1].toLowerCase();
        tok = { t: 'num', v: text, value: ch === '0' ? 0 : ch === '1' ? -1 : null, width: null, fill: true, line: L, col: C };
      } else if (text.includes("'")) {
        const clean = text.replace(/\s+/g, '');
        tok = { t: 'num', v: clean, ...parseBased(clean, null, L, C), line: L, col: C };
      } else {
        const unit = num[3];
        let value = parseFloat(text.replace(/_/g, ''));
        if (unit) {
          const scale = { fs: 1e-6, ps: 1e-3, ns: 1, us: 1e3, ms: 1e6, s: 1e9 }[unit];
          value *= scale;
        }
        tok = { t: 'num', v: text, value, width: null, signed: true, real: !!num[2] || !!unit, line: L, col: C };
      }
      adv(text.length);
      out.push(tok);
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_$]*/.exec(src.slice(i));
      const w = m[0];
      adv(w.length);
      out.push({ t: KEYWORDS.has(w) ? 'kw' : 'id', v: w, line: L, col: C });
      continue;
    }
    if (c === '$') {
      const m = /^\$[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      if (m) { adv(m[0].length); out.push({ t: 'sys', v: m[0], line: L, col: C }); continue; }
    }
    if (c === '\\') throw new SvError('Escaped identifiers (starting with \\) aren\'t supported here.', L, C);
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new SvError(`I don't know what the character "${c}" means here.`, L, C);
    adv(op.length);
    out.push({ t: 'op', v: op, line: L, col: C });
  }
  out.push({ t: 'eof', v: '', line, col });
  return out;
}
