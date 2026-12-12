// Recursive-descent parser for the SystemVerilog subset in docs/sv-subset.md.
// It aims to accept exactly the code a learner writes in Chiplore's SV lessons,
// and to say plainly when something is real SystemVerilog it doesn't run yet.
import { lex, SvError } from './lex.js';

const BASE_TYPES = new Set(['logic', 'bit', 'int', 'integer', 'byte', 'shortint', 'longint', 'reg', 'wire', 'string', 'void', 'event', 'mailbox']);
const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '<<<=', '>>>=']);
const NOT_YET = {
  program: 'program blocks', clocking: 'clocking blocks', package: 'packages', import: 'package imports', semaphore: 'semaphores',
  struct: 'structs', union: 'unions', generate: 'generate blocks', genvar: 'generate loops', bind: 'bind', checker: 'checkers',
  randsequence: 'randsequence', randcase: 'randcase', within: 'the within operator', real: 'real numbers', shortreal: 'real numbers',
};

// Binary operator precedence, low to high. (Implication -> is handled in constraints only.)
const BIN = [
  ['||'], ['&&'], ['|'], ['^', '~^', '^~'], ['&'], ['==', '!=', '===', '!==', '==?', '!=?'],
  ['<', '<=', '>', '>=', 'inside'], ['<<', '>>', '<<<', '>>>'], ['+', '-'], ['*', '/', '%'], ['**'],
];

export function parse(src, file = 'tb.sv') {
  const P = new Parser(lex(src), file);
  return P.unit();
}

/** Parse just a property expression (for the SVA explorable): "@(posedge clk) a |-> ##1 b". */
export function parsePropertySpec(src) {
  const P = new Parser(lex(src), 'property');
  const spec = P.propSpec();
  if (P.peek().t !== 'eof') P.fail(`I didn't expect "${P.peek().v}" here.`);
  return spec;
}

class Parser {
  constructor(toks, file) {
    this.toks = toks;
    this.i = 0;
    this.file = file;
    this.typeNames = new Set(); // classes, typedefs, interfaces seen so far
  }

  peek(k = 0) { return this.toks[Math.min(this.i + k, this.toks.length - 1)]; }
  next() { return this.toks[this.i++]; }
  is(v, k = 0) { const t = this.peek(k); return (t.t === 'op' || t.t === 'kw') && t.v === v; }
  eat(v) { if (this.is(v)) { return this.next(); } return null; }
  fail(msg, tok = this.peek()) { throw new SvError(msg, tok.line, tok.col); }
  expect(v, what) {
    if (this.is(v)) return this.next();
    const t = this.peek();
    const got = t.t === 'eof' ? 'the end of the file' : `"${t.v}"`;
    this.fail(what ?? `Expected "${v}" but found ${got}.${v === ';' ? ' The line before might be missing a semicolon.' : ''}`, t);
  }
  ident(what = 'a name') {
    const t = this.peek();
    if (t.t === 'id') return this.next().v;
    if (t.t === 'kw' && NOT_YET[t.v]) this.notYet(t.v);
    this.fail(`Expected ${what} but found ${t.t === 'eof' ? 'the end of the file' : `"${t.v}"`}.`, t);
  }
  notYet(word, tok = this.peek()) {
    throw new SvError(`${NOT_YET[word] ?? word} ${/s$/.test(NOT_YET[word] ?? '') ? 'are' : 'is'} real SystemVerilog, but Chiplore's browser simulator doesn't run ${/s$/.test(NOT_YET[word] ?? '') ? 'them' : 'it'} yet.`, tok.line, tok.col, { unsupported: true });
  }
  at(node, tok) { node.line = tok.line; node.col = tok.col; return node; }
  endLabel() { if (this.eat(':')) this.ident('a label'); }

  // ---------------------------------------------------------------- top level
  unit() {
    const items = [];
    while (this.peek().t !== 'eof') {
      const t = this.peek();
      if (this.is('module')) items.push(this.moduleDecl('module'));
      else if (this.is('interface')) items.push(this.moduleDecl('interface'));
      else if (this.is('class') || (this.is('virtual') && this.is('class', 1))) items.push(this.classDecl());
      else if (this.is('typedef')) items.push(this.typedef());
      else if (this.eat(';')) continue;
      else if (t.t === 'id' && NOT_YET[t.v]) this.notYet(t.v, t);
      else this.fail(`Expected a module, interface or class here, not "${t.v}".`, t);
    }
    return { k: 'unit', items, file: this.file };
  }

  moduleDecl(kind) {
    const t0 = this.next();
    const name = this.ident(`the ${kind}'s name`);
    if (kind === 'interface') this.typeNames.add(name);
    const node = this.at({ k: kind, name, ports: [], params: [], items: [] }, t0);
    if (this.eat('#')) {
      this.expect('(');
      while (!this.is(')')) {
        this.eat('parameter');
        if (this.peek(1).t === 'id' || this.is('int') || this.is('bit') || this.is('logic')) { if (!(this.peek().t === 'id' && this.is('=', 1))) this.type(); }
        const pn = this.ident('a parameter name');
        this.expect('=');
        node.params.push({ name: pn, value: this.expr() });
        if (!this.eat(',')) break;
      }
      this.expect(')');
    }
    if (this.eat('(')) {
      let dir = 'input';
      let type = { base: 'logic', width: 1, four: true };
      while (!this.is(')')) {
        if (this.is('input') || this.is('output') || this.is('inout') || this.is('ref')) {
          dir = this.next().v;
          type = this.isTypeStart() ? this.type() : { base: 'logic', width: 1, four: true };
        } else if (this.isTypeStart() && !(this.peek().t === 'id' && (this.is(',', 1) || this.is(')', 1)))) {
          type = this.type();
        }
        const pt = this.peek();
        node.ports.push(this.at({ dir, type, name: this.ident('a port name') }, pt));
        if (!this.eat(',')) break;
      }
      this.expect(')');
    }
    this.expect(';');
    const end = kind === 'module' ? 'endmodule' : 'endinterface';
    while (!this.is(end)) {
      if (this.peek().t === 'eof') this.fail(`This ${kind} is never closed with ${end}.`, t0);
      const it = this.moduleItem(kind);
      if (it) node.items.push(it);
    }
    this.next();
    this.endLabel();
    return node;
  }

