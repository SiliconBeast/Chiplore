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
// ---- FPGA board tools (docs/fpga-boards.md) ------------------------------------
// nextpnr ships a chip database for every FPGA in its family (230 MB for iCE40).
// We only build for two boards, so we keep just their chips: about 68 MB for the
// iCEBreaker's UP5K and 12 MB for the Tang Nano 9K's GW1N-9C.
import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { filterTar } from './tar.mjs';

async function copyBoardEngine({ pkgName, dir, stem, keep }) {
  const src = join(root, 'node_modules', pkgName, 'gen');
  const version = JSON.parse(await readFile(join(root, 'node_modules', pkgName, 'package.json'), 'utf8')).version;
  const dest = join(root, 'public/engines', dir);
  const stampFile = join(dest, 'VERSION');
  let have = '';
  try { have = (await readFile(stampFile, 'utf8')).trim(); } catch {}
  if (have === version) { console.log(`engines: ${dir} ${version} already in public/engines`); return dest; }
  await mkdir(dest, { recursive: true });
  const files = await readdir(src);
  const chunks = files.filter((f) => f.startsWith(`${stem}-resources.`) && f.endsWith('.tar')).sort((a, b) => parseInt(a.split('.').at(-2)) - parseInt(b.split('.').at(-2)));
  for (const f of files) if (f.endsWith('.wasm')) await cp(join(src, f), join(dest, f));
  const all = Buffer.concat(await Promise.all(chunks.map((c) => readFile(join(src, c)))));
  const trimmed = filterTar(all, keep);
  await writeFile(join(dest, `${stem}-resources.0.tar`), trimmed);
  // Point the loader at the one trimmed tarball instead of the original split set.
  let bundle = await readFile(join(src, 'bundle.js'), 'utf8');
  const before = bundle;
  for (const c of chunks.slice(1)) {
    const esc = c.replace(/[.]/g, '\\.');
    bundle = bundle.replace(new RegExp(`^\\s*chunks\\.push\\(await fetch\\d*\\(new URL\\("\\./${esc}", import\\.meta\\.url\\)\\)\\.then\\(\\(resp\\) => resp\\.arrayBuffer\\(\\)\\)\\);\\n`, 'm'), '');
  }
  bundle = bundle.replace(/var totalSize = \d+;/, `var totalSize = ${trimmed.length};`);
  if (bundle === before || bundle.includes(`${stem}-resources.1.tar`)) throw new Error(`engines: couldn't retarget ${pkgName}'s resource loader; its bundle changed. See docs/fpga-boards.md.`);
  await writeFile(join(dest, 'bundle.js'), bundle);
  await writeFile(stampFile, version + '\n');
  console.log(`engines: copied ${dir} ${version} (${(trimmed.length / 1e6).toFixed(0)} MB of chip data, was ${(all.length / 1e6).toFixed(0)} MB)`);
  return dest;
}

await copyBoardEngine({
  pkgName: '@yowasp/nextpnr-ice40', dir: 'nextpnr-ice40', stem: 'nextpnr-ice40',
  keep: (n) => n === 'ice40' || n === 'ice40/' || n === 'ice40/chipdb-5k.bin',
});
const gowinDir = await copyBoardEngine({
  pkgName: '@yowasp/nextpnr-himbaechel-gowin', dir: 'nextpnr-gowin', stem: 'nextpnr-himbaechel-gowin',
  keep: (n) => /^(himbaechel|himbaechel\/gowin|python)\/?$/.test(n) || n === 'himbaechel/gowin/chipdb-GW1N-9C.bin' || /^python\/apycula-.*\.whl$/.test(n),
});

// gowin_pack is Python. It needs numpy and msgspec, built for the same Pyodide
// the cocotb course self-hosts. They aren't on npm, so they live in
// vendor/pyodide-wheels/ and are checked against Pyodide's own lock file.
{
  const lock = JSON.parse(await readFile(join(root, 'node_modules/pyodide/pyodide-lock.json'), 'utf8'));
  const byFile = Object.fromEntries(Object.values(lock.packages).map((p) => [p.file_name, p.sha256]));
  const wheelSrc = join(root, 'vendor/pyodide-wheels');
  const wheelDest = join(gowinDir, 'wheels');
  await mkdir(wheelDest, { recursive: true });
  for (const f of (await readdir(wheelSrc)).filter((x) => x.endsWith('.whl'))) {
    const buf = await readFile(join(wheelSrc, f));
    const sha = createHash('sha256').update(buf).digest('hex');
    if (byFile[f] !== sha) throw new Error(`engines: vendor/pyodide-wheels/${f} doesn't match pyodide ${lock.info?.version ?? ''}'s lock file. After a Pyodide upgrade, refresh the wheels: see vendor/pyodide-wheels/SOURCE.md.`);
    await writeFile(join(wheelDest, f), buf);
  }
}

// openFPGALoader: the loader for both boards, over WebUSB. Its pthread workers
// load "openFPGALoader.mjs" next to the bundle, which is the bundle itself. A
// worker script outside the loader page's service-worker scope would come back
// without the isolation headers and be blocked, so each one starts from a blob
// that imports the real file: a blob worker takes its owner's policy.
{
  const src = join(root, 'node_modules/@yowasp/openfpgaloader');
  const dest = join(root, 'public/engines/openfpgaloader');
  await mkdir(dest, { recursive: true });
  const spawn = 'new Worker(new URL("openFPGALoader.mjs", import.meta.url), { type: "module", name: "em-pthread" })';
  let bundle = await readFile(join(src, 'gen/bundle.js'), 'utf8');
  if (!bundle.includes(spawn)) throw new Error("engines: openFPGALoader's pthread worker line changed; see docs/fpga-boards.md.");
  bundle = bundle.replace(spawn, 'new Worker(URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL("openFPGALoader.mjs", import.meta.url).href)};`], { type: "text/javascript" })), { type: "module", name: "em-pthread" })');
  await writeFile(join(dest, 'bundle.js'), bundle);
  await writeFile(join(dest, 'openFPGALoader.mjs'), bundle);
  await cp(join(src, 'gen/openFPGALoader.wasm'), join(dest, 'openFPGALoader.wasm'));
}
