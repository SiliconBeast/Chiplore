import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { indentFor, pairAt } from '../../src/lib/editor/indent.js';

/** Type a block of code without any indentation and let the editor place each line. */
const typed = (src, lang) => {
  const out = [];
  for (const raw of src.split('\n')) { const l = raw.trim(); out.push(l ? ' '.repeat(indentFor(out, l, lang)) + l : ''); }
  return out.join('\n');
};
const keeps = (src, lang) => assert.equal(typed(src, lang), src);

test('ports, clocked blocks, if/else and case land where a person would put them', () => keeps(`module counter (
  input  wire clk,
  input  wire rst,
  output reg [3:0] q
);
  reg [1:0] state;   // begin here is only a comment
  always @(posedge clk) begin
    if (rst)
      q <= 0;
    else if (q == 9) begin
      q <= 0;
    end else begin
      q <= q + 1;
    end
  end

  always @(*)
    case (state)
      2'b00: begin
        state = 1;
      end
      default:
        state = 0;
    endcase
  assign y = a ? b : c;
endmodule`));

test('an if with no begin takes one statement, and else lines up with it', () => keeps(`module m;
  always @(posedge clk)
    if (rst)
      q <= 0;
    else
      q <= d;
  assign z = q;
endmodule`));

test('SystemVerilog: classes, constraints, forks, and words that only look like openers', () => keeps(`class packet;
  rand bit [5:0] addr;
  constraint low {
    addr < 16;
  }
  extern function void show();
  function int size();
    return 4;
  endfunction
endclass
module tb;
  initial begin
    fork
      drive();
    join_none
    disable fork;
    assert property (@(posedge clk) a |-> b);
    $finish;
  end
endmodule`, 'sv'));

test('Python follows colons and returns', () => keeps(`@cocotb.test()
async def t(dut):
    for i in range(4):
        await RisingEdge(dut.clk)
        if i:
            return
        x = 1`, 'python'));

test('begin finds its own end, not the nearest one', () => {
  const src = 'always begin if (a) begin x; end y; end';
  assert.equal(pairAt(src, 8).close.from, src.lastIndexOf('end'));
  assert.equal(pairAt(src, 22).close.from, src.indexOf('end'));
  assert.equal(pairAt(src, src.length).open.from, 7);
  assert.equal(pairAt('begin x;', 2).close, null);
  assert.equal(pairAt(src, 14), null);
});

test('our own reference designs come out nearly as written', () => {
  const dir = new URL('../../src/content/problems/', import.meta.url).pathname;
  let same = 0, all = 0;
  const off = [];
  for (const t of readdirSync(dir)) for (const f of readdirSync(join(dir, t))) {
    const m = /\nsolution: \|\n((?: {2}.*\n|\n)+)/.exec(readFileSync(join(dir, t, f), 'utf8'));
    if (!m) continue;
    const want = m[1].replace(/^ {2}/gm, '').trimEnd().split('\n');
    want.forEach((l, i) => { if (!l.trim()) return; all++; const n = indentFor(want.slice(0, i), l.trim()); if (n === /^ */.exec(l)[0].length) same++; else off.push(`${f}:${i + 1} ${n} ${l}`); });
  }
  if (process.env.SHOW) console.log(off.join('\n'));
  assert.ok(all > 500, `only ${all} lines read`);
  assert.ok(same / all > 0.95, `${same} of ${all}\n${off.slice(0, 40).join('\n')}`);
});
