// Same as run.mjs, but the design is the lesson's real Verilog, elaborated by
// Yosys (WASM) and simulated by Chiplore's engine in src/sim/ (from the sim
// runtime work, PR #4). Needs that code on your branch.
//
//   node prototypes/real-cocotb/run-verilog.mjs <cocotb wheel> [lab]
import { loadPyodide } from 'pyodide';
import { elaborate, Simulator } from '../../src/sim/index.js';
import { fromNetlist } from '../../src/lib/coco/sim-backend.js';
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
  { const r = await elaborate({ files: { 'dut.v': d.verilog }, top: d.top }); globalThis.chiplore_backend = fromNetlist(() => new Simulator(r.netlist)); }
  py.FS.writeFile('/work/test_dut.py', lab.code);
  console.log(`\n==== ${name}: upstream cocotb on real Verilog ${d.top} ====`);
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
