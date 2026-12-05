// Copies the Pyodide runtime (Python compiled to WebAssembly) into public/pyodide/
// so the site serves it itself: no third-party CDN, works offline once cached.
// Runs from astro.config.mjs on every dev start and build.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const FILES = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'];

export function copyPyodide(root) {
  const require = createRequire(join(root, 'package.json'));
  const src = dirname(require.resolve('pyodide/package.json'));
  const { version } = JSON.parse(readFileSync(join(src, 'package.json'), 'utf8'));
  const dest = join(root, 'public', 'pyodide');
  const stamp = join(dest, 'VERSION');
  if (existsSync(stamp) && readFileSync(stamp, 'utf8') === version) return;
  mkdirSync(dest, { recursive: true });
  for (const f of FILES) cpSync(join(src, f), join(dest, f));
  writeFileSync(stamp, version);
}

export const pyodideAssets = () => ({
  name: 'chiplore-pyodide',
  hooks: {
    'astro:config:setup': ({ config }) => copyPyodide(new URL('.', config.root).pathname),
  },
});
