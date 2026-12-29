// An expression back to source, for messages and the step-through view.
export function exprText(e) {
  if (!e) return '';
  switch (e.k) {
    case 'num': case 'real': return e.text ?? String(e.v);
    case 'str': return JSON.stringify(e.v);
    case 'ref': return e.path.map((p) => p.name + p.idx.map((i) => `[${i.t === 'bit' ? exprText(i.e) : i.t === 'range' ? `${exprText(i.msb)}:${exprText(i.lsb)}` : `${exprText(i.from)} ${i.t === 'up' ? '+:' : '-:'} ${exprText(i.w)}`}]`).join('')).join('.');
    case 'un': return e.op + (e.e.k === 'bin' || e.e.k === 'cond' ? `(${exprText(e.e)})` : exprText(e.e));
    case 'bin': return [e.l, e.r].map((x) => (x.k === 'bin' || x.k === 'cond' ? `(${exprText(x)})` : exprText(x))).join(` ${e.op} `);
    case 'cond': return `${exprText(e.c)} ? ${exprText(e.a)} : ${exprText(e.b)}`;
    case 'cat': return `{${e.es.map(exprText).join(', ')}}`;
    case 'rep': return `{${exprText(e.n)}{${e.es.map(exprText).join(', ')}}}`;
    case 'fn': return `${exprText(e.to)}(${e.args.map(exprText).join(', ')})`;
    case 'sys': return e.name + (e.args.length ? `(${e.args.map(exprText).join(', ')})` : '');
    case 'part': return exprText(e.e);
    default: return '';
  }
}

export function eventText(ev) {
  if (!ev.list) return '@(*)';
  return `@(${ev.list.map((x) => `${x.edge ? `${x.edge} ` : ''}${exprText(x.e)}`).join(' or ')})`;
}
