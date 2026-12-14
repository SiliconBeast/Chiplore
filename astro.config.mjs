// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { satteri } from '@astrojs/markdown-satteri';
import { katexPlugin } from './src/lib/math.js';
import { chiploreTheme } from './src/lib/shiki-theme.js';
import { pyodideAssets } from './scripts/pyodide-assets.mjs';
import { searchIndex } from './scripts/search-index.mjs';
import { offline } from './scripts/offline.mjs';

// GitHub Pages project site: https://siliconbeast.github.io/Chiplore/
// Math: $t_{pd}$ inline, $$ ... $$ for display. KaTeX renders it at build time
// (src/lib/math.js), so lessons ship plain HTML + CSS and no math JavaScript.
export default defineConfig({
  site: 'https://siliconbeast.github.io',
  base: '/Chiplore',
  trailingSlash: 'always',
  markdown: {
    shikiConfig: { theme: chiploreTheme },
    processor: satteri({ features: { math: true }, mdastPlugins: [katexPlugin] }),
  },
  // searchIndex() writes the Pagefind index; offline() then hashes dist/ (index included) into sw.js (docs/offline.md).
  integrations: [mdx(), pyodideAssets(), searchIndex(), offline()],
  vite: { worker: { format: 'es' } },
});
