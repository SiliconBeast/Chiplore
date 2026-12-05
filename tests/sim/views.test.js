import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elaborate } from '../../src/sim/index.js';
import { buildGraph } from '../../src/sim/ui/schematic.js';
import { Link } from '../../src/sim/ui/link.js';

const SRC = `module edge_detect(input clk, input rst_n, input sig, output pulse);
  reg sig_d;
  always @(posedge clk)
    if (!rst_n) sig_d <= 1'b0;
    else        sig_d <= sig;
  assign pulse = sig & ~sig_d;
endmodule`;

test('schematic graph: ports, cells and one edge per driver->load', async () => {
  const r = await elaborate({ files: { 'e.v': SRC } });
  const { graph, meta } = buildGraph(r.netlist);
  const ids = graph.children.map((n) => n.id);
  for (const p of ['in:clk', 'in:rst_n', 'in:sig', 'out:pulse']) assert.ok(ids.includes(p), p);
  const kinds = [...meta.values()].map((m) => m.kind);
  assert.ok(kinds.includes('ff') && kinds.includes('and') && kinds.includes('not'));
  for (const e of graph.edges) {
    assert.equal(e.sources.length, 1);
    assert.ok(graph.children.some((n) => n.ports.some((p) => p.id === e.sources[0])), `source port ${e.sources[0]} exists`);
    assert.ok(graph.children.some((n) => n.ports.some((p) => p.id === e.targets[0])), `target port ${e.targets[0]} exists`);
  }
});

test('link: a net resolves to its source lines and driver; a line resolves to nets', async () => {
  const r = await elaborate({ files: { 'e.v': SRC } });
  const link = new Link();
  link.setNetlist(r.netlist, 'e.v');
  const sel = link.resolve({ net: 'pulse' });
  assert.ok(sel.lines.has(6), 'assign line');
  assert.ok(sel.cells.size >= 1);
  const fromFlop = link.resolve({ net: 'sig_d' });
  assert.ok([3, 4, 5].some((l) => fromFlop.lines.has(l)), 'always block');
  const fromLine = link.resolve({ line: 6 });
  assert.ok(fromLine.nets.has('pulse'));
});
