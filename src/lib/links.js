// Lessons write links to each other as /Chiplore/learn/... If the site moves (site.config.mjs), they follow it.
import { defineMdastPlugin } from 'satteri';
import { SITE_URL } from '../../site.config.mjs';

export const linksPlugin = defineMdastPlugin({
  name: 'chiplore-links',
  link(node, ctx) {
    if (node.url.startsWith('/Chiplore/')) ctx.setProperty(node, 'url', node.url.replace('/Chiplore/', new URL(SITE_URL).pathname));
  },
});
