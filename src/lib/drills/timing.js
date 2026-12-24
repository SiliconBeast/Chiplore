// Three paths, one clock: setup slack, hold slack, the fix, and the shortest period. Times are whole tenths of a
// nanosecond in here, so sums stay exact, and only turn into ns when they're shown.
import { int, pick, shuffle } from './random.js';

const MINUS = '−';
/** 3 -> "0.3", -12 -> "−1.2" */
export const ns = (t) => `${t < 0 ? MINUS : ''}${Math.abs(t) / 10}`;
const flop = (r) => ({ tcq: int(r, 2, 4), tsu: int(r, 1, 3) });
const without = (r, lo, hi, no) => { for (;;) { const n = int(r, lo, hi); if (!no.includes(n)) return n; } };

const setup = (r) => {
  const f = flop(r), T = int(r, 5, 12) * 10, slack = without(r, -8, 12, [-1, 0, 1]), logic = T - f.tcq - f.tsu - slack;
  return { kind: 'setup', T, ...f, paths: [{ name: 'logic', t: logic }], want: slack,
    ask: `The clock ticks every <b>${ns(T)} ns</b>. What's the setup slack on this path?`,
    hint: `Data leaves ${ns(f.tcq)} ns after the edge and then needs ${ns(logic)} ns of logic. It has to be there ${ns(f.tsu)} ns <b>before</b> the next edge. Slack is the time left over, and it can be negative.` };
};

const hold = (r) => {
  const tcq = int(r, 1, 3), logic = int(r, 0, 2), slack = without(r, -4, 3, [0]), th = tcq + logic - slack;
  if (th < 1) return hold(r);
  return { kind: 'hold', T: int(r, 5, 12) * 10, tcq, th, paths: [{ name: logic ? 'logic' : 'just a wire', t: logic }], want: slack,
    ask: 'This path is very short. What\'s the hold slack?',
    hint: `Hold is about <b>one</b> edge, not the next one. The new value turns up ${ns(tcq + logic)} ns after it, and the old value had to stay put for ${ns(th)} ns. Which comes first, and by how much?` };
};

const repair = (r) => {
  const tcq = int(r, 1, 2), short = int(r, 2, 3), logic = int(r, 0, 1), th = tcq + logic + short, T = int(r, 5, 12) * 10;
  const options = shuffle(r, [
    { say: `Run the clock at half the speed`, why: `Look at the hold check: ${ns(tcq)} + ${ns(logic)} against ${ns(th)}. There's no clock period in it, so the chip would fail just the same, only slower.` },
    { say: `Put a buffer that takes ${ns(short + 1)} ns on the path`, ok: true },
    { say: `Put a buffer that takes ${ns(short - 1)} ns on the path`, why: `Right idea, but it's short by ${ns(short)} ns and that only buys back ${ns(short - 1)}.` },
    { say: 'Swap in faster gates', why: 'The data already gets there too early. Faster gates bring it in even earlier.' },
  ]);
  return { kind: 'repair', T, tcq, th, paths: [{ name: logic ? 'logic' : 'just a wire', t: logic }], short, options, want: options.findIndex((o) => o.ok),
    ask: `This path breaks hold by <b>${ns(short)} ns</b>. What fixes it?`,
    hint: 'The new value gets there before the old one has been safely stored. So what you want is for it to arrive later.' };
};

const BLOCKS = [['adder', 'compare', 'mux'], ['shift', 'adder', 'parity'], ['multiply', 'mux', 'compare'], ['decode', 'adder', 'mux']];
const period = (r) => {
  const f = flop(r), T = int(r, 4, 10) * 10, slow = T - f.tcq - f.tsu;
  const rest = [without(r, 12, slow - 4, []), without(r, 8, slow - 9, [])];
  const names = pick(r, BLOCKS), times = shuffle(r, [slow, ...rest]);
  return { kind: 'period', ...f, paths: names.map((name, i) => ({ name, t: times[i] })), want: T,
    ask: 'Three paths, one clock. What\'s the <b>shortest period</b> that works for all of them?',
    hint: 'All three share the clock, so the slowest one decides. Don\'t forget what the flip-flops take at each end.' };
};

export const makers = () => [setup, hold, repair, period];

/** "−0.4 ns", "-0,4" -> -4. NaN when it isn't a number. */
export const parse = (text) => {
  const t = text.trim().toLowerCase().replace(/\s*ns$/, '').replace(/^[−–]\s*/, '-').replace(',', '.');
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) ? Math.round(Number(t) * 1000) / 100 : NaN;
};

