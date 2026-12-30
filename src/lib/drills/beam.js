// Aim the beam: read a timing table, write the sync window, work out a pixel clock, and find out why a picture looks wrong.
import { part, total } from '../explorables/video.js';
import { int, pick, shuffle } from './random.js';

const num = (n) => n.toLocaleString('en-US');
const NAMES = { visible: 'visible', front: 'front porch', sync: 'sync', back: 'back porch' };
/** A made-up mode, so nobody can know it by heart. */
function mode(r) {
  const h = { visible: 8 * int(r, 20, 100), front: 4 * int(r, 2, 10), sync: 8 * int(r, 3, 12), back: 4 * int(r, 5, 20) };
  const v = { visible: 8 * int(r, 15, 75), front: int(r, 1, 9), sync: int(r, 2, 6), back: int(r, 8, 30) };
  return { h, v };
}
/** Where each part starts. */
const starts = (a) => ({ visible: 0, front: a.visible, sync: a.visible + a.front, back: a.visible + a.front + a.sync });

function level(r, want) {
  const m = mode(r), hs = starts(m.h), vs = starts(m.v), at = (a, s, p) => pick(r, [s[p], s[p] + a[p] - 1, s[p] + int(r, 0, a[p] - 1)]);
  const x = at(m.h, hs, want[0]), y = at(m.v, vs, want[1]), hp = part(m.h, x), vp = part(m.v, y);
  return { kind: 'level', m, x, y, hp, vp, want: { hsync: +(hp !== 'sync'), vsync: +(vp !== 'sync'), on: +(hp === 'visible' && vp === 'visible') },
    ask: `The counters say <b>x = ${x}</b> and <b>y = ${y}</b>. What's on the wires? Both syncs rest at 1 and drop to 0 for their pulse. <code>on</code> is 1 inside the picture.`,
    hint: 'Add up the table from the top. x starts at 0, so the front porch begins at exactly the visible number. Do the same for y, by itself.' };
}
const inPart = (h, v) => (r) => level(r, [h, v]);
const anyPart = (r) => level(r, pick(r, [['front', 'visible'], ['back', 'visible'], ['visible', 'sync'], ['sync', 'front'], ['visible', 'back'], ['sync', 'sync']]));

function windows(r) {
  const m = mode(r), across = r() < 0.6, a = across ? m.h : m.v, s = starts(a), n = across ? 'x' : 'y';
  return { kind: 'window', m, n, a, want: [s.sync, s.back], ask: `Write the condition for the <b>${across ? 'hsync' : 'vsync'}</b> pulse: the first value of ${n} inside it, and the first one after it.`,
    hint: `Before the pulse come the visible part and the front porch. Add those two up. The pulse is over ${a.sync} later.` };
}

function clocks(r) {
  const m = mode(r), hz = pick(r, [50, 60, 72, 75]), w = total(m.h), h = total(m.v), want = (w * h * hz) / 1e6;
  return { kind: 'clock', m, hz, w, h, want, ask: `This mode shows <b>${hz} frames</b> a second. How fast is its pixel clock, in MHz? One decimal is enough.`,
    hint: 'Every clock in the frame counts, the dark ones too. First the whole line, then the whole frame, then a second of frames.' };
}

export const FAULTS = [
  { see: 'The picture is steady, but it sits a bit too far to the <b>right</b>. There\'s a black stripe down the left side.', cause: 'hsync comes too early', why: 'The monitor counts from the pulse. An early pulse makes the back porch longer, so the first pixel comes late.', ask: 'What does a monitor measure left and right from?' },
  { see: 'The picture is steady, but the <b>left</b> edge is cut off. There\'s a black stripe down the right side.', cause: 'hsync comes too late', why: 'With a late pulse, the first pixels have already gone by when the monitor starts to draw the line.', ask: 'What does a monitor measure left and right from?' },
  { see: 'The picture is steady, but it sits a few rows too <b>low</b>.', cause: 'vsync comes too early', why: 'vsync does for rows what hsync does for columns. If it\'s early, the first line comes late by comparison.', ask: 'The columns are fine. Which pulse says where the rows start?' },
  { see: 'Everything is in its place, but the whole picture is <b>darker</b> than it should be on an analog monitor.', cause: 'The colour isn\'t 0 during blanking', why: 'The monitor takes what it gets during the back porch as black. Send it a colour there, and everything else looks dark next to it.', ask: 'The position is right, so the pulses are right. What else does a monitor measure in the dark part of a line?' },
  { see: 'The monitor says <b>out of range</b>. hsync and vsync both pulse, and the number of lines is right.', cause: 'A line has the wrong number of clocks', why: 'The monitor times the gap between two hsync pulses. If that doesn\'t fit any mode it knows, it doesn\'t even try.', ask: 'The number of lines is right. What else does it take to make the right mode?' },
  { see: 'The monitor stays dark and says <b>no signal</b>, although your colours are changing.', cause: 'The sync pulses never leave the chip', why: 'Without pulses there\'s nothing to lock on to. A wrong line in the pin file is enough to do it.', ask: 'A monitor looks at two wires before it looks at any colour. Which ones?' },
  { see: 'The picture is there, but the last pixel of every line is missing. The rest of the picture is in its place.', cause: 'on ends one pixel too soon', why: 'The visible part goes from 0 to the width minus 1. With <code>x &lt; 639</code> instead of <code>x &lt; 640</code>, the last pixel goes dark.', ask: 'Nothing moved, so the pulses are fine. Which signal switches pixels on and off?' },
];
function faults(r) {
  const f = pick(r, FAULTS), options = shuffle(r, [f.cause, ...shuffle(r, FAULTS.filter((o) => o !== f).map((o) => o.cause)).slice(0, 3)]);
  return { kind: 'fault', f, options, want: options.indexOf(f.cause), ask: `${f.see} What's the most likely reason?`, hint: f.ask };
}
export const makers = () => [inPart('sync', 'visible'), windows, anyPart, clocks, faults];

