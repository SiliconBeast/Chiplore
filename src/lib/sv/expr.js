// A small evaluator for property conditions over hand-drawn waveforms, used by the
// SVA explorable. sig(name, k) gives a signal's value at tick k (null = X).
// The full simulator (sim.js) has its own evaluator; this one only needs signals.

const T = (v) => (v === null ? null : v ? 1 : 0);

export function evalAt(e, k, sig) {
  const ev = (x, kk = k) => evalAt(x, kk, sig);
  switch (e.k) {
    case 'num': return e.value;
    case 'id': return sig(e.name, k);
    case 'un': {
      const v = ev(e.e);
      if (v === null) return null;
      if (e.op === '!') return v ? 0 : 1;
      if (e.op === '~') return v ? 0 : 1;
      if (e.op === '-') return -v;
      return v;
    }
    case 'bin': {
      if (e.op === '&&') { const a = T(ev(e.a)); if (a === 0) return 0; const b = T(ev(e.b)); return b === 0 ? 0 : a === null || b === null ? null : 1; }
      if (e.op === '||') { const a = T(ev(e.a)); if (a === 1) return 1; const b = T(ev(e.b)); return b === 1 ? 1 : a === null || b === null ? null : 0; }
      const a = ev(e.a); const b = ev(e.b);
      if (e.op === '===') return a === b ? 1 : 0;
      if (e.op === '!==') return a !== b ? 1 : 0;
      if (a === null || b === null) return null;
      switch (e.op) {
        case '==': return a === b ? 1 : 0;
        case '!=': return a !== b ? 1 : 0;
        case '&': return a & b;
        case '|': return a | b;
        case '^': return a ^ b;
        case '+': return a + b;
        case '-': return a - b;
        case '<': return a < b ? 1 : 0;
        case '<=': return a <= b ? 1 : 0;
        case '>': return a > b ? 1 : 0;
        case '>=': return a >= b ? 1 : 0;
      }
      throw new Error(`${e.op} isn't supported in this explorable.`);
    }
    case 'cond': { const c = T(ev(e.c)); return c === null ? null : c ? ev(e.a) : ev(e.b); }
    case 'sys': {
      const x = e.args[0];
      if (!x) throw new Error(`${e.name} needs a signal, like ${e.name}(req).`);
      const cur = ev(x);
      const prev = k > 0 ? ev(x, k - 1) : null;
      switch (e.name) {
        case '$rose': return cur === 1 && prev !== 1 ? 1 : 0;
        case '$fell': return cur === 0 && prev !== 0 ? 1 : 0;
        case '$stable': return cur === prev ? 1 : 0;
        case '$changed': return cur !== prev ? 1 : 0;
        case '$past': { const n = e.args[1] ? ev(e.args[1]) : 1; return k - n >= 0 ? ev(x, k - n) : null; }
        case '$isunknown': return cur === null ? 1 : 0;
      }
      throw new Error(`${e.name} isn't supported in this explorable.`);
    }
    default: throw new Error('Only signals, numbers and operators work in this explorable.');
  }
}
