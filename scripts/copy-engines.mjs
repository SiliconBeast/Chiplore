// Copies the browser engines that Chiplore self-hosts into public/engines/.
// They are large (Yosys is ~80 MB of WASM), so they are copied at build time
// instead of being committed. Runs before `astro dev` and `astro build`.
import { cp, mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(join(root, 'node_modules/@yowasp/yosys/package.json'), 'utf8'));
const out = join(root, 'public/engines/yosys');
const stamp = join(out, 'VERSION');

let current = '';
try { current = (await readFile(stamp, 'utf8')).trim(); } catch {}
if (current === pkg.version) {
  console.log(`engines: yosys ${pkg.version} already in public/engines`);
} else {
  await mkdir(out, { recursive: true });
  await cp(join(root, 'node_modules/@yowasp/yosys/gen'), out, { recursive: true });
  await writeFile(stamp, pkg.version + '\n');
  const { size } = await stat(join(out, 'yosys.core.wasm'));
  console.log(`engines: copied yosys ${pkg.version} (${(size / 1e6).toFixed(0)} MB core) to public/engines/yosys`);
}

// Verilator (verilator-wasm): checks SystemVerilog testbenches in the browser before
// Chiplore's teaching simulator runs them. LGPL-3.0 or Artistic-2.0 (Verilator) and
// MIT (the WASM loader); served unmodified with its licence files.
{
  const vpkg = JSON.parse(await readFile(join(root, 'node_modules/verilator-wasm/package.json'), 'utf8'));
  const vout = join(root, 'public/engines/verilator');
  const vstamp = join(vout, 'VERSION');
  let vcur = '';
  try { vcur = (await readFile(vstamp, 'utf8')).trim(); } catch {}
  if (vcur === vpkg.version) {
    console.log(`engines: verilator-wasm ${vpkg.version} already in public/engines`);
  } else {
    const vsrc = join(root, 'node_modules/verilator-wasm');
    await mkdir(vout, { recursive: true });
    await cp(join(vsrc, 'dist/index.mjs'), join(vout, 'index.mjs'));
    await cp(join(vsrc, 'dist/verilator.wasm'), join(vout, 'verilator.wasm'));
    await cp(join(vsrc, 'LICENSES'), join(vout, 'LICENSES'), { recursive: true });
    await cp(join(vsrc, 'NOTICE'), join(vout, 'NOTICE'));
    await writeFile(join(vout, 'SOURCE.md'), `verilator-wasm ${vpkg.version} (npm), https://github.com/wavedrom/verilator-wasm\nVerilator source: https://github.com/verilator/verilator\nCopied unmodified from node_modules by scripts/copy-engines.mjs.\n`);
    await writeFile(vstamp, vpkg.version + '\n');
    console.log(`engines: copied verilator-wasm ${vpkg.version} to public/engines/verilator`);
  }
}
