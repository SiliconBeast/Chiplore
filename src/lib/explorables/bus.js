// The models behind unit 4's bus figures: a valid/ready pair, APB transfers and AXI transfers,
// each as rows of values, one per clock, with a sentence for every clock.

const ARRIVES = [1, 2, 3, 7, 8, 9];       // the clocks on which the sender gets something new
export const ITEMS = 'ABCDEF';

/**
 * @param {{ sender?: 'offers'|'waits'|'quits', receiver?: 'open'|'asks', rest?: number, clocks?: number }} [o]
 *   offers: valid as soon as there's something, and it stays. waits: valid only once ready is 1.
 *   quits: offers for one clock, then moves on to the next thing whether it was taken or not.
 *   open: ready whenever it isn't busy. asks: ready only once valid is 1. rest: busy clocks after each one.
 */
export function handshake({ sender = 'offers', receiver = 'open', rest = 1, clocks = 24 } = {}) {
  const log = [], waiting = [], got = [], lost = [];
  let busy = 0;
  for (let c = 0; c < clocks; c++) {
    const k = ARRIVES.indexOf(c);
    if (k >= 0) waiting.push(ITEMS[k]);
    const has = waiting.length > 0, free = busy === 0;
    // If each waits for the other, neither ever starts.
    const stuck = sender === 'waits' && receiver === 'asks';
    const valid = has && !stuck && (sender !== 'waits' || free), ready = free && !stuck && (receiver !== 'asks' || valid);
    const moves = valid && ready, data = valid ? waiting[0] : null;
    log.push({ valid: +valid, ready: +ready, data, moves, has, free, stuck: stuck && has && free, queue: waiting.join('') });
    if (busy) busy--;
    if (moves) { got.push(waiting.shift()); busy = rest; } else if (valid && sender === 'quits') { lost.push(waiting.shift()); log.at(-1).drops = true; }
  }
  return { log, got: got.join(''), lost: lost.join(''), stuck: log.some((l) => l.stuck) };
}

/** Transfers on APB, one after the other. waits: how many clocks more than one the device needs. */
export function apb(list) {
  const log = [];
  for (const { write, addr, data, waits = 0, name } of list) {
    const base = { psel: 1, pwrite: write ? 1 : 0, paddr: addr, pwdata: write ? data : null, name };
    log.push({ ...base, penable: 0, pready: 0, prdata: null, stall: 1, moves: false, say: `Setup. The address ${addr} goes to every device, and the ${name} is picked. Nothing happens yet.` });
    for (let i = 0; i <= waits; i++) {
      const end = i === waits;
      log.push({ ...base, penable: 1, pready: end ? 1 : 0, prdata: end && !write ? data : null, stall: end ? 0 : 1, moves: end,
        say: end ? `Access, and pready is 1. The ${name} ${write ? `takes ${data}` : `answers ${data}`} on the next edge, and the CPU can move on.` : `Access, but the ${name} isn’t ready. Everything stays exactly as it is, and the CPU stands still.` });
    }
  }
  return log;
}

export const AXI_LATENCY = 5;
/**
 * Four words over AXI, from a memory that gives its first answer `latency` clocks after it
 * takes an address, and can start on another address every clock.
 * @param {'single'|'burst'|'flight'} how
 */
export function axiRead(how, { words = 4, latency = AXI_LATENCY } = {}) {
  const log = [], at = (c) => (log[c] ??= { arvalid: 0, arready: 1, araddr: null, rvalid: 0, rready: 1, rdata: null, rlast: 0 });
  const asks = how === 'burst' ? [0] : Array.from({ length: words }, (_, i) => (how === 'single' ? i * (latency + 1) : i));
  asks.forEach((c, i) => {
    Object.assign(at(c), { arvalid: 1, araddr: how === 'burst' ? `0 to ${words - 1}` : String(i) });
    for (let k = 0; k < (how === 'burst' ? words : 1); k++) Object.assign(at(c + latency + k), { rvalid: 1, rdata: `w${i + k}`, rlast: how === 'burst' && k < words - 1 ? 0 : 1 });
  });
  for (let c = 0; c < log.length; c++) {
    const l = at(c), a = l.arvalid ? (how === 'burst' ? 'One address goes out, with a note that says four words, please.' : `The address of word ${l.araddr} goes out.`) : '';
    const d = l.rvalid ? `Word ${l.rdata.slice(1)} arrives${l.rlast ? how === 'burst' ? ', and rlast says it’s the last of the burst' : '' : ''}.` : '';
    l.moves = !!(l.arvalid || l.rvalid);
    l.say = [a, d].filter(Boolean).join(' ') || 'Nothing on the wires. The memory is still looking.';
  }
  return log;
}

/** One store over AXI: the address, the data and the answer each have a channel of their own. */
export function axiWrite({ late = 2, answer = 3 } = {}) {
  const log = [];
  for (let c = 0; c <= late + answer; c++) {
    const l = { awvalid: +(c === 0), awready: 1, awaddr: c === 0 ? '0x40' : null, wvalid: +(c <= late), wready: +(c === late), wdata: c <= late ? '7' : null, bvalid: +(c === late + answer), bready: 1 };
    l.moves = !!((l.awvalid && l.awready) || (l.wvalid && l.wready) || l.bvalid);
    l.say = c === late + answer ? 'The answer: it’s written. Only now can the CPU be sure.'
      : c === 0 && late === 0 ? 'Address and data go across in the same clock.'
        : c === 0 ? 'The address goes across. The data is offered in the same clock, but nobody takes it yet.'
          : c < late ? 'The data is still waiting for wready. The address channel is free for the next store.'
            : c === late ? 'Now the data goes across.' : 'Both are over there. The write is on its way, and the wires are free.';
    log.push(l);
  }
  return log;
}