  moduleItem(kind) {
    const t = this.peek();
    if (this.eat(';')) return null;
    if (this.is('initial') || this.is('final')) { this.next(); return this.at({ k: t.v, body: this.stmt() }, t); }
    if (this.is('always') || this.is('always_ff') || this.is('always_comb')) {
      this.next();
      if (t.v === 'always_comb') this.fail('always_comb belongs in the design. In a testbench, use initial or always.', t);
      return this.at({ k: 'always', body: this.stmt() }, t);
    }
    if (this.is('class') || (this.is('virtual') && this.is('class', 1))) return this.classDecl();
    if (this.is('typedef')) return this.typedef();
    if (this.is('covergroup')) return this.covergroup();
    if (this.is('property')) return this.propertyDecl('property');
    if (this.is('sequence')) return this.propertyDecl('sequence');
    if (this.is('function') || this.is('task')) return this.funcDecl({});
    if (this.is('modport')) { while (!this.eat(';')) this.next(); return null; }
    if (this.is('parameter') || this.is('localparam')) {
      this.next();
      if (this.isTypeStart() && !(this.peek().t === 'id' && this.is('=', 1))) this.type();
      const items = [];
      do { const pt = this.peek(); const name = this.ident(); this.expect('='); items.push(this.at({ k: 'param', name, value: this.expr() }, pt)); } while (this.eat(','));
      this.expect(';');
      return { k: 'params', items };
    }
    if (this.is('assign')) {
      this.next();
      const lhs = this.postfix();
      this.expect('=');
      const rhs = this.expr();
      this.expect(';');
      return this.at({ k: 'cassign', lhs, rhs }, t);
    }
    if (this.is('default') && this.peek(1).t === 'id' && this.peek(1).v === 'clocking') this.notYet('clocking', this.peek(1));
    // Labelled assertion: name: assert property (...)
    if (t.t === 'id' && this.is(':', 1) && (this.is('assert', 2) || this.is('cover', 2) || this.is('assume', 2))) {
      this.next(); this.next();
      return this.assertionItem(t.v, t);
    }
    if (this.is('assert') || this.is('cover') || this.is('assume')) return this.assertionItem(null, t);
    if (t.t === 'kw' && NOT_YET[t.v]) this.notYet(t.v, t);
    if (t.t === 'id' && NOT_YET[t.v]) this.notYet(t.v, t);
    // Instance: modname [#(...)] inst ( ... );   (an unknown type name followed by name and '(' )
    if (t.t === 'id' && !this.typeNames.has(t.v) && (this.is('#', 1) || (this.peek(1).t === 'id' && this.is('(', 2)))) return this.instance();
    // Interface instance: ifname inst(clk);
    if (t.t === 'id' && this.typeNames.has(t.v) && this.peek(1).t === 'id' && this.is('(', 2)) return this.instance();
    if (this.isTypeStart() || this.is('virtual') || this.is('static') || this.is('automatic') || this.is('const')) return this.varDecl({});
    this.fail(`I didn't expect "${t.v}" inside a ${kind}.`, t);
  }

  instance() {
    const t = this.peek();
    const mod = this.next().v;
    const node = this.at({ k: 'inst', mod, name: '', params: [], conns: [], star: false }, t);
    if (this.eat('#')) {
      this.expect('(');
      while (!this.is(')')) {
        if (this.eat('.')) { const pn = this.ident(); this.expect('('); node.params.push({ name: pn, value: this.expr() }); this.expect(')'); }
        else node.params.push({ name: null, value: this.expr() });
        if (!this.eat(',')) break;
      }
      this.expect(')');
    }
    node.name = this.ident('an instance name');
    this.expect('(');
    while (!this.is(')')) {
      const ct = this.peek();
      if (this.eat('.')) {
        if (this.eat('*')) { node.star = true; }
        else {
          const port = this.ident('a port name');
          if (this.eat('(')) {
            const e = this.is(')') ? null : this.expr();
            this.expect(')');
            node.conns.push(this.at({ port, expr: e }, ct));
          } else node.conns.push(this.at({ port, expr: this.at({ k: 'id', name: port }, ct) }, ct));
        }
      } else node.conns.push(this.at({ port: null, expr: this.expr() }, ct));
      if (!this.eat(',')) break;
    }
    this.expect(')', 'An instance needs its port list closed with ")".');
    this.expect(';');
    return node;
  }

  typedef() {
    const t = this.next();
    if (this.is('class')) { this.next(); const name = this.ident(); this.typeNames.add(name); this.expect(';'); return null; }
    const type = this.type();
    const name = this.ident('the new type\'s name');
    this.typeNames.add(name);
    this.expect(';');
    return this.at({ k: 'typedef', name, type }, t);
  }

  // ---------------------------------------------------------------- types
  isTypeStart(k = 0) {
    const t = this.peek(k);
    if (t.t === 'kw' && (BASE_TYPES.has(t.v) || t.v === 'enum' || t.v === 'signed' || t.v === 'unsigned')) return true;
    if (t.t === 'id' && this.typeNames.has(t.v)) return true;
    if (t.t === 'id' && (t.v === 'semaphore' || t.v === 'real' || t.v === 'shortreal' || t.v === 'time')) return true;
    return false;
  }

  type() {
    const t = this.peek();
    if (t.t === 'id' && (t.v === 'semaphore' || t.v === 'real' || t.v === 'shortreal')) this.notYet(t.v, t);
    if (t.t === 'id' && t.v === 'time') { this.next(); return { base: 'time', width: 64, signed: false, four: true }; }
    if (this.eat('enum')) {
      let base = { base: 'int', width: 32, signed: true, four: false };
      if (!this.is('{')) base = this.type();
      this.expect('{');
      const items = [];
      let val = 0;
      while (!this.is('}')) {
        const it = this.peek();
        const name = this.ident('an enum value name');
        if (this.eat('=')) { const e = this.expr(); if (e.k !== 'num') this.fail('Enum values must be plain numbers here.', it); val = e.value; }
        items.push({ name, value: val++ });
        if (!this.eat(',')) break;
      }
      this.expect('}');
      return { ...base, base: 'enum', items };
    }
    if (t.t === 'id') {
      this.next();
      if (this.eat('#')) { this.expect('('); this.type(); this.expect(')'); }
      if (this.is('.') && this.peek(1).t === 'id') { this.next(); this.next(); } // modport on a virtual interface
      return { base: 'named', name: t.v };
    }
    const w = this.next().v;
    if (w === 'signed' || w === 'unsigned') return { base: 'logic', width: 1, signed: w === 'signed', four: true };
    if (w === 'mailbox') {
      let of = null;
      if (this.eat('#')) { this.expect('('); of = this.type(); this.expect(')'); }
      return { base: 'mailbox', of };
    }
    if (w === 'string' || w === 'void' || w === 'event') return { base: w };
    const sizes = { int: [32, true, false], integer: [32, true, true], byte: [8, true, false], shortint: [16, true, false], longint: [64, true, false] };
    let width = 1;
    let signed = false;
    const four = w === 'logic' || w === 'reg' || w === 'wire' || w === 'integer';
    if (sizes[w]) { [width, signed] = sizes[w]; }
    if (this.eat('signed')) signed = true;
    else if (this.eat('unsigned')) signed = false;
    if (this.is('[') && !sizes[w]) {
      this.next();
      const msb = this.constInt(this.expr());
      this.expect(':');
      const lsb = this.constInt(this.expr());
      this.expect(']');
      if (this.is('[')) this.fail('Multi-dimensional packed arrays aren\'t supported. Use one packed range.');
      const base = w === 'reg' || w === 'wire' ? 'logic' : w;
      if (typeof msb !== 'number' || typeof lsb !== 'number') return { base, width: null, range: { msb, lsb }, signed, four };
      width = Math.abs(msb - lsb) + 1;
      if (width > 32) this.fail('Vectors wider than 32 bits aren\'t supported in the browser simulator yet.', t);
      return { base, width, signed, four, msb, lsb };
    }
    if (width > 32 && w === 'longint') this.fail('longint (64-bit) isn\'t supported in the browser simulator yet. int is 32 bits.', t);
    return { base: w === 'reg' || w === 'wire' ? 'logic' : w, width, signed, four };
  }

