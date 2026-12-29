// What each cell in the SkyWater 130 nm library is, in words. Names come without the library's prefix: "nand2_1".
// The number after the underscore is the drive strength: how hard the cell can push its output.

/** What a cell is for. Colour on the map means exactly this. */
export const KINDS = {
  flop: { name: 'Remembers a bit', what: 'Flip-flops and latches: the regs in your Verilog.', color: '#3FBF86' },
  logic: { name: 'Works something out', what: 'NANDs, muxes, adders: everything between the flip-flops.', color: '#9DB8FF' },
  clock: { name: 'Spreads the clock', what: 'Buffers that carry the clock to every flip-flop at nearly the same moment.', color: '#E7A93A' },
  repair: { name: 'Pushes or delays', what: 'Buffers the tools added: to drive a long wire, or to slow a signal that arrived too soon.', color: '#C3A6FF' },
  filler: { name: 'Fills the gaps', what: 'No logic. Spare capacitors for the power supply, ties to the silicon, and plain filler.', color: '#273242' },
};

const COUNT = { 2: 'two', 3: 'three', 4: 'four' };
const every = (n) => (n === 2 ? 'both' : `all ${COUNT[n]}`);
const plain = {
  xor: (n) => (n === 2 ? 'XOR: 1 when its two inputs differ.' : 'XOR: 1 when an odd number of its three inputs are 1.'),
  xnor: (n) => (n === 2 ? 'XNOR: 1 when its two inputs are the same.' : 'XNOR: 1 when an even number of its three inputs are 1.'),
  nand: (n) => `NAND: 0 only when ${every(n)} inputs are 1.`,
  nor: (n) => `NOR: 1 only when ${every(n)} inputs are 0.`,
  and: (n) => `AND: 1 only when ${every(n)} inputs are 1.`,
  or: (n) => `OR: 1 when ${n === 2 ? 'either' : 'any'} of its ${COUNT[n]} inputs is 1.`,
};

/** "a21oi" → "(A1 & A2) | B1, then inverted" */
function compound(name) {
  const m = name.match(/^([ao])(\d+)(b*)([ao])(i?)$/) ?? name.match(/^([ao])(2bb2)()([ao])(i?)$/);
  if (!m) return null;
  const [, inner, sizes, bar, , inv] = m;
  const [a, b] = inner === 'a' ? ['&', '|'] : ['|', '&'];
  const groups = (sizes === '2bb2' ? '22' : sizes).split('').map((n, g) => {
    const parts = Array.from({ length: +n }, (_, i) => `${'ABCD'[g]}${i + 1}`);
    // "bb" means the first pair comes in inverted; a trailing "b" does the same to the last input.
    if ((sizes === '2bb2' && g === 0) || (bar && g === sizes.length - 1)) parts.forEach((p, i) => { parts[i] = `~${p}`; });
    return parts.length > 1 ? `(${parts.join(` ${a} `)})` : parts[0];
  });
  return `${inv ? '~(' : ''}${groups.join(` ${b} `)}${inv ? ')' : ''}`;
}

