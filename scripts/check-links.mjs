// Checks every internal link and asset reference in the built site (dist/).
// Run after `npm run build`: node scripts/check-links.mjs
// Fails (exit 1) on any href/src that points inside the site but has no file,
// on any #fragment that names no id on the target page, and on anything that would hide a page from search
// engines (docs/findability.md): no way to click to it, no canonical link, or a title or description another page has.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { readdirSync } from 'node:fs';
import { join, dirname, posix } from 'node:path';
import { SITE_URL } from '../site.config.mjs';

const DIST = new URL('../dist/', import.meta.url).pathname;
const BASE = new URL(SITE_URL).pathname;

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
const linksTo = new Map(), findable = [], heads = { title: new Map(), description: new Map() };
const sitemap = readFileSync(join(DIST, 'sitemap.xml'), 'utf8');
for (const file of pages) {
  const html = readFileSync(file, 'utf8');
  const pageUrl = BASE + file.slice(DIST.length).replace(/index\.html$/, '');
  linksTo.set(pageUrl, new Set([...html.matchAll(/<a\s[^>]*?href="([^"#?]*)/g)].map((m) => m[1])));
  const image = html.match(/<meta property="og:image" content="([^"]*)"/)?.[1];
  if (!image?.startsWith(SITE_URL) || !existsSync(join(DIST, image.slice(SITE_URL.length)))) problems.push(`${pageUrl}: no link preview picture at ${image}`);
  if (!html.includes('<meta name="robots" content="noindex">')) {
    findable.push(pageUrl);
    const url = new URL(pageUrl, SITE_URL).href;
    if (!html.includes(`<link rel="canonical" href="${url}">`)) problems.push(`${pageUrl}: no canonical link to itself`);
    if (!sitemap.includes(`<loc>${url}</loc>`)) problems.push(`${pageUrl}: not in sitemap.xml`);
    for (const [what, re] of [['title', /<title>([^<]*)/], ['description', /<meta name="description" content="([^"]*)"/]]) {
      const text = html.match(re)?.[1], twin = heads[what].get(text);
      if (!text) problems.push(`${pageUrl}: no ${what}`);
      else if (twin) problems.push(`${pageUrl}: same ${what} as ${twin}`);
      heads[what].set(text, pageUrl);
    }
  }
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

// Follow links from the home page. A page nobody can click to is a page nobody finds.
const seen = new Set([BASE]);
for (const at of seen) for (const next of linksTo.get(at) ?? []) if (linksTo.has(next)) seen.add(next);
for (const pageUrl of findable) if (!seen.has(pageUrl)) problems.push(`${pageUrl}: no page links to it`);

const unique = [...new Set(problems)];
if (unique.length) {
  console.error(unique.join('\n'));
  console.error(`\n${unique.length} broken reference(s) in ${pages.length} pages.`);
  process.exit(1);
}
console.log(`Links OK: ${pages.length} pages checked.`);
