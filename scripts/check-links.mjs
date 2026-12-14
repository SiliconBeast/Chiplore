// Checks every internal link and asset reference in the built site (dist/).
// Run after `npm run build`: node scripts/check-links.mjs
// Fails (exit 1) on any href/src that points inside the site but has no file,
// and on any #fragment that names no id on the target page.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { readdirSync } from 'node:fs';
import { join, dirname, posix } from 'node:path';

const DIST = new URL('../dist/', import.meta.url).pathname;
const BASE = '/Chiplore/';

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (['pyodide', 'engines', 'vendor', '_astro'].includes(e.name) && dir === DIST.replace(/\/$/, '')) continue;
      walk(p, out);
    } else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

const pages = walk(DIST.replace(/\/$/, ''));
const idsCache = new Map();
function idsOf(file) {
  if (!idsCache.has(file)) {
    const html = readFileSync(file, 'utf8');
    // Tabbed pages (roadmaps) pick a tab from the hash with data-role="...".
    idsCache.set(file, new Set([...html.matchAll(/\s(?:id|data-role)="([^"]+)"/g)].map((m) => m[1])));
  }
  return idsCache.get(file);
}

function resolveFile(urlPath) {
  if (!urlPath.startsWith(BASE)) return null;
  let rel = decodeURIComponent(urlPath.slice(BASE.length));
  let p = join(DIST, rel);
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  return existsSync(p) ? p : null;
}

const problems = [];
for (const file of pages) {
  const html = readFileSync(file, 'utf8');
  const pageUrl = BASE + file.slice(DIST.length).replace(/index\.html$/, '');
  for (const m of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    let ref = m[1].replace(/&amp;/g, '&');
    if (!ref || /^(https?:|mailto:|data:|javascript:|blob:)/.test(ref) || ref.startsWith('//')) continue;
    let [pathPart, frag] = ref.split('#');
    pathPart = pathPart.split('?')[0];
    let target;
    if (pathPart === '') target = file;
    else {
      const abs = pathPart.startsWith('/') ? pathPart : posix.join(dirname(pageUrl + 'x'), pathPart);
      if (!abs.startsWith(BASE)) { problems.push(`${pageUrl}: ${ref} is outside the site base ${BASE}`); continue; }
      target = resolveFile(abs);
      if (!target) { problems.push(`${pageUrl}: broken link ${ref}`); continue; }
      if (!abs.endsWith('/') && target.endsWith('index.html')) problems.push(`${pageUrl}: ${ref} needs a trailing slash`);
    }
    if (frag && target.endsWith('.html') && !idsOf(target).has(decodeURIComponent(frag)))
      problems.push(`${pageUrl}: ${ref} names a #${frag} that is not on the page`);
  }
}

const unique = [...new Set(problems)];
if (unique.length) {
  console.error(unique.join('\n'));
  console.error(`\n${unique.length} broken reference(s) in ${pages.length} pages.`);
  process.exit(1);
}
console.log(`Links OK: ${pages.length} pages checked.`);
