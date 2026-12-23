// One clock of a wide CPU in words. Takes runWide()'s result and a clock number.
const COUNT = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const count = (n) => COUNT[n] ?? String(n);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

export function narrateWide(run, at, { order = 'in', slow = false } = {}) {
  const name = (i) => `${i.d.name ?? 'instruction'}${i.rd ? ` x${i.rd}` : ''}`, out = [], insts = run.insts;
  const went = insts.filter((i) => i.x === at);
  const stuck = insts.find((i) => i.missed && i.x < at && i.ready > at + 1);
  if (order === 'in' && slow && stuck) return `The ${name(stuck)} missed the cache. Everything stands still until its line is here, ${stuck.ready - at - 1} more ${stuck.ready - at - 1 === 1 ? 'clock' : 'clocks'}.`;
  if (went.length > 1) out.push(`${cap(count(went.length))} start together: ${list(went.map(name))}.`);
  else if (went.length) out.push(`The ${name(went[0])} starts${insts.some((i) => i.id < went[0].id && i.x > at) ? ', ahead of its turn' : went[0].missed ? ', and misses the cache' : ''}.`);
  // One reason is enough. A clash of names is the interesting one, then whoever is oldest.
  const waits = insts.map((i) => ({ i, w: i.wait.find((k) => k.t === at) })).filter(({ w }) => w && w.for !== 'slot');
  const one = waits.find(({ w }) => w.for === 'readers' || w.for === 'writer') ?? waits[0];
  if (one) {
    const { i, w } = one;
    const p = w.on === undefined ? null : insts[w.on], me = `The ${name(i)}`;
    const reg = p && w.for === 'value' ? p.rd : i.rd;
    out.push({
      value: () => (p.missed && p.x < at ? `${me} needs x${reg}, and the ${name(p)} is still waiting for memory.` : `${me} needs x${reg} from the ${name(p)}, so it has to wait.`),
      readers: () => `${me} has its operands, but it would overwrite x${reg} before the ${name(p)} has read the old one.`,
      writer: () => `${me} has its operands, but the ${name(p)} has to write x${reg} first, or the wrong value would stay.`,
      store: () => `${me} can’t go before the ${name(p)}. It might be about to write to the same address.`,
      memory: () => `${me} would be the second load or store of this clock, and there’s one way into memory.`,
      jump: () => `${me} would be the second jump of this clock, and only one can go.`,
      flights: () => `${me} misses the cache, and four lines are on their way already.`,
    }[w.for]());
  }
  const lost = insts.find((i) => i.wrong && i.x >= 0 && i.x < at && insts[i.id + 1]?.x > at);
  if (lost && !went.length && !out.length) out.push(`The ${name(lost)} jumped and nobody expected it. What was fetched behind it is gone, and the right instructions are on their way.`);
  const early = insts.filter((i) => i.x >= 0 && i.x < at && i.ready <= at && i.r > at && i.r > i.x + 2), head = insts.find((i) => i.r >= at);
  if (order === 'out' && early.length > 1 && head && !early.includes(head)) out.push(`${cap(count(early.length))} are done and can’t finish yet, because the ${name(head)} is ahead of them.`);
  if (!out.length) out.push(at === 0 ? 'The first instructions are fetched.' : at === 1 ? 'They’re decoded, and more come in behind them.' : 'Nothing starts on this clock. What’s in flight carries on.');
  return out.join(' ');
}
