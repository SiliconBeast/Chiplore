// Tokens for Verilog (IEEE 1364-2005), with the compiler directives handled on the way:
// `define, `ifdef, `include, `timescale and friends. A token is
//   { t: 'id' | 'kw' | 'num' | 'based' | 'real' | 'str' | 'sys' | 'op' | 'eof', v, line, col, file }

export class VlogError extends Error {
  constructor(message, at, extra) {
    super(message);
    this.name = 'VlogError';
    this.line = at?.line ?? null;
    this.col = at?.col ?? null;
    if (at?.file) this.file = at.file;
    Object.assign(this, extra);
  }
}

export const KEYWORDS = new Set(`always and assign automatic begin buf bufif0 bufif1 case casex casez cell cmos config deassign default
defparam design disable edge else end endcase endconfig endfunction endgenerate endmodule endprimitive endspecify endtable endtask
event for force forever fork function generate genvar highz0 highz1 if ifnone incdir include initial inout input instance integer
join large liblist library localparam macromodule medium module nand negedge nmos nor noshowcancelled not notif0 notif1 or output
parameter pmos posedge primitive pull0 pull1 pulldown pullup pulsestyle_onevent pulsestyle_ondetect rcmos real realtime reg release
repeat rnmos rpmos rtran rtranif0 rtranif1 scalared showcancelled signed small specify specparam strong0 strong1 supply0 supply1 table
task time tran tranif0 tranif1 tri tri0 tri1 triand trior trireg unsigned use uwire vectored wait wand weak0 weak1 while wire wor xnor xor`.split(/\s+/));

/** SystemVerilog words people reach for, and what to write in Verilog instead. */
export const SV_WORDS = {
  logic: 'reg (inside always and initial) or wire (with assign)', bit: 'reg', int: 'integer', byte: 'reg [7:0]',
  always_comb: 'always @(*)', always_ff: 'always @(posedge clk)', always_latch: 'always @(*)', string: 'a wide reg, eight bits to a letter',
  typedef: 'localparam', enum: 'localparam', struct: 'separate signals', interface: 'a plain list of ports', class: null, endclass: null, return: 'an assignment to the function\'s name',
  break: 'disable with a named block', continue: 'disable with a named block', do: 'while', unique: null, priority: null, import: null, package: null, foreach: 'for', assert: 'if (!...) $display(...)', final: null,
};

const OPS = ['<<<', '>>>', '===', '!==', '&&&', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '~&', '~|', '~^', '^~', '**', '->', '+:', '-:', '=>', '*>', '+=', '-=', '++', '--',
  '+', '-', '*', '/', '%', '&', '|', '^', '~', '!', '<', '>', '=', '?', ':', ',', ';', '.', '(', ')', '[', ']', '{', '}', '#', '@', '$', '\\'];
const UNITS = { s: 0, ms: -3, us: -6, ns: -9, ps: -12, fs: -15 };

const isId = (c) => /[A-Za-z0-9_$]/.test(c);

/**
 * @param {string} src
 * @param {{ file?: string, files?: Record<string, string>, defines?: Record<string, string> }} o
 */