  /** A number if the expression folds to one now, else { lazy: expr } for the elaborator (parameters). */
  constInt(e) {
    const fold = (x) => {
      if (x.k === 'num' && x.value !== null) return x.value;
      if (x.k === 'bin') {
        const a = fold(x.a); const b = fold(x.b);
        if (typeof a !== 'number' || typeof b !== 'number') return null;
        return { '+': a + b, '-': a - b, '*': a * b, '/': Math.trunc(a / b) }[x.op] ?? null;
      }
      return null;
    };
    const v = fold(e);
    if (typeof v === 'number') return v;
    if (e.k === 'id' || e.k === 'bin' || e.k === 'sys') return { lazy: e };
    throw new SvError('A range needs plain numbers or parameters here, like [7:0] or [N-1:0].', e.line, e.col);
  }

  /** Unpacked dimensions after a variable name: [$], [], [4], [0:3], [int]. */
  dims() {
    const dims = [];
    while (this.is('[')) {
      const t = this.next();
      if (this.eat('$')) { if (this.eat(':')) this.expr(); this.expect(']'); dims.push({ kind: 'queue' }); continue; }
      if (this.eat(']')) { dims.push({ kind: 'dynamic' }); continue; }
      if (this.is('int') || this.is('string') || (this.peek().t === 'kw' && BASE_TYPES.has(this.peek().v))) {
        const kt = this.type();
        this.expect(']');
        dims.push({ kind: 'assoc', key: kt });
        continue;
      }
      const a = this.expr();
      if (this.eat(':')) {
        const b = this.expr();
        this.expect(']');
        const lo = this.constInt(a); const hi = this.constInt(b);
        if (typeof lo !== 'number' || typeof hi !== 'number') this.fail('Array bounds need plain numbers here.', t);
        dims.push({ kind: 'fixed', size: Math.abs(hi - lo) + 1, base: Math.min(lo, hi) });
      } else {
        this.expect(']');
        const n = this.constInt(a);
        dims.push({ kind: 'fixed', size: n, base: 0, line: t.line });
      }
    }
    return dims;
  }

  varDecl(qual, inClass = false) {
    const t0 = this.peek();
    const q = { ...qual };
    for (;;) {
      if (this.is('static') || this.is('automatic') || this.is('const') || this.is('local') || this.is('protected')) { q[this.next().v] = true; continue; }
      if (this.is('rand') || this.is('randc')) { q[this.next().v] = true; continue; }
      if (this.is('var')) { this.next(); continue; }
      break;
    }
    let virt = false;
    if (this.eat('virtual')) { virt = true; this.eat('interface'); }
    const type = this.type();
    if (virt) type.virtual = true;
    const names = [];
    do {
      const nt = this.peek();
      const name = this.ident('a variable name');
      const dims = this.dims();
      let init = null;
      if (this.eat('=')) init = this.expr();
      names.push(this.at({ name, dims, init }, nt));
    } while (this.eat(','));
    this.expect(';');
    return this.at({ k: 'var', type, names, qual: q, inClass }, t0);
  }

  // ---------------------------------------------------------------- classes
  classDecl() {
    const t0 = this.peek();
    const virt = !!this.eat('virtual');
    this.expect('class');
    const name = this.ident('the class name');
    this.typeNames.add(name);
    if (this.is('#')) this.fail('Parameterized classes aren\'t supported in the browser simulator yet.');
    let ext = null;
    let extArgs = null;
    if (this.eat('extends')) {
      ext = this.ident('the parent class');
      if (this.eat('(')) { extArgs = this.args(); }
    }
    this.expect(';');
    const items = [];
    while (!this.is('endclass')) {
      if (this.peek().t === 'eof') this.fail(`Class ${name} is never closed with endclass.`, t0);
      const it = this.classItem(name);
      if (it) items.push(it);
    }
    this.next();
    this.endLabel();
    return this.at({ k: 'class', name, ext, extArgs, virtual: virt, items }, t0);
  }

  classItem(cls) {
    const t = this.peek();
    if (this.eat(';')) return null;
    const qual = {};
    for (;;) {
      if (this.is('local') || this.is('protected') || this.is('static') || this.is('virtual') || this.is('pure') || this.is('extern')) {
        if ((this.is('virtual')) && !(this.is('function', 1) || this.is('task', 1))) break; // virtual interface field
        qual[this.next().v] = true;
        continue;
      }
      break;
    }
    if (qual.extern) this.fail('extern methods aren\'t supported. Write the body inside the class.', t);
    if (qual.pure) this.fail('pure virtual methods aren\'t supported yet. Give the method an empty body instead.', t);
    if (this.is('function') || this.is('task')) return this.funcDecl(qual);
    if (this.is('constraint')) return this.constraintDecl();
    if (this.is('covergroup')) return this.covergroup();
    if (this.is('typedef')) return this.typedef();
    if (this.isTypeStart() || this.is('rand') || this.is('randc') || this.is('virtual') || this.is('const')) return this.varDecl(qual, true);
    this.fail(`I didn't expect "${t.v}" inside class ${cls}.`, t);
  }

  funcDecl(qual) {
    const t0 = this.next();
    const isTask = t0.v === 'task';
    this.eat('automatic'); this.eat('static');
    let ret = { base: 'void' };
    if (!isTask) {
      if (this.is('new')) ret = null;
      else if (this.isTypeStart() && !(this.peek().t === 'id' && (this.is('(', 1) || this.is(';', 1)))) ret = this.type();
      else if (this.is('[')) { // function [7:0] f
        this.next(); const msb = this.constInt(this.expr()); this.expect(':'); const lsb = this.constInt(this.expr()); this.expect(']');
        ret = typeof msb === 'number' && typeof lsb === 'number' ? { base: 'logic', width: Math.abs(msb - lsb) + 1, four: true } : { base: 'logic', width: null, range: { msb, lsb }, four: true };
      } else if (!(this.peek().t === 'id')) ret = this.type();
    }
    let name;
    if (this.is('new')) { this.next(); name = 'new'; } else name = this.ident(`the ${isTask ? 'task' : 'function'}'s name`);
    if (this.is('.') || this.is('::')) this.fail('Out-of-class method bodies (Class::method) aren\'t supported. Write the body inside the class.');
    const args = [];
    if (this.eat('(')) {
      let dir = 'input';
      let type = { base: 'logic', width: 1, four: true };
      while (!this.is(')')) {
        if (this.is('input') || this.is('output') || this.is('inout') || this.is('ref') || (this.is('const') && this.is('ref', 1))) {
          if (this.eat('const')) { this.next(); dir = 'ref'; } else dir = this.next().v;
        }
        let virt = false;
        if (this.eat('virtual')) { virt = true; this.eat('interface'); }
        if (this.isTypeStart() && !(this.peek().t === 'id' && (this.is(',', 1) || this.is(')', 1) || this.is('=', 1) || this.is('[', 1)))) type = this.type();
        if (virt) type = { ...type, virtual: true };
        const at = this.peek();
        const aname = this.ident('an argument name');
        const dims = this.dims();
        let def = null;
        if (this.eat('=')) def = this.expr();
        args.push(this.at({ dir, type: dims.length ? { ...type, dims } : type, name: aname, def }, at));
        if (!this.eat(',')) break;
      }
      this.expect(')');
    }
    this.expect(';');
    const end = isTask ? 'endtask' : 'endfunction';
    const body = [];
    while (!this.is(end)) {
      if (this.peek().t === 'eof') this.fail(`This ${isTask ? 'task' : 'function'} is never closed with ${end}.`, t0);
      const s = this.stmtOrDecl();
      if (s) body.push(s);
    }
    this.next();
    this.endLabel();
    return this.at({ k: 'func', name, isTask, ret, args, body, virtual: !!qual.virtual, static: !!qual.static, local: !!qual.local }, t0);
  }

