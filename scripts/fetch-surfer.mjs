// Fetch Surfer's web build (https://surfer-project.org, EUPL-1.2) into
// public/engines/surfer/ so the site can embed it in an iframe.
//
// Runs in the deploy workflow, not on `npm run dev`: it needs the network and
// Surfer is optional. If anything fails, the site builds without Surfer and
// the "Surfer" tab simply doesn't appear (the .vcd download stays).
//
// Changes made to the upstream index.html, as EUPL-1.2 asks us to state:
//   - the GoatCounter analytics script is removed (Chiplore makes no third-party calls);
//   - /*SURFER_SETUP_HOOKS*/ is replaced with a one-line "loaded" message to the parent page.
import { mkdir, writeFile, readFile, rm, readdir, cp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public/engines/surfer');
const ARTIFACT = 'https://gitlab.com/surfer-project/surfer/-/jobs/artifacts/main/download?job=pages_build';
const APP = 'https://app.surfer-project.org/';
const LICENSE = 'https://gitlab.com/surfer-project/surfer/-/raw/main/LICENSE-EUPL-1.2.txt';

async function get(url) {
  const r = await fetch(url, { redirect: 'follow' });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

/** Preferred: the pre-compiled build the Surfer README points to. */
async function fromArtifact() {
  const zip = join(tmpdir(), 'surfer-pages.zip');
  await writeFile(zip, await get(ARTIFACT));
  const dir = join(tmpdir(), 'surfer-pages');
  await rm(dir, { recursive: true, force: true });
  execFileSync('unzip', ['-q', zip, '-d', dir]);
  const src = existsSync(join(dir, 'pages_build')) ? join(dir, 'pages_build') : join(dir, 'surfer_wasm');
  await cp(src, out, { recursive: true });
  return 'gitlab pages_build artifact (main)';
}

/** Fallback: copy the files the hosted app serves, following references from index.html and the JS it loads. */
async function fromApp() {
  const html = (await get(APP)).toString('utf8');
  await writeFile(join(out, 'index.html'), html);
  const ref = /["'`](?:\.\/|\/(?:dist\/)?)?((?:snippets\/[\w./-]+|[\w.-]+)\.(?:js|wasm|css|json|ico|png))["'`]/g;
  const queue = ['integration.js', 'sw.js', 'manifest.json', 'favicon.ico'];
  for (const m of html.matchAll(ref)) queue.push(m[1]);
  const seen = new Set();
  let wasm = 0;
  while (queue.length) {
    const f = queue.shift();
    if (seen.has(f) || f.includes('..')) continue;
    seen.add(f);
    let buf;
    try { buf = await get(new URL(f, APP).href); } catch (e) { if (f.endsWith('.wasm')) throw e; continue; }
    await mkdir(dirname(join(out, f)), { recursive: true });
    await writeFile(join(out, f), buf);
    if (f.endsWith('.wasm')) wasm++;
    // wasm-bindgen JS pulls in snippets/... and names the .wasm; follow those too.
    if (f.endsWith('.js') && !f.startsWith('sw')) for (const m of buf.toString('utf8').matchAll(ref)) if (/^snippets\/|_bg\.wasm$|\.wasm$/.test(m[1])) queue.push(m[1]);
  }
  if (!wasm) throw new Error('no .wasm referenced by the hosted app');
  return `copied from ${APP}`;
}

async function patchIndex() {
  const p = join(out, 'index.html');
  let html = await readFile(p, 'utf8');
  html = html.replace(/<script[^>]*goatcounter[^>]*>\s*<\/script>/gi, '');
  html = html.replace(/<script[^>]*gc\.zgo\.at[^>]*>\s*<\/script>/gi, '');
  html = html.replaceAll('/*SURFER_SETUP_HOOKS*/', "window.parent.postMessage({ command: 'surfer-loaded' }, location.origin);");
  html = html.replace(/\/dist\//g, './');
  await writeFile(p, html);
}

try {
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  let how;
  try { how = await fromArtifact(); } catch (e) { console.warn(`surfer: artifact unavailable (${e.message}), trying the hosted app`); how = await fromApp(); }
  await patchIndex();
  let license = '';
  try { license = (await get(LICENSE)).toString('utf8'); } catch {}
  if (license) await writeFile(join(out, 'LICENSE-EUPL-1.2.txt'), license);
  await writeFile(join(out, 'SOURCE.md'), `# Surfer\n\nWaveform viewer by the Surfer project, licensed under the EUPL-1.2 (see LICENSE-EUPL-1.2.txt).\nSource: https://gitlab.com/surfer-project/surfer\nFetched ${new Date().toISOString()} (${how}).\n\nChiplore's changes to index.html: removed the GoatCounter analytics script; replaced /*SURFER_SETUP_HOOKS*/ with a "loaded" postMessage to the parent page.\nChiplore embeds this build unmodified otherwise, as a separate page in an iframe.\n`);
  const files = await readdir(out, { recursive: true });
  if (!files.some((f) => f.endsWith('.wasm'))) throw new Error('no .wasm in the Surfer build');
  console.log(`surfer: ${files.length} files in public/engines/surfer (${how})`);
} catch (e) {
  await rm(out, { recursive: true, force: true });
  console.warn(`surfer: skipped (${e.message}). The site will build without the Surfer tab.`);
}
