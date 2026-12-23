// A chip as a link: the name and the blocks, packed into the part of the address after the #. Browsers never send
// that part to a server, so sharing a chip tells nobody but the person you gave the link to.
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export const NAME_MAX = 24;

/** Three characters that stand for a block. Made from its id, so adding or moving blocks never breaks an old link. */
export function mark(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  h ^= h >>> 18;
  return DIGITS[h & 63] + DIGITS[(h >> 6) & 63] + DIGITS[(h >> 12) & 63];
}

/** One line, no invisible or direction-changing characters, at most 24 letters. */
export const cleanName = (s) => [...String(s ?? '').normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trimStart()].slice(0, NAME_MAX).join('');

export const encode = ({ name, placed }) => `#chip=${[...placed].map(mark).sort().join('')}&by=${encodeURIComponent(cleanName(name).trim())}`;

/** @returns {{ name: string, placed: Set<string> } | null} null when the address has no chip in it */
export function decode(hash, ids) {
  const q = new URLSearchParams(String(hash).replace(/^#/, ''));
  if (!q.has('chip')) return null;
  const by = new Map(ids.map((id) => [mark(id), id]));
  return { name: cleanName(q.get('by')).trim(), placed: new Set((q.get('chip').match(/.{3}/g) ?? []).map((m) => by.get(m)).filter(Boolean)) };
}
