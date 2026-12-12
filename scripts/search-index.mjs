// Builds the site-wide search index with Pagefind after `astro build`.
// Output: dist/pagefind/ (a WASM search engine plus small index chunks). It is
// plain static files on our own origin, so search makes no third-party calls
// and works offline once a service worker has cached /Chiplore/pagefind/.
//
// What gets indexed is decided in the pages, not here: Base.astro marks <main>
// with data-pagefind-body when a page passes `search`, and pages hide parts
// (hints, reference solutions, editors) with data-pagefind-ignore.
// See docs/search.md.
import { readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const searchIndex = () => ({
  name: 'chiplore-search',
  hooks: {
    'astro:build:done': async ({ dir, logger }) => {
      const pagefind = await import('pagefind');
      const site = fileURLToPath(dir);
      const { index, errors } = await pagefind.createIndex({
        forceLanguage: 'en',
        // Verilog names are part of what students search for: keep always_ff and $display whole.
        includeCharacters: '_$',
        excludeSelectors: ['svg', 'button', 'textarea', 'script', 'style', '.katex'],
      });
      if (errors.length || !index) throw new Error(`Pagefind: ${errors.join('; ')}`);
      const added = await index.addDirectory({ path: site });
      if (added.errors.length) throw new Error(`Pagefind: ${added.errors.join('; ')}`);
      const written = await index.writeFiles({ outputPath: `${site}pagefind` });
      if (written.errors.length) throw new Error(`Pagefind: ${written.errors.join('; ')}`);
      // Pagefind also writes its stock UI; we use our own (src/components/Search.astro), so drop it
      // and keep the offline cache to the engine and the index.
      for (const f of readdirSync(`${site}pagefind`)) if (/-ui\.(js|css)$/.test(f)) rmSync(`${site}pagefind/${f}`);
      logger.info(`search index: ${added.page_count} pages → pagefind/`);
      await pagefind.close();
    },
  },
});
