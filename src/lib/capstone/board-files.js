// Joins the parts of a finished capstone into one set of files that builds together.
import { withoutRedefined } from '../judge/index.js';

/**
 * A learner may paste an earlier part into a later file. The judge lets the later one win, so do
 * the same here: walk from the last stage back, dropping any file whose modules come up again.
 * @param {Record<string, string>} files  { 'top.v': source }, in stage order
 */
export function joinParts(files) {
  let kept = {};
  for (const [name, src] of Object.entries(files).reverse()) {
    kept = { ...withoutRedefined({ [name]: src }, Object.values(kept).join('\n')), ...kept };
  }
  return kept;
}
