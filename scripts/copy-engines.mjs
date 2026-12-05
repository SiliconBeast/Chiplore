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
