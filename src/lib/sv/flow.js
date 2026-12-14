// Replays a UVM-lite run on the testbench diagram: every mailbox put/get the
// simulator recorded becomes a packet moving between the boxes, in time order.
// The point is to see the hand-offs: the generator runs ahead and fills the
// mailbox, the driver takes one item per clock, the monitor rebuilds what came
// out, and the scoreboard judges it.
import { travel, flash, wait, still } from '../../scripts/wires.js';

const label = (text) => {
  // '{push:1, pop:0, data:90, ...}' -> 'push 5a' style
  const m = Object.fromEntries([...String(text).matchAll(/(\w+):([\w']+)/g)].map((x) => [x[1], x[2]]));
  const parts = [];
  if (m.push === '1') parts.push(`push ${(+m.data).toString(16).padStart(2, '0')}`);
  if (m.pop === '1') parts.push(m.dout !== undefined && m.empty === '0' ? `pop → ${(+m.dout).toString(16).padStart(2, '0')}` : 'pop');
  return parts.join(' · ') || 'idle';
};

/**
 * root: the figure. Needs [data-w="gen-mb"], [data-w="mb-drv"], [data-w="drv-dut"],
 * [data-w="dut-mon"], [data-w="mon-mb"], [data-w="mb-sb"], blocks [data-b=...],
 * counters [data-q="gen2drv"], [data-q="mon2sb"], a [data-layer] and a [data-say].
 * result: a runSV result. names: { gen, mon } mailbox names.
 */
export async function playFlow(root, result, names, { items = 8, signal } = {}) {
  const q = (s) => root.querySelector(s);
  const wire = (k) => q(`[data-w="${k}"]`);
  const blk = (k) => q(`[data-b="${k}"]`);
  const layer = q('[data-layer]');
  const say = q('[data-say]');
  const count = { [names.gen]: 0, [names.mon]: 0 };
  const showCount = () => {
    for (const k of Object.keys(count)) { const el = q(`[data-q="${k}"]`); if (el) el.textContent = count[k] ? `${count[k]} waiting` : 'empty'; }
  };
  layer.innerHTML = '';
  showCount();
  const errorsAt = new Map();
  for (const l of result.log) if (l.level === 'error' && l.who === 'scoreboard') errorsAt.set(l.t, l.msg);
  // Follow the first few items end to end, keeping the real order of events.
  const evs = result.mailboxes.filter((e) => e.box === names.gen || e.box === names.mon);
  const genIds = [...new Set(evs.filter((e) => e.box === names.gen && e.op === 'put').map((e) => e.id))].slice(0, items);
  const lastT = Math.max(0, ...evs.filter((e) => e.box === names.gen && genIds.includes(e.id)).map((e) => e.t)) + 30;
  const shown = evs.filter((e) => (e.box === names.gen ? genIds.includes(e.id) : e.t <= lastT));
  const ms = still() ? 0 : 520;
  let monItems = 0;
  for (const e of shown) {
    if (signal?.aborted) return;
    const lab = label(e.text);
    if (e.box === names.gen && e.op === 'put') {
      flash(blk('gen'));
      say.innerHTML = `<b>${e.t} ns.</b> The generator randomizes an item (<code>${lab}</code>) and puts it in <code>${names.gen}</code>. It doesn't wait for the design; it runs ahead.`;
      await travel(layer, wire('gen-mb'), { label: lab, ms });
      count[names.gen]++; showCount();
    } else if (e.box === names.gen && e.op === 'get') {
      count[names.gen]--; showCount();
      say.innerHTML = `<b>${e.t} ns.</b> The driver takes the oldest item, waits for the clock edge and drives <code>push</code>, <code>pop</code> and <code>din</code> through the virtual interface.`;
      await travel(layer, wire('mb-drv'), { label: lab, ms: ms * 0.7 });
      flash(blk('drv'));
      await travel(layer, wire('drv-dut'), { label: lab, ms: ms * 0.8 });
      flash(blk('dut'));
    } else if (e.box === names.mon && e.op === 'put') {
      monItems++;
      say.innerHTML = `<b>${e.t} ns.</b> At the edge the monitor reads the pins and rebuilds what happened: <code>${lab}</code>. It only watches; it never drives.`;
      await travel(layer, wire('dut-mon'), { label: lab, ms: ms * 0.8 });
      flash(blk('mon'));
      await travel(layer, wire('mon-mb'), { label: lab, ms: ms * 0.6 });
      count[names.mon]++; showCount();
    } else if (e.box === names.mon && e.op === 'get') {
      count[names.mon]--; showCount();
      const err = errorsAt.get(e.t);
      await travel(layer, wire('mb-sb'), { label: lab, ms: ms * 0.6, color: err ? '#F0697F' : '#3FBF86' });
      flash(blk('sb'), err ? 'bad' : 'lit', 900);
      say.innerHTML = err
        ? `<b>${e.t} ns.</b> The scoreboard compares against its own model and they disagree: <span class="bad">${err}</span>`
        : `<b>${e.t} ns.</b> The scoreboard updates its model of the FIFO and checks the value. They agree.`;
      if (err) await wait(900);
    }
    await wait(ms * 0.25);
  }
  const errs = result.log.filter((l) => l.level === 'error').length;
  say.innerHTML = `That was the first ${genIds.length} items. The whole run sent ${result.mailboxes.filter((e) => e.box === names.gen && e.op === 'put').length} and the monitor saw ${result.mailboxes.filter((e) => e.box === names.mon && e.op === 'put').length} cycles with traffic. ${errs ? `<span class="bad">${errs} mismatch${errs === 1 ? '' : 'es'}</span> in total.` : 'No mismatches.'}`;
  void monItems;
}

/** The diagram, as an HTML string. Shared by the lab and the lesson demo. */
export function flowFigure(names) {
  return `
  <svg viewBox="0 0 720 230" role="img" aria-label="Testbench diagram: generator, mailbox ${names.gen}, driver, the FIFO, monitor, mailbox ${names.mon}, scoreboard. Packets move between them as the run is replayed.">
    <g font-family="Geist Mono Variable, Geist Mono, monospace" font-size="12">
      <g class="wires" fill="none" stroke="#3A4A5E" stroke-width="1.5">
        <path data-w="gen-mb" d="M110 54H176"/>
        <path data-w="mb-drv" d="M284 54H346"/>
        <path data-w="drv-dut" d="M456 54H520V92"/>
        <path data-w="dut-mon" d="M520 150V176H456"/>
        <path data-w="mon-mb" d="M346 176H284"/>
        <path data-w="mb-sb" d="M176 176H110"/>
      </g>
      <g class="blk" data-b="gen"><rect x="10" y="30" width="100" height="48" rx="6"/><text x="60" y="58" text-anchor="middle">generator</text></g>
      <g class="mbx"><rect x="176" y="34" width="108" height="40" rx="4"/><text x="230" y="52" text-anchor="middle">${names.gen}</text><text x="230" y="67" text-anchor="middle" class="sub" data-q="${names.gen}">empty</text></g>
      <g class="blk" data-b="drv"><rect x="346" y="30" width="110" height="48" rx="6"/><text x="401" y="58" text-anchor="middle">driver</text></g>
      <g class="blk dut" data-b="dut">
        <path d="M486 92v-8M506 92v-8M526 92v-8M546 92v-8M486 150v8M506 150v8M526 150v8M546 150v8" stroke="#E7A93A" stroke-width="2"/>
        <rect x="470" y="92" width="96" height="58" rx="6"/><text x="518" y="118" text-anchor="middle">fifo</text><text x="518" y="135" text-anchor="middle" class="sub">design</text>
      </g>
      <g class="blk" data-b="mon"><rect x="346" y="152" width="110" height="48" rx="6"/><text x="401" y="180" text-anchor="middle">monitor</text></g>
      <g class="mbx"><rect x="176" y="156" width="108" height="40" rx="4"/><text x="230" y="174" text-anchor="middle">${names.mon}</text><text x="230" y="189" text-anchor="middle" class="sub" data-q="${names.mon}">empty</text></g>
      <g class="blk" data-b="sb"><rect x="10" y="152" width="100" height="48" rx="6"/><text x="60" y="180" text-anchor="middle">scoreboard</text></g>
      <text x="600" y="58" class="sub">virtual</text><text x="600" y="72" class="sub">interface</text>
      <g data-layer></g>
    </g>
  </svg>`;
}
