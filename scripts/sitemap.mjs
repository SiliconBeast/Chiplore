// Writes dist/sitemap.xml and dist/robots.txt after the build. Base.astro gives every page that belongs in
// search engines a canonical link, so the sitemap is the list of those. docs/findability.md
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { SITE_URL } from '../site.config.mjs';

export const sitemap = () => ({
  name: 'chiplore-sitemap',
  hooks: {
    'astro:build:done': ({ dir, logger }) => {
      const urls = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.html'))
        .map((f) => readFileSync(new URL(f, dir), 'utf8').match(/<link rel="canonical" href="([^"]+)"/)?.[1]).filter(Boolean).sort();
      writeFileSync(new URL('sitemap.xml', dir), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((url) => `<url><loc>${url}</loc></url>`).join('\n')}\n</urlset>\n`);
      // Search engines only read robots.txt at the root of a host, so this one starts to count on the day the site has its own domain.
      writeFileSync(new URL('robots.txt', dir), `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}sitemap.xml\n`);
      logger.info(`sitemap: ${urls.length} pages`);
    },
  },
});
