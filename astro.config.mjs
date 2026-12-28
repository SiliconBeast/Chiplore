// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { satteri } from '@astrojs/markdown-satteri';
import { SITE_URL } from './site.config.mjs';
import { katexPlugin } from './src/lib/math.js';
import { linksPlugin } from './src/lib/links.js';
import { chiploreTheme } from './src/lib/shiki-theme.js';
import { pyodideAssets } from './scripts/pyodide-assets.mjs';
import { searchIndex } from './scripts/search-index.mjs';
import { offline } from './scripts/offline.mjs';
import { sitemap } from './scripts/sitemap.mjs';

// Math: $t_{pd}$ inline, $$ ... $$ for display. KaTeX renders it at build time
// (src/lib/math.js), so lessons ship plain HTML + CSS and no math JavaScript.
export default defineConfig({
  site: new URL(SITE_URL).origin,
  base: new URL(SITE_URL).pathname,
  trailingSlash: 'always',
  markdown: {
    shikiConfig: { theme: chiploreTheme },
    processor: satteri({ features: { math: true }, mdastPlugins: [katexPlugin, linksPlugin] }),
  },
  // searchIndex() writes dist/pagefind/ first, so offline() precaches the search index too.
  // offline() runs after the build: writes dist/sw.js and dist/offline-manifest.json (docs/offline.md).
  integrations: [mdx(), pyodideAssets(), searchIndex(), sitemap(), offline()],
  vite: { worker: { format: 'es' } },
});
