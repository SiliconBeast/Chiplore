// Runs UNMODIFIED upstream cocotb inside Pyodide (Node), with our pure-Python
// `cocotb.simulator` shim and a JavaScript design backend.
//
//   pip download cocotb==2.0.1 --no-deps -d /tmp/cocotb-whl
//   node prototypes/real-cocotb/run.mjs /tmp/cocotb-whl/cocotb-2.0.1-*.whl [lab]
//   node prototypes/real-cocotb/run.mjs <wheel> <design> <test.py>
//
// Only the wheel's .py files are used; its compiled GPI libraries are skipped.
import { loadPyodide } from 'pyodide';
import { readFileSync } from 'node:fs';
import { designs } from '../../src/lib/coco/models.js';
import { labs } from '../../src/data/coco-labs.js';

const [, , wheel, only, extra] = process.argv;
const py = await loadPyodide();
py.FS.mkdirTree('/whl'); py.FS.mkdirTree('/work');
py.FS.writeFile('/tmp/cocotb.whl', readFileSync(wheel));
py.FS.writeFile('/tmp/simulator.py', readFileSync(new URL('./simulator.py', import.meta.url)));
py.runPython(`
import zipfile, os, sys
with zipfile.ZipFile('/tmp/cocotb.whl') as z:
    for n in z.namelist():
        if n.endswith('.py') or n.endswith('.typed'):
            z.extract(n, '/whl')
os.replace('/tmp/simulator.py', '/whl/cocotb/simulator.py')
sys.path[:0] = ['/whl', '/work']
`);

const jobs = extra ? [['custom', { design: only, code: readFileSync(extra, 'utf8') }]] : Object.entries(labs);
for (const [name, lab] of jobs) {
  if (only && !extra && name !== only) continue;
  const d = designs[lab.design];
  globalThis.chiplore_backend = d.make();
  py.FS.writeFile('/work/test_dut.py', lab.code);
  console.log(`\n==== ${name}: upstream cocotb on ${d.top} ====`);
  py.runPython(`
import os, sys, importlib
for m in [m for m in sys.modules if m == 'cocotb' or m.startswith('cocotb.') or m == 'test_dut']:
    del sys.modules[m]
os.environ.update(COCOTB_TEST_MODULES='test_dut', COCOTB_TOPLEVEL='${d.top}', TOPLEVEL_LANG='verilog', COCOTB_RANDOM_SEED='1', COCOTB_ANSI_OUTPUT='0', COCOTB_RESULTS_FILE='/work/results.xml')
import cocotb.simulator as sim
from js import chiplore_backend
sim.setup(chiplore_backend, '${d.top}')
import cocotb.logging
cocotb.logging._configure(None)
import cocotb._init as init
init.init_package_from_simulation([])
init.run_regression(None)
sim.run()
`);
}
