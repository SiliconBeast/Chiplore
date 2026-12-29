// A parser for Verilog, IEEE 1364-2005: everything except config blocks and specify paths
// (which are read and skipped). Errors are written for someone reading Verilog for the
// first time: what was expected, what was found, and the usual cause.
import { lex, VlogError, SV_WORDS } from './lex.js';
import { literal } from './value.js';

const NETS = new Set(['wire', 'tri', 'wand', 'wor', 'triand', 'trior', 'tri0', 'tri1', 'trireg', 'supply0', 'supply1', 'uwire']);
const VARS = new Set(['reg', 'integer', 'time', 'real', 'realtime', 'event']);
const GATES = new Set(['and', 'nand', 'or', 'nor', 'xor', 'xnor', 'buf', 'not', 'bufif0', 'bufif1', 'notif0', 'notif1', 'pullup', 'pulldown',
  'nmos', 'pmos', 'cmos', 'rnmos', 'rpmos', 'rcmos', 'tran', 'rtran', 'tranif0', 'tranif1', 'rtranif0', 'rtranif1']);
const STRENGTH = { supply0: [0, 7], strong0: [0, 6], pull0: [0, 5], weak0: [0, 3], highz0: [0, 0], supply1: [1, 7], strong1: [1, 6], pull1: [1, 5], weak1: [1, 3], highz1: [1, 0], small: ['c', 1], medium: ['c', 2], large: ['c', 4] };
const BIN = [['||'], ['&&'], ['|'], ['^', '^~', '~^'], ['&'], ['==', '!=', '===', '!=='], ['<', '<=', '>', '>='], ['<<', '>>', '<<<', '>>>'], ['+', '-'], ['*', '/', '%'], ['**']];
const LEVEL = new Map(BIN.flatMap((ops, i) => ops.map((o) => [o, i])));
const UNARY = new Set(['+', '-', '!', '~', '&', '~&', '|', '~|', '^', '~^', '^~']);

const an = (w) => (/^[aeiou]/.test(w) ? 'an' : 'a');

export function parse(src, opts = {}) {
  return new Parser(lex(src, opts)).source();
}

class Parser {
  constructor(toks) { this.toks = toks; this.i = 0; }

  // ------------------------------------------------------------ helpers
  get tok() { return this.toks[this.i]; }
  peek(k = 1) { return this.toks[Math.min(this.i + k, this.toks.length - 1)]; }
  is(v, k = 0) { const t = this.peek(k); return (t.t === 'op' || t.t === 'kw') && t.v === v; }
  eat(v) { return this.is(v) ? this.toks[this.i++] : null; }
  next() { return this.toks[this.i++]; }
  fail(msg, at = this.tok) { throw new VlogError(msg, at); }
  shown(t = this.tok) { return t.t === 'eof' ? 'the end of the file' : t.t === 'str' ? 'a string' : `"${t.v}"`; }
  node(k, at, rest) { return { k, line: at.line, col: at.col, ...(at.file && { file: at.file }), ...rest }; }

