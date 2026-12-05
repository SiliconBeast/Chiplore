// Runs the in-browser cocotb kernel under Node, against the JS design models.
// Usage: node scripts/coco-test.mjs                 (every lab starter)
//        node scripts/coco-test.mjs <design> <test.py>
import { loadPyodide } from 'pyodide';
import { readFileSync, readdirSync } from 'node:fs';
import { designs } from '../src/lib/coco/models.js';
import { labs } from '../src/data/coco-labs.js';

const [, , design, file] = process.argv;
const py = await loadPyodide();
const dir = new URL('../src/lib/coco/py/cocotb/', import.meta.url);
py.FS.mkdirTree('/lib/cocotb');
py.FS.mkdirTree('/work');
for (const f of readdirSync(dir)) py.FS.writeFile(`/lib/cocotb/${f}`, readFileSync(new URL(f, dir), 'utf8'));
py.runPython("import sys; sys.path.insert(0, '/lib')");
const jobs = design
  ? [{ name: file, design, code: readFileSync(file, 'utf8') }]
  : Object.entries(labs).map(([name, l]) => ({ name, design: l.design, code: l.code }));
for (const job of jobs) {
  console.log(`== ${job.name} (${job.design})`);
  const d = designs[job.design];
  globalThis.chiplore_backend = d.make();
  py.FS.writeFile('/work/test_dut.py', job.code);
  const res = JSON.parse(py.runPython(`from cocotb._runner import run_file; run_file(${JSON.stringify(d.top)})`));
  for (const t of res.tests ?? []) {
    console.log(t.status.toUpperCase(), t.name, `${t.time / 1000} ns`, t.failure ? JSON.stringify(t.failure) : '');
    for (const l of t.logs) console.log('   ', l.t, l.level, l.name, l.msg);
    if (process.env.TRACE) console.log(JSON.stringify(t.trace));
  }
  if (res.error) console.log('ERROR', JSON.stringify(res.error));
}