export function lex(src, { file = 'design.v', files = {}, defines = {} } = {}) {
  const out = [];
  const macros = new Map(Object.entries(defines).map(([k, v]) => [k, { body: String(v), params: null }]));
  const conds = [];              // open `ifdefs: { live, taken, at }
  const st = { ts: null, nettype: 'wire', pull: null };
  const live = () => conds.every((c) => c.live);

  function scan(text, f, at0, depth) {
    let i = 0, line = 1, col0 = 0;
    const here = () => at0 ?? { line, col: i - col0 + 1, file: f };
    const push = (t, v, extra) => { if (live()) out.push({ t, v, ...here(), ...extra }); };
    const fail = (msg, at = here()) => { throw new VlogError(msg, at); };
    const nl = (k) => { line++; col0 = k + 1; };
    const skipBlank = () => {
      for (;;) {
        while (i < text.length && /[ \t\r\f]/.test(text[i])) i++;
        if (!text.startsWith('/*', i)) return;
        const e = text.indexOf('*/', i + 2);
        if (e < 0) return;
        for (; i < e + 2; i++) if (text[i] === '\n') nl(i);
      }
    };
    const word = () => { const s = i; while (i < text.length && isId(text[i])) i++; return text.slice(s, i); };

    /** The rest of a directive's line, with backslash-newline carrying on and // comments dropped. */
    const restOfLine = () => {
      let s = '';
      while (i < text.length && text[i] !== '\n') {
        if (text[i] === '\\' && /^\\\r?\n/.test(text.slice(i, i + 3))) { i += text[i + 1] === '\r' ? 3 : 2; nl(i - 1); s += '\n'; continue; }
        if (text.startsWith('//', i)) { while (i < text.length && text[i] !== '\n') i++; break; }
        if (text.startsWith('/*', i)) { const e = text.indexOf('*/', i + 2); const end = e < 0 ? text.length : e + 2; for (; i < end; i++) if (text[i] === '\n') nl(i); s += ' '; continue; }
        if (text[i] === '"') { const s0 = i++; while (i < text.length && text[i] !== '"' && text[i] !== '\n') i += text[i] === '\\' ? 2 : 1; i++; s += text.slice(s0, i); continue; }
        s += text[i++];
      }
      return s;
    };

    /** `NAME(a, b): the arguments, split at commas that aren't inside brackets or quotes. */
    const macroArgs = (name) => {
      while (i < text.length && /\s/.test(text[i])) { if (text[i] === '\n') nl(i); i++; }
      if (text[i] !== '(') fail(`The macro \`${name} takes arguments. Write \`${name}( ... ).`);
      i++;
      const args = [''];
      let deep = 0;
      for (; i < text.length; i++) {
        const c = text[i];
        if (c === '\n') nl(i);
        if (c === '"') { const s0 = i++; while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1; args[args.length - 1] += text.slice(s0, i + 1); continue; }
        if (/[([{]/.test(c)) deep++;
        if (/[)\]}]/.test(c)) { if (!deep) { i++; return args.map((a) => a.trim()); } deep--; }
        if (c === ',' && !deep) { args.push(''); continue; }
        args[args.length - 1] += c;
      }
      return fail(`The arguments of \`${name} are never closed with ")".`);
    };

    function directive() {
      const at = here();
      i++;
      const name = word();
      switch (name) {
        case 'ifdef': case 'ifndef': case 'elsif': {
          skipBlank();
          const id = word();
          const has = macros.has(id);
          if (name === 'elsif') {
            const c = conds.at(-1);
            if (!c) fail('`elsif without an `ifdef before it.', at);
            c.live = !c.taken && has;
            c.taken ||= has;
          } else {
            const on = name === 'ifdef' ? has : !has;
            conds.push({ live: on, taken: on, at });
          }
          return;
        }
        case 'else': { const c = conds.at(-1); if (!c) fail('`else without an `ifdef before it.', at); c.live = !c.taken; c.taken = true; return; }
        case 'endif': if (!conds.pop()) fail('`endif without an `ifdef before it.', at); return;
        default:
      }
      if (!live()) return;
      switch (name) {
        case 'define': {
          skipBlank();
          const id = word();
          if (!id) fail('`define needs a name.', at);
          let params = null;
          if (text[i] === '(') {
            const e = text.indexOf(')', i);
            params = text.slice(i + 1, e).split(',').map((p) => p.trim());
            i = e + 1;
          }
          macros.set(id, { params, body: restOfLine().trim() });
          return;
        }
        case 'undef': skipBlank(); macros.delete(word()); return;
        case 'include': {
          const m = /^\s*(?:"([^"]+)"|<([^>]+)>)/.exec(restOfLine().replace(/`(\w+)/g, (w, n) => macros.get(n)?.body ?? w));
          if (!m) fail('`include needs a file name in quotes.', at);
          const n = m[1] ?? m[2];
          const inc = files[n] ?? files[n.replace(/^\.\//, '')] ?? files[n.split('/').at(-1)];
          if (inc === undefined) fail(`There's no file called ${n} here to include.`, at);
          if (depth > 20) fail(`${n} includes itself.`, at);
          scan(inc, n, null, depth + 1);
          return;
        }
        case 'timescale': {
          const m = /^\s*(1|10|100)\s*(s|ms|us|ns|ps|fs)\s*\/\s*(1|10|100)\s*(s|ms|us|ns|ps|fs)/.exec(restOfLine());
          if (!m) fail('`timescale looks like `timescale 1ns/1ps: a unit, a slash, a precision. The numbers can be 1, 10 or 100.', at);
          const unit = UNITS[m[2]] + m[1].length - 1, prec = UNITS[m[4]] + m[3].length - 1;
          if (prec > unit) fail('The precision (after the slash) can\'t be coarser than the time unit.', at);
          st.ts = { unit, prec };
          return;
        }
        case 'default_nettype': { skipBlank(); st.nettype = word(); return; }
        case 'unconnected_drive': { skipBlank(); st.pull = word(); return; }
        case 'nounconnected_drive': st.pull = null; return;
        case 'resetall': st.ts = null; st.nettype = 'wire'; st.pull = null; return;
        case 'celldefine': case 'endcelldefine': case 'protect': case 'endprotect': return;
        case 'line': case 'pragma': case 'begin_keywords': case 'end_keywords': restOfLine(); return;
        case '__LINE__': push('num', String(at.line)); return;
        case '__FILE__': push('str', f); return;
        default:
      }
      const m = macros.get(name);
      if (!m) fail(name ? `\`${name} isn't defined. Macros need a \`define before they're used.` : 'A ` starts a directive, like `define or `timescale.', at);
      if (depth > 60) fail(`\`${name} is defined in terms of itself.`, at);
      let body = m.body;
      if (m.params) {
        const args = macroArgs(name);
        if (args.length !== m.params.length) fail(`\`${name} takes ${m.params.length} argument${m.params.length === 1 ? '' : 's'}, but got ${args.length}.`, at);
        const by = new Map(m.params.map((p, k) => [p.split('=')[0].trim(), args[k]]));
        body = body.replace(/"(?:\\.|[^"\\])*"|[A-Za-z_][\w$]*/g, (w) => (by.has(w) ? by.get(w) : w));
      }
      scan(body, f, at0 ?? at, depth + 1);
    }

    while (i < text.length) {
      const c = text[i];
      if (c === '\n') { nl(i); i++; continue; }
      if (/\s/.test(c)) { i++; continue; }
      if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
      if (c === '/' && text[i + 1] === '*') {
        const e = text.indexOf('*/', i + 2);
        if (e < 0) fail('This /* comment is never closed with */.');
        for (; i < e + 2; i++) if (text[i] === '\n') nl(i);
        continue;
      }
      if (c === '`') { directive(); continue; }
      if (!live()) { if (c === '"') { i++; while (i < text.length && text[i] !== '"' && text[i] !== '\n') i += text[i] === '\\' ? 2 : 1; } i++; continue; }
      if (c === '"') {
        const at = here();
        let s = '';
        for (i++; text[i] !== '"'; i++) {
          if (i >= text.length || text[i] === '\n') fail('This string is never closed with a second ".', at);
          if (text[i] !== '\\') { s += text[i]; continue; }
          const e = text[++i];
          if (e === '\n') { nl(i); continue; }
          const oct = /^[0-7]{1,3}/.exec(text.slice(i, i + 3));
          if (oct) { s += String.fromCharCode(parseInt(oct[0], 8)); i += oct[0].length - 1; } else s += { n: '\n', t: '\t' }[e] ?? e;
        }
        i++;
        out.push({ t: 'str', v: s, ...at });
        continue;
      }
      // (* attribute *), but not the (*) of @(*)
      if (c === '(' && text[i + 1] === '*' && !/^\(\*\s*\)/.test(text.slice(i))) {
        const e = text.indexOf('*)', i + 2);
        if (e < 0) fail('This (* attribute is never closed with *).');
        for (; i < e + 2; i++) if (text[i] === '\n') nl(i);
        continue;
      }
      if (c === "'" && /^'[sS]?[bodhBODH]/.test(text.slice(i, i + 3))) { based(null, here()); continue; }
      if (/[0-9]/.test(c)) {
        const at = here();
        const m = /^[0-9][0-9_]*(\.[0-9][0-9_]*)?([eE][+-]?[0-9][0-9_]*)?/.exec(text.slice(i, i + 80));
        if (m[1] || m[2]) { i += m[0].length; out.push({ t: 'real', v: Number(m[0].replace(/_/g, '')), ...at }); continue; }
        const digits = /^[0-9][0-9_]*/.exec(text.slice(i))[0];
        i += digits.length;
        const save = [i, line, col0];
        while (/\s/.test(text[i] ?? '')) { if (text[i] === '\n') nl(i); i++; }
        // #1 'h20 is a delay and then a number, not a one-bit number
        const delay = out.at(-1)?.v === '#' && i > save[0];
        if (!delay && text[i] === "'" && /^'[sS]?[bodhBODH]/.test(text.slice(i, i + 3))) { based(digits.replace(/_/g, ''), at); continue; }
        [i, line, col0] = save;
        out.push({ t: 'num', v: digits.replace(/_/g, ''), ...at });
        continue;
      }
      if (/[A-Za-z_]/.test(c)) { const at = here(); const w = word(); out.push({ t: KEYWORDS.has(w) ? 'kw' : 'id', v: w, ...at, ...(w === 'module' || w === 'macromodule' || w === 'primitive' ? { ...st } : null) }); continue; }
      if (c === '\\') { const at = here(); const s = ++i; while (i < text.length && !/\s/.test(text[i])) i++; out.push({ t: 'id', v: text.slice(s, i), ...at }); continue; }
      if (c === '$' && isId(text[i + 1] ?? '')) { const at = here(); i++; const w = word(); out.push({ t: 'sys', v: `$${w}`, ...at }); continue; }
      const op = OPS.find((o) => text.startsWith(o, i));
      if (!op) fail(c === "'" ? "A ' needs a base letter after it: 'b for binary, 'd for decimal, 'h for hex, 'o for octal." : `I don't know what "${c}" is doing here.`);
      push('op', op);
      i += op.length;
    }

    function based(size, at) {
      i++;
      let signed = false;
      if (/[sS]/.test(text[i])) { signed = true; i++; }
      const base = text[i++].toLowerCase();
      while (/\s/.test(text[i] ?? '')) { if (text[i] === '\n') nl(i); i++; }
      const s = i;
      while (i < text.length && /[0-9A-Fa-fxXzZ?_]/.test(text[i])) i++;
      let digits = text.slice(s, i);
      if (!digits && text[i] === '`') { // the digits come from a macro
        const n = out.length;
        directive();
        const tok = out[n];
        out.length = n;
        digits = tok ? String(tok.v) : '';
      }
      const ok = { b: /^[01xz?_]+$/i, o: /^[0-7xz?_]+$/i, d: /^([0-9_]+|[xz?]_*)$/i, h: /^[0-9a-fxz?_]+$/i }[base];
      if (!ok.test(digits)) fail(digits ? `"${digits}" isn't a ${{ b: 'binary', o: 'octal', d: 'decimal', h: 'hex' }[base]} number.` : `This number has a base ('${base}) but no digits.`, at);
      if (live()) out.push({ t: 'based', v: digits, base, signed, size: size === null ? null : Number(size), ...at });
    }
  }

  scan(src, file, null, 0);
  if (conds.length) throw new VlogError('This `ifdef is never closed with `endif.', conds.at(-1).at);
  const last = out.at(-1);
  out.push({ t: 'eof', v: '', line: last?.line ?? 1, col: last?.col ?? 1, file: last?.file ?? file });
  return out;
}
