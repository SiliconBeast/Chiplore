// Turn expression and sequence trees back into short source text, for messages.

const PREC = { '||': 1, '&&': 2, '|': 3, '^': 4, '~^': 4, '^~': 4, '&': 5, '==': 6, '!=': 6, '===': 6, '!==': 6, '==?': 6, '!=?': 6, '<': 7, '<=': 7, '>': 7, '>=': 7, '<<': 8, '>>': 8, '<<<': 8, '>>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10, '**': 11 };

export function exprText(e, outer = 0) {
  if (!e) return '';
  switch (e.k) {
    case 'num': return e.fill ? `'${e.value === -1 ? 1 : e.value === null ? 'x' : 0}` : e.value === null ? "'x" : e.width ? `${e.width}'d${e.value}` : String(e.value);
    case 'str': return JSON.stringify(e.v);
    case 'id': return e.name;
    case 'this': return 'this';
    case 'super': return 'super';
    case 'null': return 'null';
    case 'dollar': return '$';
    case 'member': return `${exprText(e.obj, 12)}.${e.name}`;
    case 'index': return `${exprText(e.obj, 12)}[${exprText(e.idx)}]`;
    case 'slice': return `${exprText(e.obj, 12)}[${exprText(e.msb)}${e.mode}${exprText(e.lsb)}]`;
    case 'call': return `${exprText(e.fn, 12)}(${e.args.map((a) => exprText(a)).join(', ')})${e.with ? ' with {...}' : ''}`;
    case 'sys': return `${e.name}${e.args.length ? `(${e.args.map((a) => exprText(a)).join(', ')})` : ''}`;
    case 'un': return `${e.op}${exprText(e.e, 12)}`;
    case 'bin': {
      const p = PREC[e.op] ?? 5;
      const s = `${exprText(e.a, p)} ${e.op} ${exprText(e.b, p + 1)}`;
      return p < outer ? `(${s})` : s;
    }
    case 'cond': { const s = `${exprText(e.c, 1)} ? ${exprText(e.a)} : ${exprText(e.b)}`; return outer ? `(${s})` : s; }
    case 'concat': return `{${e.items.map((x) => exprText(x)).join(', ')}}`;
    case 'repl': return `{${exprText(e.n)}{${e.items.map((x) => exprText(x)).join(', ')}}}`;
    case 'inside': return `${exprText(e.e, 7)} inside {${e.set.map((r) => (r.lo === r.hi ? exprText(r.lo) : `[${r.lo ? exprText(r.lo) : '$'}:${r.hi ? exprText(r.hi) : '$'}]`)).join(', ')}}`;
    case 'new': return 'new(...)';
    case 'cast': return `${e.width ?? e.to?.name ?? e.to?.base}'(${exprText(e.e)})`;
    default: return '…';
  }
}

export function seqText(s) {
  if (!s) return '';
  const d = (lo, hi) => (lo === hi ? `##${lo}` : `##[${lo}:${hi === Infinity ? '$' : hi}]`);
  switch (s.k) {
    case 'bool': return exprText(s.e);
    case 'delay': return `${s.a ? `${seqText(s.a)} ` : ''}${d(s.lo, s.hi)} ${seqText(s.b)}`;
    case 'rep': {
      const r = s.lo === s.hi ? `${s.lo}` : `${s.lo}:${s.hi === Infinity ? '$' : s.hi}`;
      const inner = s.s.k === 'bool' ? seqText(s.s) : `(${seqText(s.s)})`;
      return `${inner}[${s.kind}${r}]`;
    }
    case 'sand': return `(${seqText(s.a)}) and (${seqText(s.b)})`;
    case 'sor': return `(${seqText(s.a)}) or (${seqText(s.b)})`;
    case 'intersect': return `(${seqText(s.a)}) intersect (${seqText(s.b)})`;
    case 'throughout': return `${exprText(s.e)} throughout (${seqText(s.s)})`;
    case 'first_match': return `first_match(${seqText(s.s)})`;
    case 'impl': return `${seqText(s.a)} ${s.overlap ? '|->' : '|=>'} ${seqText(s.b)}`;
    case 'pnot': return `not (${seqText(s.p)})`;
    default: return '…';
  }
}
