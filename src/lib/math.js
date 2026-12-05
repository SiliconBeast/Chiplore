// KaTeX for Sätteri, Astro's Markdown processor. Math is rendered to HTML at
// build time, so lessons ship no math JavaScript. Write $x$ inline and
// $$ ... $$ on their own lines for display equations.
import katex from 'katex';
import { defineMdastPlugin } from 'satteri';

const render = (tex, displayMode) =>
  katex.renderToString(tex, { displayMode, throwOnError: true, strict: 'warn', output: 'htmlAndMathml' });

export const katexPlugin = defineMdastPlugin({
  name: 'chiplore-katex',
  inlineMath(node, ctx) {
    ctx.replaceNode(node, { raw: render(node.value, false), mdxExpressions: false });
  },
  math(node, ctx) {
    ctx.replaceNode(node, { raw: render(node.value, true), mdxExpressions: false });
  },
});
