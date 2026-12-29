import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clockOf, isTest, links, project, topOf, zip } from '../../src/lib/silicon/project.js';

const read = (f) => readFileSync(new URL(`../../chip/starter/${f}`, import.meta.url), 'utf8');
const starterYaml = read('chip.yaml');
const alu = 'module alu #(parameter W = 8) (input [W-1:0] a, output [W-1:0] y); assign y = ~a; endmodule';
const cpu = '// module fake (\nmodule cpu (input wire sys_clk, input rst, output [7:0] y);\n  alu #(.W(8)) u_alu (.a(8\'d1), .y(y));\nendmodule';

test('finds the top module and its clock', () => {
  assert.equal(topOf({ 'a.v': cpu, 'b.v': alu }), 'cpu');
  assert.equal(topOf({ 'b.v': alu, 'a.v': cpu }), 'cpu');
  assert.equal(clockOf({ 'a.v': cpu }, 'cpu'), 'sys_clk');
  assert.equal(clockOf({ 'b.v': alu }, 'alu'), null);
  assert.equal(clockOf({ 'c.v': 'module t (tick, rst_n, q); input tick, rst_n; output reg q; always @(posedge tick or negedge rst_n) q <= rst_n; endmodule' }, 't'), 'tick');
});

test('the starter comes out as the folder it is', () => {
  const p = project({ 'breathe.v': read('src/breathe.v'), 'breathe_tb.v': read('test/breathe_tb.v') }, { starterYaml });
  assert.deepEqual([p.top, p.clock, p.tests], ['breathe', 'clk', 1]);
  assert.deepEqual(Object.keys(p.files), ['src/breathe.v', 'test/breathe_tb.v', 'chip.yaml']);
  assert.equal(p.files['chip.yaml'], starterYaml);
});

test('settings follow the design, and odd file names are made safe', () => {
  const p = project({ '../x y.v': alu, 'cpu.sv': cpu }, { starterYaml });
  assert.deepEqual(Object.keys(p.files), ['src/x_y.v', 'src/cpu.sv', 'chip.yaml', 'src/breathe.v', 'test/breathe_tb.v']);
  assert.ok(!/^\s*module/m.test(p.files['src/breathe.v']) && !isTest(p.files['test/breathe_tb.v'])); // only stand-ins
  assert.match(p.files['chip.yaml'], /^DESIGN_NAME: cpu +#/m);
  assert.match(p.files['chip.yaml'], /^CLOCK_PORT: sys_clk +#/m);
  assert.match(p.files['chip.yaml'], /src\/\*\.sv/);
  assert.match(project({ 'a.v': alu }, { starterYaml }).files['chip.yaml'], /^CLOCK_PORT: null/m);
  assert.ok(project({ 'a.v': 'wire x;' }, { starterYaml }).problem);
  assert.ok(isTest('module tb; initial $finish; endmodule') && !isTest(alu));
});

test('links only ever point at GitHub, at a real-looking account', () => {
  const l = links('ada', 'my-chip');
  assert.equal(l.upload, 'https://github.com/ada/my-chip/upload/main');
  assert.equal(new URL(l.make).searchParams.get('template_name'), 'my-chip-template');
  assert.equal(links('a/../evil?', 'x').upload, '');
  assert.match(links('ada', '..').runs, /ada\/my-chip/);
});

test('the zip opens in a real unzipper', async (t) => {
  const f = join(mkdtempSync(join(tmpdir(), 'zip-')), 'a.zip');
  writeFileSync(f, Buffer.from(await zip({ 'src/a.v': alu, 'chip.yaml': '# µm\n' }).arrayBuffer()));
  let out;
  try { out = execFileSync('python3', ['-c', 'import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(z.namelist(), z.read("chip.yaml").decode())', f], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf8' } }); } catch (e) { if (e.code === 'ENOENT') return t.skip('no Python here'); throw e; }
  assert.match(out, /\['src\/a\.v', 'chip\.yaml'\] # µm/);
});
