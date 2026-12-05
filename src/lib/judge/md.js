// Just enough Markdown for problem frontmatter (debrief, why, hints):
// paragraphs, `code`, **bold**, *italic* and [links](url). Escapes everything else.
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function inline(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, h) => (/^(https?:|\/)/.test(h) ? `<a href="${h}">${t}</a>` : t));
}

export function md(s = '') {
  return s.trim().split(/\n\s*\n/).map((p) => `<p>${inline(p.replace(/\n/g, ' '))}</p>`).join('');
}
