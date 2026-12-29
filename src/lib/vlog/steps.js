// The step-through view's script: the kernel's story (kernel.js, tell()) cut into steps a person
// can follow, each with one sentence and the state of everything after it. No DOM in here.

/** A value the way you'd write it in Verilog. */
export function spell(v, name = '') {
  const w = v.length;
  if (w === 1) return v;
  if (/[xz]/.test(v)) return /^x+$/.test(v) ? 'all x' : /^z+$/.test(v) ? 'all z' : `${w}'b${v}`;
  if (w === 32) return BigInt.asIntN(32, BigInt(`0b${v}`)).toString();
  return w <= 4 ? `${w}'b${v}` : `${w}'h${BigInt(`0b${v}`).toString(16).padStart(Math.ceil(w / 4), '0')}`;
}

/** w bits of a recorded value, from its two planes. */
function bits(a, b, off, w) {
  if (typeof a === 'number') return String(a);
  let s = '';
  for (let i = off + w - 1; i >= off; i--) { const k = BigInt(i), p = (a >> k) & 1n, q = (b >> k) & 1n; s += q ? (p ? 'x' : 'z') : p ? '1' : '0'; }
  return s;
}

/**
 * @param r what runVerilog() gave back, with record on
 * @param {{ time?: (t: number) => string, signals?: any[] }} o  signals: the ones on show
 * @returns steps: [{ t, block, line, say, tone, blocks: [{ line, state, note }], values: [string], changed: Set, printed }]
 */
export function toSteps(r, { time = (t) => `${t} ns`, signals = r.signals } = {}) {
  const steps = [];
  const blocks = r.blocks.map((b) => ({ line: b.line, state: 'ready', note: 'hasn\'t started' }));
  const values = signals.map((s) => s.at[0]?.[1] ?? 'x'); // corrected below, from the story
  for (let i = 0; i < signals.length; i++) values[i] = (signals[i].kind === 'net' ? 'z' : 'x').repeat(signals[i].width);
  let printed = 0, cur = null, changed = new Set(), landed = null, t = 0;
  const name = (p) => `Block ${p + 1}`;

  const close = () => {
    if (!cur) return;
    const c = cur;
    cur = null;
    if (c.kind === 'start') c.say = 'Before anything runs, variables that were given a starting value get it.';
    if (c.kind === 'wires') {
      const list = [...changed].map((i) => `${signals[i].short} is ${spell(values[i])}`);
      if (!list.length) return;
      c.say = `The wires follow: ${list.slice(0, 3).join(', ')}${list.length > 3 ? ' and so on' : ''}.`;
    }
    if (c.kind === 'run') c.say = `${name(c.block)}, line ${c.line}${c.does.length ? `: ${c.does.join(', and ')}.` : ' decides where to go next.'}`;
    steps.push({ t, block: c.block ?? null, line: c.line ?? null, kind: c.kind, say: c.say, tone: c.tone ?? null, blocks: blocks.map((b) => ({ ...b })), values: [...values], changed, printed });
    changed = new Set();
  };
  const open = (kind, more) => { close(); cur = { kind, does: [], ...more }; return cur; };

  if (blocks.length) steps.push({ t: 0, block: null, line: null, kind: 'begin', tone: null, blocks: blocks.map((b) => ({ ...b })), values: [...values], changed: new Set(), printed: 0,
    say: blocks.length === 1 ? 'Time zero. There\'s one block, and it\'s ready to start.' : `Time zero. All ${blocks.length} blocks are ready to start, and the simulator can only run one at a time.` });
  for (const e of r.story ?? []) {
    const p = e.p;
    const known = p !== undefined && blocks[p];
    switch (e.k) {
      case 'time':
        open('time', { say: `Everybody is waiting now. Time jumps straight to ${time(e.t)}.` });
        t = e.t;
        break;
      case 'run':
        if (p === undefined) { if (cur?.kind !== 'start') open('start'); break; }
        if (!known) break;
        close();
        for (const b of blocks) if (b.state === 'run') { b.state = 'ready'; b.note = 'ready to go on'; }
        open('run', { block: p, line: e.line });
        blocks[p] = { line: e.line, state: 'run', note: 'running' };
        break;
      case 'set': if (cur?.kind === 'run') cur.does.push(`${e.to} becomes ${spell(e.v)}`); break;
      case 'queue': if (cur?.kind === 'run') { cur.does.push(`${spell(e.v)} is worked out for ${e.to}, and put in the queue. ${e.to} hasn't changed yet`); cur.tone = 'queue'; } break;
      case 'say':
        printed++;
        if (cur?.kind === 'run') cur.does.push('a line is printed'); else open('print', { say: '$monitor saw something change and prints a line.' });
        break;
      case 'wait': {
        if (!known) break;
        const at = e.line ?? blocks[p].line;
        const merge = cur?.kind === 'run' && cur.block === p && !cur.does.length;
        if (!merge) close();
        const until = e.until !== undefined && e.until > e.t;
        blocks[p] = { line: at, state: until ? 'delay' : 'wait', until: until ? e.until : undefined, note: until ? `asleep until ${time(e.until)}` : e.on === 'join' ? 'waiting for its branches' : e.on ? `waiting for ${e.on}` : 'letting the others go first' };
        const say = `${name(p)} stops at line ${at}, ${blocks[p].note}.`;
        if (merge) { cur.kind = 'stop'; cur.say = say; cur.line = at; } else open('stop', { block: p, line: at, say });
        break;
      }
      case 'done':
        if (!known) break;
        open('stop', { block: p, line: blocks[p].line, say: `${name(p)} reached its end. An initial block runs once, so it's finished for good.` });
        blocks[p] = { ...blocks[p], state: 'done', note: 'finished' };
        break;
      case 'region': landed = open('land', { say: '', tone: 'queue' }); landed.list = []; break;
      case 'apply': if (landed && cur === landed) { landed.list.push(`${e.to} is ${spell(e.v)}`); landed.say = `Every block has stopped, so the queued <= values land together: ${landed.list.slice(0, 4).join(', ')}.`; } break;
      case 'sig': {
        if (p === undefined && cur?.kind !== 'land' && cur?.kind !== 'start' && cur?.kind !== 'wires') open('wires');
        signals.forEach((s, i) => {
          if (s.tag !== e.tag) return;
          const v = bits(e.a, e.b, s.off, s.width);
          if (v !== values[i]) { values[i] = v; changed.add(i); }
        });
        break;
      }
      default:
    }
  }
  close();
  if (steps.length && !r.story.full) {
    const last = steps.at(-1), end = { finish: '$finish ends the run.', limit: 'That\'s as far as this run goes.', idle: 'Nobody has anything left to do, so the run is over.' }[r.stopped];
    steps.push({ ...last, kind: 'end', block: null, say: r.error ? `The run stopped: ${r.error.message}` : end, changed: new Set(), tone: null });
  }
  return steps;
}