  args() {
    const out = [];
    while (!this.is(')')) {
      if (this.is(',')) { out.push(null); this.next(); continue; }
      if (this.is('.') && this.peek(1).t === 'id') this.fail('Named arguments (.name(value)) aren\'t supported in calls yet. Pass them in order.');
      out.push(this.expr());
      if (!this.eat(',')) break;
    }
    this.expect(')');
    return out;
  }

  // ---------------------------------------------------------------- constraints
  constraintDecl() {
    const t0 = this.next();
    const name = this.ident('the constraint\'s name');
    const items = this.constraintBlock();
    return this.at({ k: 'constraint', name, items }, t0);
  }

  constraintBlock() {
    this.expect('{');
    const items = [];
    while (!this.is('}')) {
      if (this.peek().t === 'eof') this.fail('This constraint block is never closed with "}".');
      items.push(this.constraintItem());
    }
    this.next();
    return items;
  }

  constraintItem() {
    const t = this.peek();
    if (this.eat('solve')) {
      const before = [this.postfix()];
      while (this.eat(',')) before.push(this.postfix());
      this.expect('before');
      const after = [this.postfix()];
      while (this.eat(',')) after.push(this.postfix());
      this.expect(';');
      return this.at({ k: 'solve', before, after }, t);
    }
    if (this.eat('if')) {
      this.expect('(');
      const c = this.expr();
      this.expect(')');
      const a = this.constraintSet();
      let b = null;
      if (this.eat('else')) b = this.constraintSet();
      return this.at({ k: 'cif', c, a, b }, t);
    }
    if (this.is('foreach')) this.fail('foreach inside constraints isn\'t supported in the browser simulator yet.');
    if (this.is('unique')) this.fail('unique constraints aren\'t supported in the browser simulator yet.');
    const soft = !!this.eat('soft');
    const e = this.expr();
    if (this.eat('->')) {
      const set = this.constraintSet();
      return this.at({ k: 'cimpl', c: e, a: set, soft }, t);
    }
    if (this.eat('dist')) {
      const d = this.distList();
      this.expect(';');
      return this.at({ k: 'cdist', e, items: d, soft }, t);
    }
    this.expect(';');
    return this.at({ k: 'cexpr', e, soft }, t);
  }

  constraintSet() {
    if (this.is('{')) return this.constraintBlock();
    return [this.constraintItem()];
  }

  distList() {
    this.expect('{');
    const items = [];
    while (!this.is('}')) {
      const t = this.peek();
      let lo; let hi;
      if (this.eat('[')) { lo = this.expr(); this.expect(':'); hi = this.is('$') ? (this.next(), null) : this.expr(); this.expect(']'); }
      else { lo = this.expr(); hi = lo; }
      let w = { k: 'num', value: 1 };
      let per = 'item';
      if (this.eat(':=')) w = this.expr();
      else if (this.eat(':/')) { w = this.expr(); per = 'range'; }
      items.push(this.at({ lo, hi, w, per, range: lo !== hi }, t));
      if (!this.eat(',')) break;
    }
    this.expect('}');
    return items;
  }

  // ---------------------------------------------------------------- covergroups
  covergroup() {
    const t0 = this.next();
    const name = this.ident('the covergroup\'s name');
    this.typeNames.add(name);
    const node = this.at({ k: 'covergroup', name, args: [], event: null, sampleArgs: null, items: [], options: [] }, t0);
    if (this.eat('(')) {
      while (!this.is(')')) {
        this.eat('input'); this.eat('ref');
        const type = this.isTypeStart() && !(this.peek().t === 'id' && (this.is(',', 1) || this.is(')', 1))) ? this.type() : { base: 'int', width: 32, signed: true };
        node.args.push({ type, name: this.ident() });
        if (!this.eat(',')) break;
      }
      this.expect(')');
    }
    if (this.is('@')) { this.next(); node.event = this.eventControl(); }
    else if (this.eat('with')) {
      this.expect('function');
      const id = this.ident();
      if (id !== 'sample') this.fail('The covergroup function must be called sample.');
      this.expect('(');
      node.sampleArgs = [];
      while (!this.is(')')) {
        this.eat('input');
        const type = this.isTypeStart() && !(this.peek().t === 'id' && (this.is(',', 1) || this.is(')', 1))) ? this.type() : { base: 'logic', width: 1 };
        node.sampleArgs.push({ type, name: this.ident() });
        if (!this.eat(',')) break;
      }
      this.expect(')');
    }
    this.expect(';');
    while (!this.is('endgroup')) {
      const t = this.peek();
      if (t.t === 'eof') this.fail(`Covergroup ${name} is never closed with endgroup.`, t0);
      if (this.eat(';')) continue;
      if (this.is('option') || this.is('type_option')) {
        this.next(); this.expect('.');
        const opt = this.ident('an option name');
        this.expect('=');
        node.options.push({ name: opt, value: this.expr() });
        this.expect(';');
        continue;
      }
      let label = null;
      if (t.t === 'id' && this.is(':', 1)) { label = t.v; this.next(); this.next(); }
      if (this.is('coverpoint')) node.items.push(this.coverpoint(label));
      else if (this.is('cross')) node.items.push(this.crossDecl(label));
      else this.fail(`Expected coverpoint or cross in covergroup ${name}, not "${this.peek().v}".`);
    }
    this.next();
    this.endLabel();
    return node;
  }

  iff() {
    if (!this.eat('iff')) return null;
    this.expect('(');
    const e = this.expr();
    this.expect(')');
    return e;
  }

  coverpoint(label) {
    const t0 = this.next();
    const e = this.expr();
    const node = this.at({ k: 'coverpoint', label, e, iff: this.iff(), bins: [], options: [] }, t0);
    if (this.eat(';')) return node;
    this.expect('{');
    while (!this.is('}')) {
      const t = this.peek();
      if (this.eat(';')) continue;
      if (this.is('option')) {
        this.next(); this.expect('.');
        const opt = this.ident(); this.expect('='); node.options.push({ name: opt, value: this.expr() }); this.expect(';');
        continue;
      }
      const wildcard = !!this.eat('wildcard');
      if (!(this.is('bins') || this.is('ignore_bins') || this.is('illegal_bins'))) this.fail(`Expected bins, ignore_bins or illegal_bins, not "${t.v}".`);
      const kind = this.next().v;
      const name = this.ident('a bin name');
      let array = null;
      if (this.eat('[')) { array = this.is(']') ? 'auto' : this.expr(); this.expect(']'); }
      this.expect('=');
      const b = this.at({ kind, name, array, wildcard, values: null, isDefault: false, trans: null }, t);
      if (this.eat('default')) b.isDefault = true;
      else if (this.is('(')) b.trans = this.transList();
      else b.values = this.rangeList();
      b.iff = this.iff();
      this.expect(';');
      node.bins.push(b);
    }
    this.next();
    return node;
  }