/** @param {number} got  tenths of a nanosecond, or which option */
export function check(q, got) {
  if (q.kind === 'repair') {
    if (got == null || got < 0) return { ok: false, blank: true, say: 'Pick one first.' };
    const o = q.options[got];
    return o.ok ? { ok: true, say: `Now it arrives after ${ns(q.tcq + q.paths[0].t + q.short + 1)} ns, and hold only needs ${ns(q.th)}. Place and route tools do this on their own, sometimes thousands of times in one chip.` } : { ok: false, say: o.why };
  }
  if (Number.isNaN(got)) return { ok: false, blank: true, say: 'Type a number of nanoseconds. Negative is allowed.' };
  if (got === q.want) return { ok: true, say: RIGHT[q.kind](q) };
  return { ok: false, say: SLIP[q.kind](q, got) ?? 'Not that. Write the times down in the order they happen and try again.' };
}

const RIGHT = {
  setup: (q) => `${ns(q.T)} − ${ns(q.tcq)} − ${ns(q.paths[0].t)} − ${ns(q.tsu)} = <b>${ns(q.want)} ns</b>. ${q.want < 0 ? 'The data is late, so this path fails at this clock.' : 'The data is there with time to spare.'}`,
  hold: (q) => `${ns(q.tcq)} + ${ns(q.paths[0].t)} − ${ns(q.th)} = <b>${ns(q.want)} ns</b>. ${q.want < 0 ? 'The new value gets there too soon and tramples the old one.' : 'The old value is safely stored before the new one shows up.'}`,
  period: (q) => { const s = Math.max(...q.paths.map((p) => p.t)); return `${ns(q.tcq)} + ${ns(s)} + ${ns(q.tsu)} = <b>${ns(q.want)} ns</b>, which is ${Math.round(10000 / q.want)} MHz. The other two paths are done early and wait.`; },
};
const SLIP = {
  setup(q, got) {
    const [{ t }] = q.paths, { T, tcq, tsu, want } = q;
    if (got === -want) return `Right size, wrong sign. ${want < 0 ? 'The data is late, so the slack is negative.' : 'The data is early, so the slack is positive.'}`;
    if (got === T - tcq - t) return 'That\'s how early the data is for the edge itself. The flip-flop wants it there a setup time before that.';
    if (got === T - tsu - t) return 'The data doesn\'t set off right at the edge. It leaves the first flip-flop one clock-to-Q later.';
    if (got === T - t) return 'That\'s the clock minus the logic. The flip-flops at each end take their share too.';
    if (got === tcq + t + tsu || got === tcq + t) return 'That\'s how long the trip takes. Slack is what\'s left of the clock period after it.';
    if (got === T - tcq - t + tsu) return 'Setup time goes the other way. It takes time away from the path.';
    return `The trip takes ${ns(tcq)} + ${ns(t)} ns and has to end ${ns(tsu)} ns before the edge at ${ns(T)}. What's left?`;
  },
  hold(q, got) {
    const [{ t }] = q.paths, { T, tcq, th, want } = q;
    if (got === -want) return `Right size, wrong sign. ${want < 0 ? 'The new value is too early, so the slack is negative.' : 'The new value comes after the hold time is over, so the slack is positive.'}`;
    if (got === T - tcq - t || got === T - tcq - t - th || got === T - th) return 'The clock period isn\'t part of this one. Both things happen just after the same edge.';
    if (t && got === tcq - th) return 'You left out the logic. It\'s short, but it does hold the new value up a little.';
    if (got === t - th) return 'The first flip-flop\'s clock-to-Q counts too. It helps here.';
    if (got === tcq + t) return 'That\'s when the new value arrives. Now compare it with how long the old one had to stay.';
    return `The new value arrives ${ns(tcq + t)} ns after the edge. The old one had to stay for ${ns(th)} ns. Take one from the other.`;
  },
  period(q, got) {
    const ts = q.paths.map((p) => p.t), s = Math.max(...ts), { tcq, tsu } = q, over = tcq + tsu;
    if (got === s) return 'That\'s the slowest logic on its own. Add what the flip-flops take at each end.';
    if (got === s + tcq || got === s + tsu) return `You've left out the ${got === s + tcq ? 'setup time at the far end' : 'clock-to-Q at the start'}.`;
    if (ts.some((t) => got === t || got === t + over)) return 'That works for one path, but a slower one is still on its way when the edge comes.';
    if (got === ts.reduce((a, b) => a + b) || got === ts.reduce((a, b) => a + b) + over) return 'You added all three together. They run side by side, at the same time.';
    if (got > q.want) return 'That clock works, but it\'s slower than it needs to be.';
    return `Too fast. The slowest logic takes ${ns(s)} ns by itself.`;
  },
};
