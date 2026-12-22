// The board top of each capstone, as text, for the pages. (Vite only: tests read the files themselves.)
const tops = import.meta.glob('../content/capstones/*/board.v', { query: '?raw', import: 'default', eager: true });
import parts from '../lib/capstone/board_parts.v?raw';

/** { top, files, about } for a capstone's entry in capstones.js. A capstone with no board.v runs as it is. */
export function boardFor(cap) {
  const src = tops[`../content/capstones/${cap.slug}/board.v`];
  return { top: cap.board.top, about: cap.board.about, files: src ? { [`${cap.board.top}.v`]: src, 'board_parts.v': parts } : {} };
}