  transList() {
    const seqs = [];
    do {
      this.expect('(');
      const steps = [this.rangeItems(')')];
      while (this.eat('=') || this.is('=>')) {
        // lexer gives '=' then '>' for =>
        this.expect('>');
        steps.push(this.rangeItems(')'));
      }
      this.expect(')');
      seqs.push(steps);
    } while (this.eat(','));
    return seqs;
  }

  /** Values up to (not including) the closer: 1, 2, [3:5] */
  rangeItems(closer) {
    const items = [];
    for (;;) {
      if (this.eat('[')) {
        const lo = this.is('$') ? (this.next(), null) : this.expr();
        this.expect(':');
        const hi = this.is('$') ? (this.next(), null) : this.expr();
        this.expect(']');
        items.push({ lo, hi });
      } else {
        const e = this.expr(true);
        items.push({ lo: e, hi: e });
      }
      if (!this.eat(',')) break;
      if (this.is(closer)) break;
    }
    return items;
  }

  rangeList() {
    this.expect('{');
    const items = this.is('}') ? [] : this.rangeItems('}');
    this.expect('}');
    return items;
  }

  crossDecl(label) {
    const t0 = this.next();
    const points = [this.ident('a coverpoint name')];
    while (this.eat(',')) points.push(this.ident('a coverpoint name'));
    const node = this.at({ k: 'cross', label, points, iff: this.iff(), bins: [] }, t0);
    if (this.eat(';')) return node;
    this.expect('{');
    while (!this.is('}')) {
      const t = this.peek();
      if (this.eat(';')) continue;
      if (!(this.is('bins') || this.is('ignore_bins') || this.is('illegal_bins'))) this.fail(`Expected bins or ignore_bins in a cross, not "${t.v}".`);
      const kind = this.next().v;
      const name = this.ident('a bin name');
      this.expect('=');
      const sel = this.binsSelect();
      this.expect(';');
      node.bins.push(this.at({ kind, name, sel }, t));
    }
    this.next();
    return node;
  }

  binsSelect() {
    let a = this.binsSelectAtom();
    for (;;) {
      if (this.eat('&&')) a = { k: 'and', a, b: this.binsSelectAtom() };
      else if (this.eat('||')) a = { k: 'or', a, b: this.binsSelectAtom() };
      else return a;
    }
  }

  binsSelectAtom() {
    if (this.eat('!')) return { k: 'not', a: this.binsSelectAtom() };
    if (this.eat('(')) { const s = this.binsSelect(); this.expect(')'); return s; }
    this.expect('binsof', 'Cross bins are written with binsof(point), like binsof(a) intersect {0}.');
    this.expect('(');
    const point = this.ident();
    let bin = null;
    if (this.eat('.')) bin = this.ident();
    this.expect(')');
    let set = null;
    if (this.eat('intersect')) set = this.rangeList();
    return { k: 'binsof', point, bin, set };
  }

  // ---------------------------------------------------------------- SVA
  propertyDecl(kind) {
    const t0 = this.next();
    const name = this.ident(`the ${kind}'s name`);
    const args = [];
    if (this.eat('(')) {
      while (!this.is(')')) {
        if (this.isTypeStart() && !(this.peek().t === 'id' && (this.is(',', 1) || this.is(')', 1)))) this.type();
        args.push(this.ident('an argument name'));
        if (!this.eat(',')) break;
      }
      this.expect(')');
    }
    this.expect(';');
    const spec = this.propSpec(kind === 'sequence');
    this.eat(';');
    this.expect(kind === 'property' ? 'endproperty' : 'endsequence');
    this.endLabel();
    return this.at({ k: kind, name, args, spec }, t0);
  }

  propSpec(seqOnly = false) {
    const t = this.peek();
    let clock = null;
    let disable = null;
    if (this.is('@')) { this.next(); clock = this.eventControl(); }
    if (this.eat('disable')) {
      this.expect('iff');
      this.expect('(');
      disable = this.expr();
      this.expect(')');
    }
    const prop = seqOnly ? this.seqExpr() : this.propExpr();
    return this.at({ clock, disable, prop }, t);
  }

  assertionItem(label, t0) {
    const kind = this.next().v;
    this.expect('property', `Concurrent assertions are written ${kind} property (...). For an immediate check, put it inside an initial or always block.`);
    this.expect('(');
    const spec = this.propSpec();
    this.expect(')');
    let pass = null;
    let fail = null;
    if (!this.is(';') && !this.is('else')) pass = this.stmt();
    else if (this.is(';')) this.next();
    if (this.eat('else')) fail = this.stmt();
    return this.at({ k: 'assertion', kind, label, spec, pass, fail }, t0);
  }

  propExpr() {
    const t = this.peek();
    if (this.eat('not')) return this.at({ k: 'pnot', p: this.propExpr() }, t);
    if (this.is('if')) this.fail('if/else inside a property isn\'t supported yet. Use |-> instead.');
    const a = this.seqExpr();
    if (this.is('|->') || this.is('|=>')) {
      const op = this.next().v;
      const b = this.propExpr();
      return this.at({ k: 'impl', a, b, overlap: op === '|->' }, t);
    }
    return a;
  }

  seqExpr() {
    let a = this.seqThroughout();
    for (;;) {
      const t = this.peek();
      if (this.eat('or')) a = this.at({ k: 'sor', a, b: this.seqThroughout() }, t);
      else return a;
    }
  }

  seqThroughout() {
    let a = this.seqAnd();
    const t = this.peek();
    if (this.eat('throughout')) {
      if (a.k !== 'bool') this.fail('The left side of throughout must be a plain condition.', t);
      return this.at({ k: 'throughout', e: a.e, s: this.seqThroughout() }, t);
    }
    return a;
  }

  seqAnd() {
    let a = this.seqConcat();
    for (;;) {
      const t = this.peek();
      if (this.eat('and')) a = this.at({ k: 'sand', a, b: this.seqConcat() }, t);
      else if (this.eat('intersect')) a = this.at({ k: 'intersect', a, b: this.seqConcat() }, t);
      else if (this.is('within')) this.notYet('within');
      else return a;
    }
  }