/** { kind, title, what } for a cell name. Unknown names still get an honest answer. */
export function describe(master, instance = '') {
  const strength = +(master.match(/_(\d+)$/)?.[1] ?? 1);
  const base = master.replace(/_\d+$/, '');
  const push = strength > 1 ? ` Drive strength ${strength}: built wider so it can push a bigger load.` : '';
  const say = (kind, title, what) => ({ kind, title, what: what + (kind === 'filler' ? '' : push) });

  if (/^(sdf|sedf|edf|df)/.test(base)) {
    const extra = [/^s/.test(base) && 'a scan input for factory testing', /^s?edf/.test(base) && 'an enable', /^s?df(r|b)/.test(base) && 'a reset that works without the clock', /^s?df(s|b)/.test(base) && 'a set that works without the clock'].filter(Boolean);
    const edge = /^s?e?df[a-z]n|^s?dfbbn/.test(base) || /df[rsx]tn$/.test(base) ? 'falling' : 'rising';
    return say('flop', 'Flip-flop', `Copies D to Q at each ${edge} clock edge and holds it until the next.${extra.length ? ` It has ${extra.join(' and ')}.` : ''}`);
  }
  if (/^s?dlclk/.test(base)) return say('clock', 'Clock gate', 'Lets the clock through only while its enable is 1, so idle flip-flops use no power.');
  if (/^dl[rx]/.test(base)) return say('flop', 'Latch', 'Follows its input while the gate is open and holds it while closed. If you didn\'t ask for a latch, some path in your code leaves a signal unassigned.');
  if (/^(fill|tap|decap|diode|probe|conb|lpflow_(decap|bleeder)|macro)/.test(base)) {
    if (/^decap|^lpflow_decap/.test(base)) return say('filler', 'Spare capacitor', 'Stores a little charge between power and ground, so the supply doesn\'t dip when many gates switch at once.');
    if (/^tap/.test(base)) return say('filler', 'Tap', 'Ties the silicon underneath to power and ground. Without one every so often, the chip can latch up and burn.');
    if (/^diode/.test(base)) return say('filler', 'Antenna diode', 'Bleeds off charge a long wire collects while it is being etched, before it can punch through a gate.');
    if (/^conb/.test(base)) return say('logic', 'Constant', 'Makes a steady 0 and a steady 1.');
    return say('filler', 'Filler', 'Keeps the row unbroken so the wells and the power rails run through. It has no transistors that do anything.');
  }
  if (/^clkbuf|^clkinv/.test(base) && /^(clkbuf|clkload|delaybuf)_/.test(instance)) return say('clock', 'Clock buffer', 'Copies the clock on to the next buffers or to a group of flip-flops.');
  if (/^clkload/.test(instance)) return say('clock', 'Clock balance', 'Hangs on a clock branch only to make it as slow as its neighbours.');
  if (/^(dly|clkdly)/.test(base)) return say('repair', 'Delay', 'Slow on purpose. The signal arrived too soon after the clock edge, so the tools held it back.');
  if (/^(buf|clkbuf)(?!inv)/.test(base)) {
    if (/^input/.test(instance)) return say('repair', 'Input buffer', 'The first cell a signal from outside meets.');
    if (/^output/.test(instance)) return say('repair', 'Output buffer', 'The last cell before the edge of the chip.');
    return say('repair', 'Buffer', 'Output equals input, but stronger.');
  }
  if (/^(inv|clkinv|bufinv)/.test(base)) return say('logic', 'Inverter', 'Output is the opposite of its input. Two transistors is all it takes.');
  if (/^(ebuf|einv)/.test(base)) return say('logic', 'Tri-state driver', 'Drives its output only while enabled, and lets go otherwise.');
  if (/^mux/.test(base)) return say('logic', 'Mux', `Picks one of ${COUNT[base[3]]} inputs. This is what an if or a ?: often becomes.${/i$/.test(base) ? ' The output comes out inverted.' : ''}`);
  if (/^ha$/.test(base)) return say('logic', 'Half adder', 'Adds two bits: a sum and a carry.');
  if (/^fah?/.test(base)) return say('logic', 'Full adder', 'Adds two bits and a carry in: a sum and a carry out.');
  if (/^maj3/.test(base)) return say('logic', 'Majority', '1 when at least two of its three inputs are 1. That is the carry of an adder.');
  const g = base.match(/^(xnor|xor|nand|nor|and|or)(\d)(b*)$/);
  if (g) return say('logic', g[1].toUpperCase(), plain[g[1]](+g[2]) + (g[3] ? ` ${g[3].length > 1 ? 'Two of them are' : 'One of them is'} inverted on the way in.` : ''));
  const c = compound(base);
  if (c) return say('logic', 'Two gates in one', `Works out ${c} in a single cell, smaller and faster than separate gates.`);
  return say('logic', base, 'A logic cell.');
}
