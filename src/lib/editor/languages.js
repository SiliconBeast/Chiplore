// Token colouring for the editor: the same words and colours as src/scripts/highlight.js,
// read a line at a time because that's how CodeMirror asks for them.
import { StreamLanguage, HighlightStyle } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { KW, TY, SV_KW, SV_TY, PY_KW, PY_CONST } from '../../scripts/highlight.js';
import { INDENT_ON } from './indent.js';

export const colours = HighlightStyle.define([
  { tag: t.keyword, class: 'kw' }, { tag: t.typeName, class: 'ty' }, { tag: t.number, class: 'num' },
  { tag: t.string, class: 'st' }, { tag: t.comment, class: 'cm' },
]);

const whole = (re) => new RegExp(`^(?:${re.source})$`);

function hdl(keyword, type) {
  return StreamLanguage.define({
    name: 'verilog',
    startState: () => ({ block: false }),
    token(s, state) {
      if (state.block) { if (s.skipTo('*/')) { s.match('*/'); state.block = false; } else s.skipToEnd(); return 'comment'; }
      if (s.eatSpace()) return null;
      if (s.match('//')) { s.skipToEnd(); return 'comment'; }
      if (s.match('/*')) { state.block = true; return 'comment'; }
      if (s.match(/^"(?:[^"\\]|\\.)*"?/)) return 'string';
      if (s.match(/^\d*'[sS]?[bdhoBDHO][0-9a-fA-F_xzXZ?]+/) || s.match(/^'[01xz]\b/) || s.match(/^\d[\d_]*/)) return 'number';
      if (s.match(/^[$`][A-Za-z_]\w*/)) return 'typeName';
      const w = s.match(/^[A-Za-z_][\w$]*/);
      if (w) return w[0] === 'posedge' || w[0] === 'negedge' ? 'number' : keyword.test(w[0]) ? 'keyword' : type.test(w[0]) ? 'typeName' : null;
      if (s.match(/^(?:\|->|\|=>|##|->)/)) return 'keyword';
      s.next();
      return null;
    },
    languageData: { indentOnInput: INDENT_ON, commentTokens: { line: '//', block: { open: '/*', close: '*/' } }, closeBrackets: { brackets: ['(', '[', '{', '"'] } },
  });
}

const python = StreamLanguage.define({
  name: 'python',
  startState: () => ({ quote: null }),
  token(s, state) {
    if (state.quote) { if (s.skipTo(state.quote)) { s.match(state.quote); state.quote = null; } else s.skipToEnd(); return 'string'; }
    if (s.eatSpace()) return null;
    if (s.match(/^#.*/)) return 'comment';
    const q = s.match(/^("""|''')/);
    if (q) { state.quote = q[0]; return 'string'; }
    if (s.match(/^[fFrRbB]?(?:'(?:[^'\\]|\\.)*'?|"(?:[^"\\]|\\.)*"?)/)) return 'string';
    if (s.match(/^@[A-Za-z_][\w.]*/) || s.match(/^(?:0[xXbB][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?)/)) return 'number';
    const w = s.match(/^[A-Za-z_]\w*/);
    if (w) return PY_KW.test(w[0]) ? 'keyword' : PY_CONST.test(w[0]) ? 'number' : /^[A-Z]/.test(w[0]) ? 'typeName' : null;
    s.next();
    return null;
  },
  languageData: { commentTokens: { line: '#' }, closeBrackets: { brackets: ['(', '[', '{', '"', "'"] } },
});

// RISC-V assembly for the CPU benches: the instruction, the registers, the numbers.
const asm = StreamLanguage.define({
  name: 'riscv',
  startState: () => ({ op: false }),
  token(s, state) {
    if (s.sol()) state.op = false;
    if (s.eatSpace()) return null;
    if (s.match(/^(?:#|\/\/).*/)) return 'comment';
    if (s.match(/^[\w.$]+:/)) return 'typeName';
    if (s.match(/^-?(?:0[xXbB][\da-fA-F_]+|\d+)\b/)) return 'number';
    if (s.match(/^(?:"(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)/)) return 'string';
    if (s.match(/^[A-Za-z_.][\w.]*/)) { if (state.op) return null; state.op = true; return 'keyword'; }
    s.next();
    return null;
  },
  languageData: { commentTokens: { line: '#' }, closeBrackets: { brackets: ['(', '"'] } },
});

export const languages = { verilog: hdl(whole(KW), whole(TY)), sv: hdl(SV_KW, SV_TY), python, asm };