  cycleDelay() {
    const t = this.expect('##');
    if (this.eat('[')) {
      if (this.eat('*')) { this.expect(']'); return { lo: 0, hi: Infinity }; }
      if (this.eat('+')) { this.expect(']'); return { lo: 1, hi: Infinity }; }
      const lo = this.constInt(this.expr());
      this.expect(':');
      let hi;
      if (this.eat('$')) hi = Infinity; else hi = this.constInt(this.expr());
      this.expect(']');
      if (hi < lo) this.fail('In ##[m:n], n must not be smaller than m.', t);
      return { lo, hi };
    }
    const n = this.peek();
    if (n.t === 'num') { this.next(); return { lo: n.value, hi: n.value }; }
    if (n.t === 'id') { this.next(); const p = { lazy: this.at({ k: 'id', name: n.v }, n) }; return { lo: p, hi: p }; }
    if (this.eat('(')) { const v = this.constInt(this.expr()); this.expect(')'); return { lo: v, hi: v }; }
    this.fail('## needs a number of cycles after it, like ##1 or ##[1:3].');
  }

  seqConcat() {
    const t = this.peek();
    let a;
    if (this.is('##')) {
      const d = this.cycleDelay();
      a = this.at({ k: 'delay', a: null, ...d, b: this.seqRep() }, t);
    } else a = this.seqRep();
    while (this.is('##')) {
      const tt = this.peek();
      const d = this.cycleDelay();
      a = this.at({ k: 'delay', a, ...d, b: this.seqRep() }, tt);
    }
    return a;
  }

  seqRep() {
    const a = this.seqPrimary();
    if (this.is('[') && (this.is('*', 1) || this.is('->', 1) || this.is('=', 1) || this.is('+', 1))) {
      const t = this.next();
      const kind = this.next().v;
      if (kind === '+') { this.expect(']'); return this.at({ k: 'rep', s: a, kind: '*', lo: 1, hi: Infinity }, t); }
      if (kind === '*' && this.eat(']')) return this.at({ k: 'rep', s: a, kind: '*', lo: 0, hi: Infinity }, t);
      const lo = this.constInt(this.expr());
      let hi = lo;
      if (this.eat(':')) hi = this.eat('$') ? Infinity : this.constInt(this.expr());
      this.expect(']');
      if (kind !== '*' && a.k !== 'bool') this.fail(`[${kind}n] repeats a plain condition, not a whole sequence.`, t);
      return this.at({ k: 'rep', s: a, kind, lo, hi }, t);
    }
    return a;
  }

  seqPrimary() {
    const t = this.peek();
    if (this.is('first_match')) {
      this.next(); this.expect('(');
      const s = this.seqExpr();
      this.expect(')');
      return this.at({ k: 'first_match', s }, t);
    }
    if (this.is('(')) {
      // Either a parenthesised condition (a && b) or a sequence (a ##1 b).
      const save = this.i;
      try {
        const e = this.expr(false, true);
        if (!(this.is('##') || this.is('and') || this.is('or') || this.is('intersect') || this.is('throughout') || this.is('|->') || this.is('|=>') || this.is(')') || this.is(';') || this.is('[') || this.is('peof') || this.peek().t === 'eof')) throw new Error('not a plain condition');
        return this.at({ k: 'bool', e }, t);
      } catch (err) {
        if (err instanceof SvError && err.unsupported) throw err;
        this.i = save;
      }
      this.next();
      const p = this.propExpr();
      this.expect(')');
      return p;
    }
    const e = this.expr(false, true);
    return this.at({ k: 'bool', e }, t);
  }

  eventControl() {
    // after '@'
    const t = this.peek();
    if (this.eat('*')) this.fail('@* belongs in the design (always_comb). A testbench waits on a named event or a clock edge.', t);
    const list = [];
    if (this.eat('(')) {
      do {
        let edge = null;
        if (this.is('posedge') || this.is('negedge')) edge = this.next().v;
        list.push({ edge, e: this.expr() });
      } while (this.eat('or') || this.eat(','));
      this.expect(')');
    } else {
      list.push({ edge: null, e: this.postfix() });
    }
    return list;
  }

  // ---------------------------------------------------------------- statements
  stmtOrDecl() {
    const t = this.peek();
    if (this.isDeclStart()) return { ...this.varDecl({}), k: 'decl' };
    return this.stmt();
    // (unreachable)
    void t;
  }

  isDeclStart() {
    const t = this.peek();
    if (this.is('automatic') || this.is('static') || this.is('const')) return true;
    if (this.is('virtual')) return true;
    if (t.t === 'kw' && (BASE_TYPES.has(t.v) || t.v === 'enum')) return !(t.v === 'void' && this.is("'", 1));
    if (t.t === 'id' && this.typeNames.has(t.v)) {
      // "item it;" or "item it = new;" vs "obj.method();" - a declaration has a name right after the type.
      if (this.peek(1).t === 'id') return true;
      if (this.is('#', 1)) return true;
    }
    return false;
  }

  block(endKw) {
    const body = [];
    while (!this.is(endKw)) {
      if (this.peek().t === 'eof') this.fail(`Missing "${endKw}".`);
      const s = this.stmtOrDecl();
      if (s) body.push(s);
    }
    return body;
  }

