// Small hand-written models of designs, so cocotb tests have something to poke
// before the real Verilog engine is wired in. Each model answers the backend
// calls the Python kernel makes (see docs/cocotb-in-the-browser.md):
//   signals()          -> [{ name, width, dir }]
//   reset()            -> every signal back to X (null)
//   set(name, value)   -> queue an input value (null = X)
//   commit()           -> apply queued inputs, return [[name, old, new], ...]
//   update(changes)    -> clock flops on a rising edge of the clock, settle
//                         combinational logic, return what changed
//   get(name)          -> current value, or null for X
//
// A real simulator adapter has to answer the same six calls. Nothing else in
// the kernel knows how the design is evaluated.

// X crosses into Python as undefined, which Pyodide turns into None.
const out = (v) => (v === null ? undefined : v);
const outList = (list) => list.map(([k, a, b]) => [k, out(a), out(b)]);
const mask = (w) => (w >= 32 ? 0xffffffff : (1 << w) - 1);
/** Any input X makes the result X. */
export const x = (...vs) => vs.some((v) => v === null || v === undefined);

export function model(spec) {
  const sigs = spec.signals.map((s) => ({ width: 1, dir: 'in', ...s }));
  const byName = Object.fromEntries(sigs.map((s) => [s.name, s]));
  let state = {};
  let pending = {};

  const settle = (changes) => {
    for (let i = 0; i < 8; i++) {
      const next = spec.comb ? spec.comb({ ...state }) : {};
      let moved = false;
      for (const [k, v] of Object.entries(next)) {
        const nv = v === null || v === undefined ? null : v & mask(byName[k].width);
        if (state[k] !== nv) { changes.push([k, state[k], nv]); state[k] = nv; moved = true; }
      }
      if (!moved) return;
    }
  };

  return {
    name: spec.name,
    signals: () => sigs.map(({ name, width, dir }) => ({ name, width, dir })),
    reset() {
      state = Object.fromEntries(sigs.map((s) => [s.name, null]));
      pending = {};
      const ch = [];
      settle(ch);
    },
    set(name, v) {
      const s = byName[name];
      if (!s) throw new Error(`no signal ${name}`);
      // Writing a reg deposits a value, as in a real simulator: it holds until the design next assigns it.
      pending[name] = v === undefined ? null : v;
    },
    commit() {
      const ch = [];
      for (const [k, v] of Object.entries(pending)) {
        if (state[k] !== v) { ch.push([k, state[k], v]); state[k] = v; }
      }
      pending = {};
      return outList(ch);
    },
    update(changes) {
      const list = (changes?.toJs ? changes.toJs() : changes).map(([k, a, b]) => [k, a ?? null, b ?? null]);
      const ch = [];
      const clk = spec.clock && list.find(([k]) => k === spec.clock);
      // posedge: 0->1, X->1 (as in Verilog)
      if (clk && clk[2] === 1 && clk[1] !== 1 && spec.seq) {
        const next = spec.seq({ ...state });
        for (const [k, v] of Object.entries(next)) {
          const nv = v === null || v === undefined ? null : v & mask(byName[k].width);
          if (state[k] !== nv) { ch.push([k, state[k], nv]); state[k] = nv; }
        }
      }
      settle(ch);
      return outList(ch);
    },
    get: (name) => out(state[name] ?? null),
  };
}

// ---------------------------------------------------------------------------
// Designs used in the verification lessons. `verilog` is what the learner
// reads; the JS beside it is what actually runs, until real Verilog does.

export const designs = {
  dff: {
    top: 'dff',
    verilog: `module dff (
  input  wire clk,
  input  wire d,
  output reg  q
);
  always @(posedge clk)
    q <= d;
endmodule`,
    make: () => model({
      name: 'dff',
      clock: 'clk',
      signals: [{ name: 'clk' }, { name: 'd' }, { name: 'q', dir: 'reg' }],
      seq: (s) => ({ q: s.d }),
    }),
  },

  counter: {
    top: 'counter',
    verilog: `module counter (
  input  wire       clk,
  input  wire       rst,   // synchronous, active high
  input  wire       en,
  output reg  [3:0] count
);
  always @(posedge clk)
    if (rst)     count <= 4'd0;
    else if (en) count <= count + 4'd1;
endmodule`,
    make: () => model({
      name: 'counter',
      clock: 'clk',
      signals: [{ name: 'clk' }, { name: 'rst' }, { name: 'en' }, { name: 'count', width: 4, dir: 'reg' }],
      seq: (s) => {
        if (s.rst === 1) return { count: 0 };
        if (s.rst === null) return { count: null };
        if (s.en === 1) return { count: x(s.count) ? null : s.count + 1 };
        if (s.en === null) return { count: null };
        return {};
      },
    }),
  },

  // A decade counter with a bug: it should go 0..9 and wrap, but it shows 10 first.
  decade: {
    top: 'decade',
    verilog: `module decade (
  input  wire       clk,
  input  wire       rst,
  output reg  [3:0] digit   // should count 0, 1, ... 9, 0, 1, ...
);
  always @(posedge clk)
    if (rst || digit > 4'd9) digit <= 4'd0;
    else                     digit <= digit + 4'd1;
endmodule`,
    make: () => model({
      name: 'decade',
      clock: 'clk',
      signals: [{ name: 'clk' }, { name: 'rst' }, { name: 'digit', width: 4, dir: 'reg' }],
      seq: (s) => {
        if (s.rst === 1) return { digit: 0 };
        if (x(s.rst, s.digit)) return { digit: null };
        return { digit: s.digit > 9 ? 0 : s.digit + 1 };
      },
    }),
  },

  adder: {
    top: 'adder',
    verilog: `module adder (
  input  wire [7:0] a,
  input  wire [7:0] b,
  output wire [8:0] sum    // one extra bit for the carry
);
  assign sum = a + b;
endmodule`,
    make: () => model({
      name: 'adder',
      signals: [{ name: 'a', width: 8 }, { name: 'b', width: 8 }, { name: 'sum', width: 9, dir: 'out' }],
      comb: (s) => ({ sum: x(s.a, s.b) ? null : s.a + s.b }),
    }),
  },
};
