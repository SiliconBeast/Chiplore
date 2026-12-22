// Sends a finished capstone to the board page: your parts, plus a small top module that
// gives them buttons, LEDs and a serial line to work with (src/content/capstones/<slug>/board.v).
import { sendToBoard } from '../fpga/handoff.js';
import { libraryFor } from './capstone-store.js';
import { joinParts } from '../lib/capstone/board-files.js';

/**
 * @param {{ capstone: string, title: string, board: { top: string, files: Record<string,string>, about: string }, stages: { id: string, top: string, solution: string }[] }} o
 */
export function sendCapstone({ capstone, title, board, stages }) {
  const { files } = libraryFor(capstone, stages);
  sendToBoard({ files: { ...board.files, ...joinParts(files) }, top: board.top, title, from: location.pathname, clock: 'serial', about: board.about });
}