  stmt() {
    const t = this.peek();
    if (this.eat(';')) return this.at({ k: 'null' }, t);
    if (this.eat('begin')) {
      let label = null;
      if (this.eat(':')) label = this.ident();
      const body = this.block('end');
      this.next();
      this.endLabel();
      return this.at({ k: 'block', label, body }, t);
    }
    if (this.eat('fork')) {
      if (this.eat(':')) this.ident();
      const body = [];
      while (!(this.is('join') || this.is('join_any') || this.is('join_none'))) {
        if (this.peek().t === 'eof') this.fail('This fork is never closed with join, join_any or join_none.', t);
        const s = this.stmtOrDecl();
        if (s) body.push(s);
      }
      const join = this.next().v;
      this.endLabel();
      return this.at({ k: 'fork', body, join }, t);
    }
    if (this.is('unique') || this.is('priority')) this.next();
    if (this.eat('if')) {
      this.expect('(');
      const c = this.expr();
      this.expect(')', 'The condition in an if needs a closing ")".');
      const a = this.stmt();
      let b = null;
      if (this.eat('else')) b = this.stmt();
      return this.at({ k: 'if', c, a, b }, t);
    }
    if (this.is('case') || this.is('casez') || this.is('casex')) {
      const kind = this.next().v;
      this.expect('(');
      const e = this.expr();
      this.expect(')');
      if (this.is('inside')) this.fail('case ... inside isn\'t supported yet. Use if/else with inside.');
      const items = [];
      while (!this.is('endcase')) {
        if (this.peek().t === 'eof') this.fail('This case is never closed with endcase.', t);
        if (this.eat('default')) { this.eat(':'); items.push({ labels: null, body: this.stmt() }); continue; }
        const labels = [this.expr()];
        while (this.eat(',')) labels.push(this.expr());
        this.expect(':');
        items.push({ labels, body: this.stmt() });
      }
      this.next();
      return this.at({ k: 'case', kind, e, items }, t);
    }
    if (this.eat('for')) {
      this.expect('(');
      const init = [];
      while (!this.is(';')) {
        if (this.isTypeStart()) {
          const type = this.type();
          const nt = this.peek();
          const name = this.ident();
          this.expect('=');
          init.push(this.at({ k: 'decl', type, names: [{ name, dims: [], init: this.expr(), line: nt.line }], qual: {} }, nt));
        } else init.push(this.simpleAssign());
        if (!this.eat(',')) break;
      }
      this.expect(';');
      const c = this.is(';') ? null : this.expr();
      this.expect(';');
      const step = [];
      while (!this.is(')')) { step.push(this.simpleAssign()); if (!this.eat(',')) break; }
      this.expect(')');
      return this.at({ k: 'for', init, c, step, body: this.stmt() }, t);
    }
    if (this.eat('foreach')) {
      this.expect('(');
      const arr = this.postfix(true);
      this.expect('[');
      const vars = [];
      while (!this.is(']')) { vars.push(this.is(',') ? null : this.ident('a loop variable')); if (!this.eat(',')) break; }
      this.expect(']');
      this.expect(')');
      return this.at({ k: 'foreach', arr, vars, body: this.stmt() }, t);
    }
    if (this.eat('repeat')) {
      this.expect('('); const n = this.expr(); this.expect(')');
      return this.at({ k: 'repeat', n, body: this.stmt() }, t);
    }
    if (this.eat('while')) {
      this.expect('('); const c = this.expr(); this.expect(')');
      return this.at({ k: 'while', c, body: this.stmt() }, t);
    }
    if (this.eat('do')) {
      const body = this.stmt();
      this.expect('while'); this.expect('('); const c = this.expr(); this.expect(')'); this.expect(';');
      return this.at({ k: 'do', body, c }, t);
    }
    if (this.eat('forever')) return this.at({ k: 'forever', body: this.stmt() }, t);
    if (this.eat('#')) {
      let d;
      if (this.eat('(')) { d = this.expr(); this.expect(')'); }
      else {
        const n = this.peek();
        if (n.t === 'num') { this.next(); d = { k: 'num', value: n.value, line: n.line }; }
        else if (n.t === 'id') { this.next(); d = this.at({ k: 'id', name: n.v }, n); }
        else this.fail('# needs a delay after it, like #10.');
      }
      return this.at({ k: 'delay', d, body: this.stmt() }, t);
    }
    if (this.is('##')) this.fail('## is a cycle delay for assertions. In procedural code, wait for clock edges with repeat (n) @(posedge clk);', t);
    if (this.eat('@')) {
      const ev = this.eventControl();
      return this.at({ k: 'event', ev, body: this.stmt() }, t);
    }
    if (this.eat('wait')) {
      if (this.eat('fork')) { this.expect(';'); return this.at({ k: 'waitfork' }, t); }
      this.expect('('); const c = this.expr(); this.expect(')');
      return this.at({ k: 'wait', c, body: this.stmt() }, t);
    }
    if (this.is('->')) { this.next(); const e = this.postfix(); this.expect(';'); return this.at({ k: 'trigger', e }, t); }
    if (this.eat('return')) {
      const e = this.is(';') ? null : this.expr();
      this.expect(';');
      return this.at({ k: 'return', e }, t);
    }
    if (this.eat('break')) { this.expect(';'); return this.at({ k: 'break' }, t); }
    if (this.eat('continue')) { this.expect(';'); return this.at({ k: 'continue' }, t); }
    if (this.eat('disable')) {
      if (this.eat('fork')) { this.expect(';'); return this.at({ k: 'disablefork' }, t); }
      this.fail('Only disable fork is supported.');
    }
    if (this.is('assert') || this.is('assume') || this.is('cover')) {
      const kind = this.next().v;
      if (this.is('property')) this.fail('assert property goes at module level, outside initial and always blocks.', t);
      if (this.eat('#')) this.expect('0');
      if (this.is('final')) this.next();
      this.expect('(');
      const c = this.expr();
      this.expect(')');
      let pass = null;
      let fail = null;
      if (this.eat(';')) { /* no action */ } else if (!this.is('else')) pass = this.stmt();
      if (this.eat('else')) fail = this.stmt();
      return this.at({ k: 'iassert', kind, c, pass, fail }, t);
    }
    if (t.t === 'id' && this.is(':', 1) && (this.is('assert', 2) || this.is('begin', 2))) {
      // labelled statement
      this.next(); this.next();
      const s = this.stmt();
      s.label = t.v;
      return s;
    }
    if (t.t === 'kw' && NOT_YET[t.v]) this.notYet(t.v, t);
    if (t.t === 'id' && (t.v === 'randcase' || t.v === 'randsequence')) this.notYet(t.v, t);
    if (this.is('void') && this.is("'", 1)) {
      this.next(); this.next();
      this.expect('(');
      const e = this.expr();
      this.expect(')');
      this.expect(';');
      return this.at({ k: 'expr', e, discard: true }, t);
    }
    const s = this.simpleAssign(true);
    this.expect(';');
    return s;
  }

  /** x = e, x <= e, x += e, x++, f(args), obj.m(args) */
  simpleAssign(allowNba = false) {
    const t = this.peek();
    if (this.is('++') || this.is('--')) { const op = this.next().v; return this.at({ k: 'incdec', op, lhs: this.postfix() }, t); }
    const lhs = this.postfix();
    const n = this.peek();
    if (n.t === 'op' && ASSIGN_OPS.has(n.v)) {
      this.next();
      if (n.v === '=' && this.is('#')) this.fail('Intra-assignment delays (a = #5 b) aren\'t supported. Put the delay on its own: #5 a = b;');
      return this.at({ k: 'assign', op: n.v, lhs, rhs: this.expr() }, t);
    }
    if (allowNba && this.is('<=')) {
      this.next();
      return this.at({ k: 'assign', op: '<=', lhs, rhs: this.expr() }, t);
    }
    if (this.is('++') || this.is('--')) return this.at({ k: 'incdec', op: this.next().v, lhs }, t);
    if (lhs.k === 'call' || lhs.k === 'sys' || lhs.k === 'id' || lhs.k === 'member') {
      return this.at({ k: 'expr', e: lhs }, t);
    }
    this.fail(`I expected an assignment or a call here, after "${n.v}".`, n);
  }

  // ---------------------------------------------------------------- expressions
  /** noInside: stop at "," inside range lists. inSeq: leave [*n] and friends to the sequence parser. */
  expr(_noComma = false, inSeq = false) {
    this.inSeq = inSeq;
    const e = this.ternary();
    this.inSeq = false;
    return e;
  }

  ternary() {
    const c = this.binary(0);
    if (this.is('?')) {
      const t = this.next();
      const a = this.ternary();
      this.expect(':');
      const b = this.ternary();
      return this.at({ k: 'cond', c, a, b }, t);
    }
    return c;
  }

  binary(level) {
    if (level >= BIN.length) return this.unary();
    let a = this.binary(level + 1);
    for (;;) {
      const t = this.peek();
      if (!((t.t === 'op' || t.t === 'kw') && BIN[level].includes(t.v))) return a;
      this.next();
      if (t.v === 'inside') {
        const set = this.rangeList();
        a = this.at({ k: 'inside', e: a, set }, t);
        continue;
      }
      const b = t.v === '**' ? this.binary(level) : this.binary(level + 1);
      a = this.at({ k: 'bin', op: t.v, a, b }, t);
    }
  }