/** The rows of the table for a round that has one. */
export const table = (m) => [...['visible', 'front', 'sync', 'back'].map((p) => [NAMES[p], m.h[p], m.v[p]])];

/** @param {any} got  level: { hsync, vsync, on }, each 0, 1 or null. window: [from, to]. clock: a number. fault: the option, or -1. */
export function check(q, got) {
  if (q.kind === 'level') {
    if (Object.values(got).some((v) => v === null)) return { ok: false, blank: true, say: 'Give all three wires a value.' };
    const bad = Object.keys(q.want).filter((k) => got[k] !== q.want[k]);
    if (!bad.length) return { ok: true, bad, say: `Right. x is in the ${NAMES[q.hp]}${q.hp === 'visible' ? ' part' : ''} of the line, and y is in the ${NAMES[q.vp]}${q.vp === 'visible' ? ' part' : ''} of the frame.` };
    if (got.hsync === (q.want.hsync ^ 1) && got.vsync === (q.want.vsync ^ 1)) return { ok: false, bad, say: 'Both syncs are upside down. They\'re 1 most of the time, and 0 only during the pulse.' };
    const k = bad[0], a = k === 'vsync' ? q.m.v : q.m.h, s = starts(a), n = k === 'vsync' ? 'y' : 'x';
    if (k === 'on') return { ok: false, bad, say: q.want.on ? 'Both counters are inside the visible part, so there\'s a pixel here.' : `There's no pixel here. ${q.hp !== 'visible' ? `x is past ${q.m.h.visible - 1}, the last column.` : `x is fine, but y is past ${q.m.v.visible - 1}, the last row.`}` };
    return { ok: false, bad, say: `Look at ${k} again. Its pulse goes from ${n} = ${s.sync} up to and including ${s.back - 1}, and ${n} is ${q[n]}.` };
  }
  if (q.kind === 'window') {
    if (got.some((v) => !Number.isInteger(v) || v < 0)) return { ok: false, blank: true, say: 'Type a whole number in both places.' };
    const [a, b] = q.want;
    if (got[0] === a && got[1] === b) return { ok: true, say: `${q.n} &gt;= ${a} && ${q.n} &lt; ${b} is true for exactly ${b - a} values. Put a ~ in front and you have the wire.` };
    if (got[0] === q.a.visible) return { ok: false, say: `At ${got[0]} the picture ends, and the pulse doesn't start yet. What comes between them?` };
    if (got[0] === a && got[1] === b - 1) return { ok: false, say: 'With a &lt; there, the pulse is one short. The second number is the first value that\'s <b>outside</b>.' };
    if (got[1] <= got[0]) return { ok: false, say: `The second number is a position too, not a length. The pulse lasts ${q.a.sync}, so add that to where it starts.` };
    if (got[0] === a) return { ok: false, say: `It starts in the right place. It should last ${q.a.sync}, and yours lasts ${got[1] - a}.` };
    if (Math.abs(got[0] - a) === 1) return { ok: false, say: `You're off by one. ${q.n} starts at 0, so after ${q.a.visible} + ${q.a.front} values it stands at ${a}.` };
    return { ok: false, say: `The start is off. Add the visible part and the front porch: ${q.a.visible} + ${q.a.front}.` };
  }
  if (q.kind === 'clock') {
    if (!Number.isFinite(got) || got <= 0) return { ok: false, blank: true, say: 'Type a number of megahertz.' };
    const near = (v) => Math.abs(got - v) <= Math.max(0.051, 0.006 * v), seen = (q.m.h.visible * q.m.v.visible * q.hz) / 1e6;
    if (near(q.want)) return { ok: true, say: `${q.w} clocks to a line, ${q.h} lines, ${q.hz} times a second: ${q.want.toFixed(2)} MHz. So one pixel lasts ${(1000 / q.want).toFixed(0)} ns.` };
    if (near(seen)) return { ok: false, say: `That's ${q.m.h.visible} × ${q.m.v.visible} × ${q.hz}, so only the pixels you can see. The clock doesn't stop in the dark part.` };
    if ([1e3, 1e6, 1e-3].some((k) => near(got) && Math.abs(got / k / q.want - 1) < 0.01)) return { ok: false, say: 'The digits are right. Now turn it into megahertz, which is millions a second.' };
    if (near((q.w * q.h) / 1e6)) return { ok: false, say: `That's one frame. There are ${q.hz} of them every second.` };
    return { ok: false, say: `Take it in steps. A line has ${q.m.h.visible} + ${q.m.h.front} + ${q.m.h.sync} + ${q.m.h.back} = ${q.w} clocks. How many lines are there?` };
  }
  if (got < 0) return { ok: false, blank: true, say: 'Pick one first.' };
  return got === q.want ? { ok: true, say: `Yes. ${q.f.why}` } : { ok: false, say: `That would look different. ${q.f.ask}` };
}