  expect(v, why = '') {
    if (this.is(v)) return this.next();
    const prev = this.toks[this.i - 1], t = this.tok;
    this.svWord(prev);
    this.svWord(t);
    // A missing semicolon is noticed on the next line, but belongs to the end of the last one.
    if (v === ';' && prev && (prev.line < t.line || t.t === 'eof')) this.fail(`There's a semicolon missing at the end of this line.`, prev);
    return this.fail(`Expected "${v}" ${why ? `${why} ` : ''}but found ${this.shown()}.`);
  }
  svWord(t) {
    if (t?.t !== 'id' || !(t.v in SV_WORDS)) return;
    const say = SV_WORDS[t.v];
    this.fail(`"${t.v}" is a SystemVerilog word, and this is plain Verilog.${say ? ` Here you'd write ${say}.` : ''}`, t);
  }
  /** "logic q" or "int [3:0] x" where a name belongs: a SystemVerilog type. A wire called bit is fine. */
  svType() {
    const t = this.tok;
    if (t.t !== 'id' || !(t.v in SV_WORDS)) return;
    let k = 1;
    for (let deep = 0; this.is('[', k) || deep; k++) { if (this.is('[', k)) deep++; if (this.is(']', k)) deep--; if (this.peek(k).t === 'eof') return; }
    if (this.peek(k).t === 'id') this.svWord(t);
  }
  ident(what = 'a name') {
    const t = this.tok;
    if (t.t === 'id') return this.next().v;
    if (t.t === 'kw') this.fail(`Expected ${what} here, but "${t.v}" is one of Verilog's own words, so nothing can be called that.`);
    return this.fail(`Expected ${what} but found ${this.shown()}.`);
  }
  list(one, close = null) {
    const out = [];
    do out.push(one()); while (this.eat(','));
    if (close) this.expect(close);
    return out;
  }

  // ------------------------------------------------------------ the file
  source() {
    const modules = [], udps = [];
    while (this.tok.t !== 'eof') {
      if (this.eat(';')) continue;
      if (this.is('module') || this.is('macromodule')) modules.push(this.module());
      else if (this.is('primitive')) udps.push(this.udp());
      else if (this.is('config')) { while (!this.eat('endconfig')) { if (this.tok.t === 'eof') this.fail('This config is never closed.'); this.next(); } }
      else {
        this.svWord(this.tok);
        if (this.is('endmodule')) this.fail('This endmodule has no module to close. The module above may have ended already, or its first line may be missing.');
        this.fail(modules.length
          ? `Everything in Verilog lives inside a module, and ${this.shown()} comes after the last endmodule.`
          : `Expected "module" to start the design, but found ${this.shown()}.`);
      }
    }
    if (!modules.length) this.fail('There\'s no module in this file. Every design starts with one: module name; ... endmodule');
    const seen = new Map();
    for (const m of [...modules, ...udps]) {
      if (seen.has(m.name)) this.fail(`There are two modules called ${m.name}. The first one is on line ${seen.get(m.name).line}.`, m);
      seen.set(m.name, m);
    }
    return { modules, udps };
  }

  module() {
    const at = this.next();
    const m = this.node('module', at, { name: this.ident('a name for the module'), ts: at.ts, nettype: at.nettype, pull: at.pull, params: [], ports: [], items: [] });
    if (this.eat('#')) {
      this.expect('(');
      if (!this.is(')')) {
        let type = null;
        do {
          if (this.eat('parameter')) type = this.paramType();
          m.items.push({ ...this.param('parameter', type), head: true });
        } while (this.eat(','));
      }
      this.expect(')');
      m.listed = true; // with a #( ) list, parameters in the body can't be overridden
    }
    if (this.eat('(')) this.ports(m);
    this.expect(';', 'after the module\'s port list');
    const open = [];
    while (!this.is('endmodule')) {
      if (this.tok.t === 'eof' || this.is('module')) this.fail(`Module ${m.name} is never closed. Add endmodule at the end.`, at);
      this.item(m.items, open);
    }
    m.endLine = this.next().line;
    return m;
  }

  ports(m) {
    if (this.eat(')')) return;
    if (this.is('input') || this.is('output') || this.is('inout')) {
      // ANSI style: direction, type and range right in the list.
      let d = null;
      do {
        if (this.is('input') || this.is('output') || this.is('inout')) d = this.portHead();
        const at = this.tok;
        this.svType();
        const name = this.ident('a port name');
        const item = this.node('port', at, { ...d, names: [this.node('n', at, { name, dims: this.dims(), init: this.eat('=') ? this.expr() : null })] });
        m.items.push(item);
        m.ports.push(this.node('p', at, { name, expr: null, ansi: true }));
      } while (this.eat(',') && !(this.is(')') && this.fail('There\'s a comma after the last port. Take it out.')));
      if (!this.is(')')) this.expect(')', 'to close the port list,');
      this.next();
      return;
    }
    // The older style: only names here, and the directions come inside the module.
    do {
      const at = this.tok;
      if (this.is(',') || this.is(')')) { m.ports.push(this.node('p', at, { name: null, expr: null })); continue; }
      if (this.eat('.')) {
        const name = this.ident('a port name');
        this.expect('(');
        const expr = this.is(')') ? null : this.expr();
        this.expect(')');
        m.ports.push(this.node('p', at, { name, expr, named: true }));
      } else {
        const expr = this.is('{') ? this.primary() : this.ref();
        m.ports.push(this.node('p', at, { name: expr.k === 'ref' && expr.path.length === 1 ? expr.path[0].name : null, expr }));
      }
    } while (this.eat(','));
    this.expect(')', 'to close the port list,');
  }

  /** input / output / inout, with its type and range. */
  portHead() {
    const dir = this.next().v;
    const o = { dir, net: null, reg: false, signed: false, range: null };
    this.svType();
    if (NETS.has(this.tok.v) && this.tok.t === 'kw') o.net = this.next().v;
    else if (this.is('reg')) { this.next(); o.reg = 'reg'; }
    else if (this.is('integer') || this.is('time') || this.is('real')) { o.reg = this.next().v; o.signed = o.reg === 'integer'; }
    if (this.eat('signed')) o.signed = true;
    else this.eat('unsigned');
    if (this.is('[')) o.range = this.range();
    return o;
  }

  range() {
    this.expect('[');
    const msb = this.expr();
    this.expect(':', 'inside the range, as in [7:0],');
    const lsb = this.expr();
    this.expect(']');
    return { msb, lsb };
  }
  dims() { const d = []; while (this.is('[')) d.push(this.range()); return d; }

  // ------------------------------------------------------------ inside a module
  item(items) {
    const t = this.tok;
    if (this.eat(';')) return;
    if (t.t === 'id') {
      this.svWord(t);
      if (this.is('=', 1) || this.is('<=', 1)) this.fail(`"${t.v}" is being given a value outside any block. Put assign in front of it, or move it inside an always or initial block.`);
      items.push(...this.instances());
      return;
    }
    if (t.t === 'sys') this.fail(`${t.v} is a step to carry out, so it has to be inside an initial or always block.`);
    if (t.t !== 'kw') this.fail(`I didn't expect ${this.shown()} here.`);
    if (NETS.has(t.v)) { this.net(items); return; }
    if (VARS.has(t.v)) { items.push(this.variable()); return; }
    if (GATES.has(t.v)) { items.push(...this.gates()); return; }
    switch (t.v) {
      case 'input': case 'output': case 'inout': {
        const head = this.portHead();
        items.push(this.node('port', t, { ...head, names: this.list(() => { const at = this.tok; return this.node('n', at, { name: this.ident('a port name'), dims: this.dims(), init: this.eat('=') ? this.expr() : null }); }) }));
        this.expect(';');
        return;
      }
      case 'parameter': case 'localparam': {
        this.next();
        const type = this.paramType();
        items.push(...this.list(() => this.param(t.v, type)));
        this.expect(';');
        return;
      }
      case 'specparam': this.next(); if (this.is('[')) this.range(); items.push(...this.list(() => this.param('specparam', null))); this.expect(';'); return;
      case 'defparam':
        this.next();
        items.push(...this.list(() => { const to = this.ref(); this.expect('='); return this.node('defparam', t, { to, e: this.expr() }); }));
        this.expect(';');
        return;
      case 'genvar': this.next(); this.list(() => items.push(this.node('genvar', this.tok, { name: this.ident() }))); this.expect(';'); return;
      case 'assign': {
        this.next();
        const str = this.strength();
        const delay = this.is('#') ? this.delay() : null;
        items.push(...this.list(() => { const at = this.tok; const l = this.lvalue(); this.expect('=', 'after the name being assigned'); return this.node('assign', at, { l, r: this.expr(), str, delay }); }));
        this.expect(';');
        return;
      }
      case 'initial': case 'always': this.next(); items.push(this.node(t.v, t, { body: this.stmt() })); return;
      case 'function': case 'task': items.push(this.routine()); return;
      case 'generate':
        this.next();
        while (!this.eat('endgenerate')) { if (this.tok.t === 'eof' || this.is('endmodule')) this.fail('This generate is never closed with endgenerate.', t); this.genItem(items); }
        return;
      case 'if': case 'for': case 'case': case 'begin': this.genItem(items); return;
      case 'specify':
        while (!this.eat('endspecify')) {
          if (this.tok.t === 'eof') this.fail('This specify block is never closed.', t);
          if (this.is('specparam')) this.item(items); else this.next();
        }
        return;
      case 'end': this.fail('This end has no begin to close.'); return;
      case 'else': this.fail('This else has no if. Check that the if above it uses begin and end around more than one line.'); return;
      default: this.fail(`"${t.v}" can't be used here, on its own inside a module.`);
    }
  }

  paramType() {
    const type = { signed: false, range: null, kind: null };
    if (this.eat('signed')) { type.signed = true; type.kind = 'signed'; }
    if (this.is('integer') || this.is('real') || this.is('realtime') || this.is('time')) type.kind = this.next().v;
    if (this.is('[')) type.range = this.range();
    return type.kind || type.range ? type : null;
  }
  param(kind, type) {
    const at = this.tok;
    const name = this.ident('a name for the parameter');
    this.expect('=');
    return this.node('param', at, { kind, name, type, e: this.mtm() });
  }

  strength() {
    if (!this.is('(') || !(this.peek().v in STRENGTH) || this.peek().t !== 'kw') return null;
    this.next();
    const out = { s0: 6, s1: 6, charge: null };
    do {
      const [v, s] = STRENGTH[this.next().v] ?? this.fail('That isn\'t a drive strength.');
      if (v === 'c') out.charge = s; else out[`s${v}`] = s;
    } while (this.eat(','));
    this.expect(')');
    return out;
  }
  /** #5, #WIDTH, #(rise, fall, off), each maybe min:typ:max. */
  delay() {
    const at = this.expect('#');
    if (this.eat('(')) { const e = this.list(() => this.mtm()); this.expect(')'); return this.node('delay', at, { e }); }
    const t = this.tok;
    if (t.t === 'num') { this.next(); const { v, w } = literal('d', t.v, null); return this.node('delay', at, { e: [this.node('num', t, { v, w, signed: true, sized: false, text: t.v })] }); }
    if (t.t === 'real' || t.t === 'based') return this.node('delay', at, { e: [this.number()] });
    if (t.t === 'id') return this.node('delay', at, { e: [this.ref(true)] });
    return this.fail('A # needs an amount of time after it, like #10.');
  }
  mtm() {
    const e = this.expr();
    if (!this.is(':')) return e;
    this.next();
    const typ = this.expr();
    this.expect(':');
    this.expr();
    return typ;
  }

  net(items) {
    const at = this.next();
    const d = { net: at.v, signed: false, range: null, str: null, delay: null };
    d.str = this.strength();
    this.eat('vectored') || this.eat('scalared');
    if (this.eat('signed')) d.signed = true; else this.eat('unsigned');
    if (this.is('[')) d.range = this.range();
    if (this.is('#')) d.delay = this.delay();
    const names = this.list(() => {
      const nt = this.tok;
      this.svType();
      const n = this.node('n', nt, { name: this.ident('a name for the wire'), dims: this.dims(), init: null });
      if (this.eat('=')) n.drive = this.expr();
      return n;
    });
    items.push(this.node('net', at, { ...d, names }));
    this.expect(';');
  }

  variable() {
    const at = this.next();
    const d = { type: at.v, signed: at.v === 'integer', range: null };
    if (at.v === 'reg') { if (this.eat('signed')) d.signed = true; else this.eat('unsigned'); if (this.is('[')) d.range = this.range(); }
    const names = this.list(() => {
      const nt = this.tok;
      this.svType();
      return this.node('n', nt, { name: this.ident(at.v === 'event' ? 'a name for the event' : 'a name'), dims: this.dims(), init: this.eat('=') ? this.expr() : null });
    });
    this.expect(';');
    return this.node('var', at, { ...d, names });
  }

  gates() {
    const at = this.next();
    const pull = at.v === 'pullup' || at.v === 'pulldown';
    const str = this.strength();
    const delay = !pull && this.is('#') ? this.delay() : null;
    const out = this.list(() => {
      const nt = this.tok;
      const name = nt.t === 'id' ? this.next().v : null;
      const range = this.is('[') ? this.range() : null;
      this.expect('(');
      return this.node('gate', nt, { type: at.v, name, range, str, delay, args: this.list(() => this.expr(), ')') });
    });
    this.expect(';');
    return out;
  }

  instances() {
    const at = this.tok;
    const mod = this.next().v;
    let params = null, delay = null;
    const str = this.strength();
    if (this.is('#')) {
      if (this.is('(', 1)) {
        this.next(); this.next();
        params = [];
        if (!this.is(')')) do {
          const pt = this.tok;
          if (this.eat('.')) {
            const name = this.ident('a parameter name');
            this.expect('(');
            params.push(this.node('po', pt, { name, e: this.is(')') ? null : this.mtm() }));
            this.expect(')');
          } else params.push(this.node('po', pt, { name: null, e: this.is(',') ? null : this.mtm() }));
        } while (this.eat(','));
        this.expect(')');
      } else delay = this.delay();
    }
    if (this.tok.t !== 'id' && !this.is('(')) {
      if (this.is(';') || this.tok.t === 'op') this.fail(`I don't know what to do with "${mod}" here. To use a module it needs a name for this copy and its connections: ${mod} u1 (...);`, at);
      this.fail(`Expected a name for this copy of ${mod}, but found ${this.shown()}.`);
    }
    const out = this.list(() => {
      const nt = this.tok;
      const name = nt.t === 'id' ? this.next().v : null;
      if (name && !this.is('(') && !this.is('[')) {
        this.fail(this.is(';') || this.is(',') || this.is('=')
          ? `"${mod}" isn't a type I know. Declare a signal with wire or reg, or connect a module with ${mod} ${name} (...);`
          : `Expected "(" and the connections after ${mod} ${name}, but found ${this.shown()}.`, this.is(';') || this.is(',') || this.is('=') ? at : this.tok);
      }
      const range = this.is('[') ? this.range() : null;
      this.expect('(', `and the connections after ${mod} ${name},`);
      const conns = [];
      if (!this.is(')')) do {
        const ct = this.tok;
        if (this.is(',') || this.is(')')) { conns.push(this.node('c', ct, { port: null, e: null })); continue; }
        if (this.eat('.')) {
          if (this.is('*')) this.fail('.* is SystemVerilog. In Verilog every port is written out: .name(signal).');
          const port = this.ident('a port name');
          if (!this.is('(')) this.fail(`In Verilog a named connection says both names: .${port}(signal).`, ct);
          this.next();
          conns.push(this.node('c', ct, { port, e: this.is(')') ? null : this.expr(), named: true }));
          this.expect(')', 'to close this connection,');
        } else conns.push(this.node('c', ct, { port: null, e: this.expr() }));
      } while (this.eat(','));
      this.expect(')', 'to close the connections,');
      if (conns.some((c) => c.named) && conns.some((c) => !c.named)) this.fail('Connect every port by name, or every port by position. The two can\'t be mixed in one instance.', nt);
      return this.node('inst', nt, { mod, name, range, params, delay, str, conns });
    });
    this.expect(';');
    return out;
  }

  routine() {
    const at = this.next();
    const task = at.v === 'task';
    const r = this.node(at.v, at, { automatic: !!this.eat('automatic'), ret: null, args: [], decls: [], body: null });
    if (!task) {
      r.ret = { type: 'reg', signed: !!this.eat('signed'), range: null };
      if (this.is('integer') || this.is('real') || this.is('realtime') || this.is('time')) { r.ret.type = this.next().v; if (r.ret.type === 'integer') r.ret.signed = true; }
      else if (this.is('[')) r.ret.range = this.range();
    }
    r.name = this.ident(`a name for the ${at.v}`);
    const arg = (d, name, nt) => r.args.push(this.node('arg', nt, { ...d, name }));
    if (this.eat('(')) {
      let d = null;
      if (!this.is(')')) do {
        if (this.is('input') || this.is('output') || this.is('inout')) d = this.portHead();
        if (!d) this.fail(`Say which way this argument goes: input, output or inout.`);
        const nt = this.tok;
        arg(d, this.ident('an argument name'), nt);
      } while (this.eat(','));
      this.expect(')');
    }
    this.expect(';', `after the ${at.v}'s first line`);
    for (;;) {
      if (this.is('input') || this.is('output') || this.is('inout')) {
        const d = this.portHead();
        this.list(() => { const nt = this.tok; arg(d, this.ident('an argument name'), nt); });
        this.expect(';');
      } else if (!this.blockDecl(r.decls)) break;
    }
    const end = `end${at.v}`;
    const body = [];
    while (!this.is(end)) {
      if (this.tok.t === 'eof' || this.is('endmodule')) this.fail(`This ${at.v} is never closed with ${end}.`, at);
      body.push(this.stmt());
    }
    this.next();
    r.body = body.length === 1 ? body[0] : this.node('block', at, { name: null, decls: [], body });
    if (!task && !r.args.length) this.fail(`Function ${r.name} needs at least one input.`, at);
    return r;
  }
  blockDecl(into) {
    const t = this.tok;
    if (t.t !== 'kw') return false;
    if (VARS.has(t.v)) { into.push(this.variable()); return true; }
    if (t.v === 'parameter' || t.v === 'localparam') { this.item(into); return true; }
    return false;
  }

  // ------------------------------------------------------------ generate
  genItem(items) {
    const t = this.tok;
    if (this.is('if')) {
      this.next(); this.expect('(');
      const c = this.expr();
      this.expect(')');
      const yes = this.genBlock();
      const no = this.eat('else') ? this.genBlock() : null;
      items.push(this.node('genif', t, { c, yes, no }));
    } else if (this.is('for')) {
      this.next(); this.expect('(');
      const v = this.ident('a genvar'); this.expect('=');
      const from = this.expr(); this.expect(';');
      const c = this.expr(); this.expect(';');
      const v2 = this.ident('the genvar'); this.expect('=');
      const step = this.expr(); this.expect(')');
      if (v !== v2) this.fail(`This loop starts with ${v} but steps ${v2}.`, t);
      items.push(this.node('genfor', t, { v, from, c, step, body: this.genBlock() }));
    } else if (this.is('case')) {
      this.next(); this.expect('(');
      const e = this.expr(); this.expect(')');
      const arms = [];
      while (!this.eat('endcase')) {
        if (this.tok.t === 'eof') this.fail('This case is never closed with endcase.', t);
        const on = this.eat('default') ? (this.eat(':'), null) : this.list(() => this.expr(), ':');
        arms.push({ on, body: this.genBlock() });
      }
      items.push(this.node('gencase', t, { e, arms }));
    } else if (this.is('begin')) items.push(this.node('genblock', t, { body: this.genBlock() }));
    else this.item(items);
  }
  genBlock() {
    const at = this.tok, items = [];
    if (this.eat(';')) return { name: null, items, line: at.line, bare: true };
    if (!this.eat('begin')) { this.genItem(items); return { name: null, items, line: at.line, bare: true, single: true }; }
    const name = this.eat(':') ? this.ident('a name for the block') : null;
    while (!this.eat('end')) { if (this.tok.t === 'eof' || this.is('endmodule')) this.fail('This begin is never closed with end.', at); this.genItem(items); }
    return { name, items, line: at.line };
  }

  // ------------------------------------------------------------ statements
  stmt() {
    const t = this.tok;
    if (this.eat(';')) return this.node('null', t);
    if (t.t === 'sys') {
      this.next();
      const args = [];
      if (this.eat('(')) {
        if (!this.is(')')) do args.push(this.is(',') || this.is(')') ? null : this.expr()); while (this.eat(','));
        this.expect(')', `to close ${t.v},`);
      }
      this.expect(';');
      return this.node('syscall', t, { name: t.v, args });
    }
    if (t.t === 'id' || this.is('{')) {
      this.svType();
      if (this.is(';', 1) || this.is('begin', 1) || this.peek().t === 'num') this.svWord(t);
      if (t.t === 'id' && this.is(':', 1)) this.fail(`Name a block after its begin: begin : ${t.v}`);
      const l = this.lvalue();
      if (l.k === 'ref' && (this.is(';') || this.is('('))) {
        const args = [];
        if (this.eat('(')) { if (!this.is(')')) args.push(...this.list(() => this.expr())); this.expect(')'); }
        this.expect(';');
        return this.node('call', t, { to: l, args });
      }
      const s = this.assignment(l, t);
      this.expect(';');
      return s;
    }
    if (t.t !== 'kw') {
      if (this.is('#')) { const delay = this.delay(); return this.node('delayed', t, { delay, body: this.stmt() }); }
      if (this.is('@')) { const ev = this.event(); return this.node('on', t, { ev, body: this.stmt() }); }
      if (this.eat('->')) { const to = this.ref(); this.expect(';'); return this.node('trigger', t, { to }); }
      return this.fail(`Expected a statement here, not ${this.shown()}.`);
    }
    switch (t.v) {
      case 'begin': case 'fork': {
        this.next();
        const end = t.v === 'begin' ? 'end' : 'join';
        const b = this.node(t.v === 'begin' ? 'block' : 'fork', t, { name: null, decls: [], body: [] });
        if (this.eat(':')) { b.name = this.ident('a name for the block'); while (this.blockDecl(b.decls)); }
        else if (this.tok.t === 'kw' && VARS.has(this.tok.v)) this.fail(`Only a named block can declare its own variables. Write ${t.v} : some_name, or declare this one outside.`);
        while (!this.is(end)) {
          if (this.tok.t === 'eof' || this.is('endmodule') || this.is('endcase') || this.is('endtask') || this.is('endfunction')) this.fail(`This ${t.v} is never closed with ${end}.`, t);
          b.body.push(this.stmt());
        }
        b.endLine = this.next().line;
        return b;
      }
      case 'if': {
        this.next(); this.expect('(', 'after if');
        const c = this.expr();
        if (this.is('=')) this.fail('A single = stores a value. To compare, use ==.');
        this.expect(')', 'to close the condition,');
        const yes = this.stmt();
        return this.node('if', t, { c, yes, no: this.eat('else') ? this.stmt() : null });
      }
      case 'case': case 'casez': case 'casex': {
        this.next(); this.expect('(', `after ${t.v}`);
        const e = this.expr(); this.expect(')');
        const arms = [];
        while (!this.eat('endcase')) {
          if (this.tok.t === 'eof' || this.is('endmodule') || this.is('end')) this.fail(`This ${t.v} is never closed with endcase.`, t);
          const at = this.tok;
          const on = this.eat('default') ? (this.eat(':'), null) : this.list(() => this.expr(), ':');
          arms.push({ on, body: this.stmt(), line: at.line });
        }
        return this.node('case', t, { kind: t.v, e, arms });
      }
      case 'for': {
        this.next(); this.expect('(');
        this.svType();
        if (this.is('integer')) this.fail('In Verilog the loop variable is declared outside the loop: integer i; then for (i = 0; ...).');
        const a = this.tok, init = this.assignment(this.lvalue(), a); this.expect(';');
        const c = this.expr(); this.expect(';');
        const b = this.tok, l2 = this.lvalue();
        if (this.is('++') || this.is('--') || this.is('+=') || this.is('-=')) this.fail(`${this.tok.v} is SystemVerilog. In Verilog write ${b.v} = ${b.v} ${this.tok.v[0]} 1.`);
        const step = this.assignment(l2, b); this.expect(')');
        return this.node('for', t, { init, c, step, body: this.stmt() });
      }
      case 'while': case 'repeat': { this.next(); this.expect('('); const c = this.expr(); this.expect(')'); return this.node(t.v, t, { c, body: this.stmt() }); }
      case 'forever': this.next(); return this.node('forever', t, { body: this.stmt() });
      case 'wait': { this.next(); this.expect('('); const c = this.expr(); this.expect(')'); return this.node('wait', t, { c, body: this.stmt() }); }
      case 'disable': { this.next(); const to = this.ref(); this.expect(';'); return this.node('disable', t, { to }); }
      case 'assign': case 'force': { this.next(); const l = this.lvalue(); this.expect('='); const r = this.expr(); this.expect(';'); return this.node(t.v === 'force' ? 'force' : 'passign', t, { l, r }); }
      case 'deassign': case 'release': { this.next(); const l = this.lvalue(); this.expect(';'); return this.node(t.v, t, { l }); }
      case 'end': this.fail('This end has no begin to close.'); break;
      case 'endmodule': this.fail('The module ends here, but a statement was still expected. An end or a line may be missing above.'); break;
      case 'else': this.fail('This else has no if. If the if above it has more than one line, wrap them in begin and end.'); break;
      case 'wire': case 'reg': case 'integer': this.fail(`Declare ${t.v}s at the top of the module, not in the middle of a block.`); break;
      case 'always': case 'initial': this.fail(`${t.v === 'always' ? 'An always' : 'An initial'} block can't go inside another block. An end may be missing above.`); break;
      default: this.fail(`"${t.v}" can't be used inside a block.`);
    }
    return null;
  }

  /** The rest of  l = ...  or  l <= ... , without the semicolon. */
  assignment(l, at) {
    const op = this.tok;
    if (!this.eat('=') && !this.eat('<=')) {
      if (this.is('++') || this.is('--') || this.is('+=') || this.is('-=')) this.fail(`${op.v} is SystemVerilog. In Verilog write it out: name = name ${op.v[0]} 1.`);
      if (this.is('==')) this.fail('== compares two values. To store one, use = or <=.');
      this.fail(`Expected = or <= after ${at.t === 'id' ? `"${at.v}"` : 'this'}, but found ${this.shown()}.`);
    }
    let intra = null;
    if (this.is('#')) intra = { delay: this.delay() };
    else if (this.is('@')) intra = { ev: this.event() };
    else if (this.is('repeat')) { this.next(); this.expect('('); const n = this.expr(); this.expect(')'); intra = { n, ev: this.event() }; }
    return this.node(op.v === '=' ? 'set' : 'nba', at, { l, r: this.expr(), intra });
  }

  /** @*, @(*), @name, @(posedge clk or negedge rst), @(a, b). null means "whatever the statement reads". */
  event() {
    const at = this.expect('@');
    if (this.eat('*')) return this.node('ev', at, { list: null });
    if (this.tok.t === 'id') return this.node('ev', at, { list: [{ edge: null, e: this.ref(true) }] });
    this.expect('(', 'or a signal name after @,');
    if (this.is('*') && this.is(')', 1)) { this.next(); this.next(); return this.node('ev', at, { list: null }); }
    const list = [];
    do {
      const edge = this.eat('posedge')?.v ?? this.eat('negedge')?.v ?? null;
      list.push({ edge, e: this.expr() });
    } while (this.eat(',') || this.eat('or'));
    this.expect(')', 'to close the list after @,');
    return this.node('ev', at, { list });
  }

  lvalue() {
    if (!this.is('{')) return this.ref();
    const at = this.next();
    return this.node('cat', at, { es: this.list(() => this.lvalue(), '}') });
  }

  // ------------------------------------------------------------ expressions
  /** a.b[2].c[7:0]. bare: stop before "(" and never take a trailing part select (used after # and @). */
  ref(bare = false) {
    const at = this.tok;
    const path = [];
    do {
      const name = this.ident('a name');
      const idx = [];
      while (this.is('[')) {
        const st = this.next();
        const e = this.expr();
        if (this.eat(':')) idx.push({ t: 'range', msb: e, lsb: this.expr(), line: st.line, col: st.col });
        else if (this.eat('+:')) idx.push({ t: 'up', from: e, w: this.expr(), line: st.line, col: st.col });
        else if (this.eat('-:')) idx.push({ t: 'down', from: e, w: this.expr(), line: st.line, col: st.col });
        else idx.push({ t: 'bit', e, line: st.line, col: st.col });
        this.expect(']');
      }
      path.push({ name, idx });
    } while (this.eat('.'));
    return this.node('ref', at, { path, bare });
  }

  number() {
    const t = this.next();
    if (t.t === 'real') return this.node('real', t, { v: t.v });
    if (t.t === 'num') {
      const b = this.tok;
      if (b.t === 'based' && b.size === null) { this.next(); return this.based({ ...b, size: Number(t.v), line: t.line, col: t.col }); } // the size came from a macro
      const { v, w } = literal('d', t.v, null);
      return this.node('num', t, { v, w, signed: true, sized: false, text: t.v });
    }
    return this.based(t);
  }
  based(t) {
    if (t.size === 0) this.fail('A number can\'t be 0 bits wide.', t);
    const { v, w, need, cut } = literal(t.base, t.v, t.size);
    return this.node('num', t, { v, w, signed: t.signed, sized: t.size !== null, need, cut, text: `${t.size ?? ''}'${t.signed ? 's' : ''}${t.base}${t.v}` });
  }

  expr() {
    const c = this.binary(0);
    if (!this.is('?')) return c;
    const at = this.next();
    const a = this.expr();
    this.expect(':', 'between the two choices of ? :');
    return this.node('cond', at, { c, a, b: this.expr() });
  }
  binary(level) {
    if (level === BIN.length) return this.unary();
    let l = this.binary(level + 1);
    while (this.tok.t === 'op' && LEVEL.get(this.tok.v) === level) {
      const at = this.next();
      l = this.node('bin', at, { op: at.v === '^~' ? '~^' : at.v, l, r: this.binary(level + 1) });
    }
    return l;
  }
  unary() {
    const t = this.tok;
    if (t.t === 'op' && UNARY.has(t.v)) {
      this.next();
      return this.node('un', t, { op: t.v === '^~' ? '~^' : t.v, e: this.unary() });
    }
    if (this.is('++') || this.is('--')) this.fail(`${t.v} is SystemVerilog. In Verilog write it out: i = i ${t.v[0]} 1.`);
    return this.primary();
  }
  primary() {
    const t = this.tok;
    if (t.t === 'num' || t.t === 'real' || t.t === 'based') return this.number();
    if (t.t === 'str') { this.next(); return this.node('str', t, { v: t.v }); }
    if (t.t === 'sys') {
      this.next();
      const args = [];
      if (this.eat('(')) { if (!this.is(')')) args.push(...this.list(() => this.expr())); this.expect(')'); }
      return this.node('sys', t, { name: t.v, args });
    }
    if (t.t === 'id') {
      const r = this.ref();
      if (!this.is('(')) return r;
      this.next();
      const args = this.is(')') ? [] : this.list(() => this.expr());
      this.expect(')', 'to close the function call,');
      return this.node('fn', t, { to: r, args });
    }
    if (this.eat('(')) { const e = this.mtm(); this.expect(')', 'to match the "(" before it,'); return e; }
    if (this.eat('{')) {
      if (this.is('}')) this.fail('There\'s nothing between these { }.');
      const first = this.expr();
      if (this.is('{')) {
        this.next();
        const es = this.list(() => this.expr(), '}');
        this.expect('}', 'to close the repeat, as in {4{a}},');
        return this.node('rep', t, { n: first, es });
      }
      const es = [first];
      while (this.eat(',')) es.push(this.expr());
      this.expect('}', 'to match the "{" before it,');
      return this.node('cat', t, { es });
    }
    if (t.t === 'kw') return this.fail(`Expected a value here, but "${t.v}" is one of Verilog's own words.`);
    return this.fail(`Expected ${an('value')} value here, but found ${this.shown()}.`);
  }

  // ------------------------------------------------------------ user-defined primitives
  udp() {
    const at = this.next();
    const p = this.node('udp', at, { name: this.ident(), ports: [], init: 'x', rows: [], reg: false });
    this.expect('(');
    if (this.is('output')) {
      this.next(); if (this.eat('reg')) p.reg = true;
      p.ports.push(this.ident());
      if (this.eat('=')) p.init = this.number();
      while (this.eat(',')) { this.eat('input'); p.ports.push(this.ident()); }
    } else p.ports = this.list(() => this.ident());
    this.expect(')'); this.expect(';');
    while (!this.is('table')) {
      if (this.eat('output')) { if (this.eat('reg')) p.reg = true; this.ident(); if (this.eat('=')) p.init = this.number(); }
      else if (this.eat('input')) this.list(() => this.ident());
      else if (this.eat('reg')) { p.reg = true; this.ident(); }
      else if (this.eat('initial')) { this.ident(); this.expect('='); p.init = this.number(); }
      else this.fail(`I didn't expect ${this.shown()} before the table.`);
      this.expect(';');
    }
    this.next();
    while (!this.eat('endtable')) {
      if (this.tok.t === 'eof') this.fail('This table is never closed with endtable.', at);
      const rt = this.tok;
      const cols = [[]];
      while (!this.eat(';')) {
        if (this.eat(':')) { cols.push([]); continue; }
        if (this.eat('(')) { let s = ''; while (!this.is(')')) s += this.next().v; this.next(); cols.at(-1).push(s.toLowerCase()); continue; }
        // 01x? may arrive as one token
        for (const c of String(this.next().v).toLowerCase()) cols.at(-1).push(c);
      }
      p.rows.push({ line: rt.line, in: cols[0], was: cols.length === 3 ? cols[1][0] : null, out: cols.at(-1)[0] });
    }
    this.expect('endprimitive');
    if (p.init !== 'x' && p.init.k) p.init = p.init.v.b ? 'x' : String(p.init.v.a);
    return p;
  }
}

export { NETS, GATES };