  unary() {
    const t = this.peek();
    if (t.t === 'op' && ['!', '~', '-', '+', '&', '|', '^', '~&', '~|', '~^', '^~'].includes(t.v)) {
      this.next();
      return this.at({ k: 'un', op: t.v, e: this.unary() }, t);
    }
    if (t.t === 'op' && (t.v === '++' || t.v === '--')) this.fail('++ and -- can only be used as their own statement, like count++;', t);
    return this.postfix();
  }

  postfix(stopAtIndex = false) {
    let e = this.primary();
    for (;;) {
      const t = this.peek();
      if (this.is('.')) {
        this.next();
        const nt = this.peek();
        let name;
        if (nt.t === 'id' || (nt.t === 'kw' && ['new', 'randomize', 'size', 'delete', 'option'].includes(nt.v))) name = this.next().v;
        else name = this.ident('a field or method name');
        e = this.at({ k: 'member', obj: e, name }, nt);
        continue;
      }
      if (this.is('::')) this.fail('The :: scope operator isn\'t supported. Inside a class, use this. or the field name.', t);
      if (this.is('[')) {
        if (stopAtIndex) return e;
        if (this.inSeq && (this.is('*', 1) || this.is('->', 1) || this.is('=', 1) || this.is('+', 1))) return e;
        this.next();
        if (this.is('$') && this.is(']', 1)) { this.next(); this.next(); e = this.at({ k: 'index', obj: e, idx: { k: 'dollar' } }, t); continue; }
        const inSeq = this.inSeq; this.inSeq = false;
        const a = this.ternary();
        if (this.eat(':')) {
          const b = this.ternary();
          this.expect(']');
          this.inSeq = inSeq;
          e = this.at({ k: 'slice', obj: e, msb: a, lsb: b, mode: ':' }, t);
          continue;
        }
        if (this.is('+') && this.is(':', 1)) { this.next(); this.next(); const w = this.ternary(); this.expect(']'); this.inSeq = inSeq; e = this.at({ k: 'slice', obj: e, msb: a, lsb: w, mode: '+:' }, t); continue; }
        if (this.is('-') && this.is(':', 1)) { this.next(); this.next(); const w = this.ternary(); this.expect(']'); this.inSeq = inSeq; e = this.at({ k: 'slice', obj: e, msb: a, lsb: w, mode: '-:' }, t); continue; }
        this.expect(']');
        this.inSeq = inSeq;
        e = this.at({ k: 'index', obj: e, idx: a }, t);
        continue;
      }
      if (this.is('(') && (e.k === 'id' || e.k === 'member')) {
        this.next();
        const inSeq = this.inSeq; this.inSeq = false;
        const args = this.args();
        this.inSeq = inSeq;
        const call = this.at({ k: 'call', fn: e, args, with: null }, t);
        if (this.is('with') && ((e.k === 'member' && e.name === 'randomize') || (e.k === 'id' && e.name === 'randomize'))) {
          this.next();
          if (this.is('(')) { this.next(); while (!this.eat(')')) this.next(); } // with (a, b): restrict list; ignored
          call.with = this.constraintBlock();
        } else if (this.is('with')) {
          this.fail('Array methods with "with (...)" aren\'t supported yet.');
        }
        e = call;
        continue;
      }
      if (this.is("'") && this.is('(', 1)) {
        // cast: type'(x) where the type was an identifier (enum typedef)
        this.next(); this.next();
        const inner = this.expr();
        this.expect(')');
        e = this.at({ k: 'cast', to: e.k === 'id' ? { base: 'named', name: e.name } : null, width: null, e: inner }, t);
        continue;
      }
      return e;
    }
  }

  primary() {
    const t = this.peek();
    if (t.t === 'num') {
      this.next();
      if (this.is("'") && this.is('(', 1)) {
        this.next(); this.next();
        const e = this.expr();
        this.expect(')');
        return this.at({ k: 'cast', width: t.value, e }, t);
      }
      return this.at({ k: 'num', value: t.value, width: t.width, signed: t.signed, fill: t.fill, real: t.real }, t);
    }
    if (t.t === 'str') { this.next(); return this.at({ k: 'str', v: t.v }, t); }
    if (t.t === 'sys') {
      this.next();
      let args = [];
      if (this.eat('(')) args = this.args();
      return this.at({ k: 'sys', name: t.v, args }, t);
    }
    if (t.t === 'id') { this.next(); return this.at({ k: 'id', name: t.v }, t); }
    if (t.t === 'kw') {
      if (t.v === 'this') { this.next(); return this.at({ k: 'this' }, t); }
      if (t.v === 'super') { this.next(); return this.at({ k: 'super' }, t); }
      if (t.v === 'null') { this.next(); return this.at({ k: 'null' }, t); }
      if (t.v === 'new') {
        this.next();
        let size = null;
        if (this.eat('[')) { size = this.ternary(); this.expect(']'); }
        let args = [];
        if (this.eat('(')) args = this.args();
        return this.at({ k: 'new', args, size }, t);
      }
      if (t.v === 'randomize') { this.next(); return this.at({ k: 'id', name: 'randomize' }, t); }
      if (['int', 'bit', 'logic', 'byte', 'shortint', 'string', 'integer', 'signed', 'unsigned'].includes(t.v) && this.is("'", 1)) {
        this.next(); this.next(); this.expect('(');
        const e = this.expr();
        this.expect(')');
        return this.at({ k: 'cast', to: { int: { base: 'int', width: 32, signed: true }, bit: { base: 'bit', width: 1 }, logic: { base: 'logic', width: 1, four: true }, byte: { base: 'byte', width: 8, signed: true }, shortint: { base: 'shortint', width: 16, signed: true }, integer: { base: 'integer', width: 32, signed: true, four: true }, string: { base: 'string' }, signed: { base: 'signed' }, unsigned: { base: 'unsigned' } }[t.v], e }, t);
      }
      if (NOT_YET[t.v]) this.notYet(t.v, t);
    }
    if (this.eat('(')) {
      const inSeq = this.inSeq; this.inSeq = false;
      const e = this.ternary();
      this.inSeq = inSeq;
      this.expect(')');
      return e;
    }
    if (this.eat('{')) {
      if (this.is('}')) { this.next(); return this.at({ k: 'concat', items: [] }, t); }
      const first = this.ternary();
      if (this.is('{')) {
        this.next();
        const items = [this.ternary()];
        while (this.eat(',')) items.push(this.ternary());
        this.expect('}');
        this.expect('}');
        return this.at({ k: 'repl', n: first, items }, t);
      }
      const items = [first];
      while (this.eat(',')) items.push(this.ternary());
      this.expect('}');
      return this.at({ k: 'concat', items }, t);
    }
    if (this.eat("'{")) {
      const items = [];
      if (!this.is('}')) { items.push(this.ternary()); while (this.eat(',')) items.push(this.ternary()); }
      this.expect('}');
      return this.at({ k: 'apat', items }, t);
    }
    if (this.is('$')) { this.next(); return this.at({ k: 'dollar' }, t); }
    this.fail(t.t === 'eof' ? 'The file ended in the middle of an expression.' : `I expected a value here, not "${t.v}".`, t);
  }
}
