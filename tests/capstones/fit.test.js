// The "How the parts fit" drawings say what's inside each finished design and which
// signals join the parts. This holds them to the reference Verilog: every part is an
// instance that exists, every port is real and points the right way, and every wire
// between two parts is a connection the code makes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIT } from '../../src/data/capstone-fit.js';
import { flatten, hops, layout } from '../../src/lib/capstone/fit.js';
import { loadStages } from './load.js';

const stages = loadStages();
const KEYWORDS = new Set(['begin', 'end', 'if', 'else', 'case', 'endcase', 'default', 'posedge', 'or', 'signed']);
const names = (s) => new Set((s.replace(/\d*'s?[bdh][0-9a-f_]+/gi, ' ').match(/[a-z_]\w*/gi) ?? []).filter((n) => !KEYWORDS.has(n)));

/** Instances of a module body: { name: { module, ports: { port: expression } } }. */
function instances(code) {
  const out = {};
  const re = /\b([a-z]\w*)\s+(?:#\s*\([^;]*?\)\s*)?([a-z]\w*)\s*\(\s*\./gi;
  for (let m; (m = re.exec(code));) {
    if (['module', 'function', 'always', 'assign', 'begin'].includes(m[1])) continue;
    const ports = {};
    let i = re.lastIndex - 1;
    while (code[i] === '.') {
      const [, port] = code.slice(i).match(/^\.(\w+)\s*\(/);
      let j = code.indexOf('(', i), depth = 0;
      const start = j + 1;
      do { if (code[j] === '(') depth++; if (code[j] === ')') depth--; j++; } while (depth);
      ports[port] = code.slice(start, j - 1);
      i = j;
      while (/[\s,]/.test(code[i])) i++;
    }
    out[m[2]] = { module: m[1], ports };
  }
  return out;
}

/** What each name in a module is worked out from: assigns, wires with a value, always blocks. */
function sources(code, inst) {
  const from = new Map();
  code = code.replace(/\/\/.*/g, '').replace(/\bfor\s*\([^)]*\)/g, '');
  const add = (lhs, rhs) => { for (const l of names(lhs)) { if (!from.has(l)) from.set(l, new Set()); for (const r of names(rhs)) from.get(l).add(r); } };
  for (const m of code.matchAll(/(?:assign|wire(?:\s+signed)?(?:\s*\[[^\]]*\])?)\s+([\w{},\s[\]:]+?)\s*=\s*([^;]+);/g)) add(m[1].replace(/\[[^\]]*\]/g, ''), m[2]);
  for (const block of code.split(/(?=\balways\b|\bassign\b|\bendmodule\b)/).filter((b) => b.startsWith('always'))) {
    const conds = [...block.matchAll(/(?:if|case)\s*\(([^;]*?)\)/g)].map((m) => m[1]).join(' ');
    for (const m of block.matchAll(/([\w{}\s,]+?)(?:\[([^=;]*?)\])?\s*(?:<=|(?<![=!<>])=(?!=))\s*([^;]+);/g)) {
      const lhs = m[1].replace(/\b(begin|end|else|default)\b/g, ' ');
      add(lhs, `${m[2] ?? ''} ${m[3]} ${conds}`);       // the index counts too: mem[wptr] <= x
    }
  }
  return from;
}
const reaches = (from, starts, goals) => {
  const seen = new Set(goals), todo = [...goals];
  while (todo.length) {
    const n = todo.pop();
    if (starts.has(n)) return true;
    for (const s of from.get(n) ?? []) if (!seen.has(s)) { seen.add(s); todo.push(s); }
  }
  return false;
};

test('every capstone has a drawing', () => {
  assert.deepEqual(Object.keys(FIT).sort(), [...new Set(stages.map((s) => s.capstone))].sort());
});

for (const [slug, fit] of Object.entries(FIT)) {
  const mine = stages.filter((s) => s.capstone === slug);
  const parts = flatten(fit.chip);
  const byId = new Map(parts.map((p) => [p.id, p]));
  const stageOf = (p) => (p.stage ? mine.find((s) => s.stage === p.stage) : stages.find((s) => s.slug === p.from));
  const home = (p) => { let q = byId.get(p.parent); while (q?.group) q = byId.get(q.parent); return q; };
  const instOf = (p) => p.insts ?? [p.inst ?? p.id];

  test(`${slug}: the parts are the ones in the Verilog`, () => {
    assert.equal(byId.size, parts.length, 'ids are unique');
    for (const p of parts) {
      if (p.group || !home(p)) continue;
      const code = stageOf(home(p)).solution;
      if (p.glue) { for (const n of p.nets) assert.match(code, new RegExp(`\\b${n}\\b`), `${p.id}: ${n}`); continue; }
      const found = instances(code);
      for (const i of instOf(p)) {
        assert.ok(found[i], `${stageOf(home(p)).top} has no instance called ${i}`);
        if (stageOf(p)) assert.equal(found[i].module, stageOf(p).top, i);
      }
    }
    // Nothing is left out: each module instantiated in a drawn frame is drawn in it.
    for (const f of parts.filter((p) => p.of && !p.group)) {
      const drawn = parts.filter((p) => home(p) === f && !p.glue && !p.group).flatMap(instOf);
      assert.deepEqual(Object.keys(instances(stageOf(f).solution)).filter((i) => !drawn.includes(i)), [], `missing from ${f.id}`);
    }
    for (const s of mine) assert.ok(parts.some((p) => p.stage === s.stage) || fit.aside?.includes(s.top), `stage ${s.stage} is nowhere`);
  });

  test(`${slug}: the wires are connections the code makes`, () => {
    for (const { wire, from, to } of hops(fit.wires)) {
      const at = `${wire}: ${from.node} > ${to.node}`;
      for (const e of [from, to]) assert.ok(byId.has(e.node) || fit.outside[e.node], `${at}: who is ${e.node}?`);
      const a = byId.get(from.node), b = byId.get(to.node);
      const dirs = (p, e, dir) => {
        if (!p || !e.ports.length) return;
        for (const n of e.ports) {
          const port = stageOf(p)?.ports.find((q) => q.name === n);
          assert.ok(port, `${at}: ${stageOf(p)?.top} has no port ${n}`);
          assert.equal(port.dir, dir, `${at}: ${n}`);
        }
      };
      const inside = (p, f) => { for (let q = p; q; q = byId.get(q.parent)) if (q.parent === f?.id) return true; return false; };
      const down = inside(b, a), up = inside(a, b);
      dirs(a, from, down ? 'in' : 'out');
      dirs(b, to, up ? 'out' : 'in');
      if (!a || !b) continue;

      // Now the connection itself, inside the module both ends live in.
      const frame = down ? a : up ? b : home(a);
      if (!frame) continue;
      const code = stageOf(frame).solution, found = instances(code);
      const nets = (p, e) => {
        if (p === frame) return new Set(e.ports);
        if (p.glue) return new Set(p.nets);
        const all = instOf(p).map((i) => found[i].ports);
        const want = stageOf(p) && e.ports.length ? e.ports : null;
        const dir = (i, port) => stages.find((s) => s.top === found[i].module).ports.find((q) => q.name === port)?.dir;
        return new Set(instOf(p).flatMap((i, k) => Object.entries(all[k])
          .filter(([port]) => (want ? want.includes(port) : dir(i, port) === (e === from ? 'out' : 'in')))
          .flatMap(([, x]) => [...names(x)])).concat(p.nets ?? []));
      };
      assert.ok(reaches(sources(code, found), nets(a, from), nets(b, to)), `${at}: ${stageOf(frame).top} doesn't connect them`);
    }
  });

  test(`${slug}: the walk only uses what's there, and it draws`, async () => {
    for (const s of fit.steps) {
      assert.ok(s.on || s.run, 'a step shows something');
      for (const id of s.on ?? []) assert.ok(byId.has(id), id);
      for (const id of (s.run ?? []).flatMap(Object.keys)) assert.ok(fit.wires[id], id);
      for (const [, w] of s.say.matchAll(/`(\w+)`/g)) {
        if (stages.some((x) => x.top === w)) assert.ok(parts.some((p) => stageOf(p)?.top === w || p.insts) || fit.aside?.includes(w), `${w} isn't in the drawing`);
      }
    }
    for (const tall of [false, true]) {
      const v = await layout(fit, (p) => p.glue ?? p.name ?? p.group ?? stageOf(p).top, tall);
      assert.equal(v.wires.filter((w) => w?.d).length, hops(fit.wires).length);
      assert.ok(v.wires.every((w) => !w.d.includes('NaN')));
    }
  });
}
