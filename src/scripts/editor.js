// The code editor on every page where you write code: lessons, practice, capstones, the gym,
// the SystemVerilog and cocotb labs, the board page and the CPU benches. It's CodeMirror 6
// (MIT, bundled with the site) with Chiplore's colours, indentation and error notes.
// docs/editor.md explains the options and how to add a page.
//
// The page ships a plain <textarea> holding the starting code. It keeps its height until
// the script takes over, so nothing jumps, and it still shows the code without JavaScript.
import { EditorState, EditorSelection, StateEffect, StateField, Prec, RangeSet } from '@codemirror/state';
import { EditorView, Decoration, WidgetType, GutterMarker, ViewPlugin, keymap, lineNumbers, lineNumberMarkers, drawSelection, highlightActiveLine, highlightActiveLineGutter, hoverTooltip } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentLess, indentMore, undo } from '@codemirror/commands';
import { bracketMatching, getIndentation, indentOnInput, indentService, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { autocompletion, acceptCompletion, closeBrackets, closeBracketsKeymap, completionStatus, moveCompletionSelection, selectedCompletionIndex, startCompletion } from '@codemirror/autocomplete';
import { search, searchKeymap } from '@codemirror/search';
import { languages, colours } from '../lib/editor/languages.js';
import { indentFor, pairAt } from '../lib/editor/indent.js';
import { completer } from '../lib/editor/complete.js';

const CHECK_AFTER_MS = 600;

// ---- notes: errors and warnings pinned to lines
const setNotes = StateEffect.define();
class NoteWidget extends WidgetType {
  constructor(notes) { super(); this.notes = notes; }
  eq(o) { return JSON.stringify(o.notes) === JSON.stringify(this.notes); }
  toDOM() {
    const box = document.createElement('div');
    box.className = 'ed-notes';
    box.append(...this.notes.map(noteDOM));
    return box;
  }
  ignoreEvent() { return true; }
}
function noteDOM(n) {
  const p = document.createElement('div');
  p.className = `ed-note ${n.severity}`;
  const b = document.createElement('b');
  b.textContent = n.title;
  p.append(b);
  if (n.detail) p.append(` ${n.detail}`);
  return p;
}
class LineMark extends GutterMarker {
  constructor(severity) { super(); this.elementClass = `ed-at-${severity}`; }
  eq(o) { return o.elementClass === this.elementClass; }
}
const lineMarks = { error: new LineMark('error'), warning: new LineMark('warning') };

/** `open` notes are written out under their line; the others wait for the pointer. */
function place(doc, notes) {
  const byLine = new Map();
  for (const n of notes) {
    if (!n.line || n.severity === 'info') continue;
    const l = Math.min(n.line, doc.lines);
    byLine.set(l, [...(byLine.get(l) ?? []), n]);
  }
  const deco = [], gutter = [], spots = [];
  for (const [no, list] of [...byLine].sort((a, b) => a[0] - b[0])) {
    const line = doc.line(no);
    const severity = list.some((n) => n.severity === 'error') ? 'error' : 'warning';
    const from = line.from + /^\s*/.exec(line.text)[0].length;
    if (from < line.to) deco.push(Decoration.mark({ class: `ed-under ${severity}` }).range(from, line.to));
    const open = list.filter((n) => n.open);
    if (open.length) deco.push(Decoration.widget({ widget: new NoteWidget(open), block: true, side: 1 }).range(line.to));
    gutter.push(lineMarks[severity].range(line.from));
    spots.push({ from: line.from, to: line.to, list, told: open.length === list.length });
  }
  return { deco: Decoration.set(deco, true), gutter: RangeSet.of(gutter, true), spots };
}
const notesField = StateField.define({
  create: () => place(EditorState.create({}).doc, []),
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setNotes)) return place(tr.state.doc, e.value);
    if (!tr.docChanged || !v.spots.length) return v;
    return {
      // What was written out is about the code as it ran, so the first edit folds it away.
      deco: v.deco.map(tr.changes).update({ filter: (f, t, d) => !d.spec.widget }),
      gutter: v.gutter.map(tr.changes),
      spots: v.spots.map((s) => ({ ...s, from: tr.changes.mapPos(s.from, -1), to: tr.changes.mapPos(s.to, 1), told: false })),
    };
  },
  provide: (f) => [EditorView.decorations.from(f, (v) => v.deco), lineNumberMarkers.from(f, (v) => v.gutter)],
});
const noteHover = hoverTooltip((view, pos) => {
  const s = view.state.field(notesField).spots.find((x) => x.from <= pos && pos <= x.to && !x.told);
  if (!s) return null;
  return { pos: s.from, end: s.to, above: true, create: () => { const dom = document.createElement('div'); dom.className = 'ed-notes'; dom.append(...s.list.map(noteDOM)); return { dom }; } };
}, { hoverTime: 250 });

// ---- bands: lines lit up from outside, by a signal picked in the waves or the schematic
const setBands = StateEffect.define();
const bandsField = StateField.define({
  create: () => Decoration.none,
  update(v, tr) {
    for (const e of tr.effects) {
      if (e.is(setBands)) return Decoration.set(e.value.filter((l) => l >= 1 && l <= tr.state.doc.lines).sort((a, b) => a - b).map((l) => Decoration.line({ class: 'ed-band' }).range(tr.state.doc.line(l).from)));
    }
    return tr.docChanged ? v.map(tr.changes) : v;
  },
  provide: (f) => EditorView.decorations.from(f),
});

// ---- begin … end: put the cursor on one and the other lights up; red if it has none
const pairs = ViewPlugin.fromClass(class {
  constructor(view) { this.decorations = this.find(view); }
  update(u) { if (u.docChanged || u.selectionSet || u.focusChanged) this.decorations = this.find(u.view); }
  find(view) {
    const { main } = view.state.selection;
    if (!main.empty || !view.hasFocus) return Decoration.none;
    const p = pairAt(view.state.doc.toString(), main.head);
    if (!p) return Decoration.none;
    const mark = Decoration.mark({ class: p.open && p.close ? 'cm-matchingBracket' : 'cm-nonmatchingBracket' });
    return Decoration.set([p.open, p.close].filter(Boolean).map((t) => mark.range(t.from, t.to)), true);
  }
}, { decorations: (v) => v.decorations });

// ---- Tab: take the suggestion, or indent. (Esc, then Tab, still moves on to the next control.)
function tab(view) {
  if (completionStatus(view.state) === 'active') {
    if ((selectedCompletionIndex(view.state) ?? -1) < 0) moveCompletionSelection(true)(view);
    return acceptCompletion(view);
  }
  const { state } = view;
  if (state.selection.ranges.some((r) => !r.empty)) return indentMore(view);
  const unit = state.facet(indentUnit);
  // At the start of a line, go straight to where the line belongs.
  const { main } = state.selection, line = state.doc.lineAt(main.head);
  if (state.selection.ranges.length === 1 && /^\s*$/.test(state.sliceDoc(line.from, main.head))) {
    const want = getIndentation(state, line.from), have = main.head - line.from;
    if (want > have) {
      view.dispatch({ changes: { from: line.from, to: main.head, insert: ' '.repeat(want) }, selection: { anchor: line.from + want }, userEvent: 'input' });
      return true;
    }
  }
  view.dispatch(state.changeByRange((r) => {
    const line = state.doc.lineAt(r.head);
    const col = r.head - line.from;
    // To the next stop, the way a tab key does.
    const add = /^\s*$/.test(line.text.slice(0, col)) ? unit.slice(col % unit.length) : unit;
    return { changes: { from: r.head, insert: add }, range: EditorSelection.cursor(r.head + add.length) };
  }), { userEvent: 'input', scrollIntoView: true });
  return true;
}

const TOUCH_KEYS = { verilog: ['Tab', ';', '<=', '=', '(', ')', '[', ']', '{', '}', "'", ':', '~', '&', '|', '^', '?', '@'], sv: ['Tab', ';', '<=', '=', '(', ')', '[', ']', '{', '}', "'", ':', '$', '#', '|->', '&', '|', '@'], python: ['Tab', ':', '=', '(', ')', '[', ']', '.', '_', '"', '#', '@'], asm: ['Tab', ',', '(', ')', ':', '-', '#', 'x'] };

/**
 * Turn a page's <div data-editor> into an editor.
 * @param {HTMLElement} root  holds a <textarea> with the starting code
 * @param {{
 *   lang?: 'verilog'|'sv'|'python'|'asm', value?: string|null, ports?: any[],
 *   onChange?: (code: string) => void, onRun?: () => void,
 *   check?: (code: string) => Promise<any[]|null>,
 * }} o
 *   value: a saved draft to open instead of the starting code.
 *   onRun: Ctrl/Cmd+Enter. check: called after a pause in typing; returns notes, or null for "can't say yet".
 */
export function mountEditor(root, { lang = 'verilog', value = null, ports = [], onChange, onRun, check } = {}) {
  const ta = root.querySelector('textarea');
  const label = ta.getAttribute('aria-label') ?? 'Code';
  const first = value ?? ta.defaultValue;
  const unit = lang === 'python' ? '    ' : '  ';
  root.querySelector('[data-gutter]')?.remove();
  (root.querySelector('.ed') ?? ta).remove();

  const focusCbs = [], hoverCbs = [], editCbs = [];
  let hovered = 0;
  const hover = (line) => { if (line !== hovered) { hovered = line; hoverCbs.forEach((f) => f(line)); } };

  const extensions = [
    lineNumbers(), highlightActiveLine(), highlightActiveLineGutter(), drawSelection(), history(),
    languages[lang], syntaxHighlighting(colours), indentUnit.of(unit),
    indentService.of((cx, pos) => {
      const line = cx.lineAt(pos, 1);
      const above = cx.state.doc.sliceString(0, line.from).split('\n');
      if (above.at(-1) === '') above.pop();
      return indentFor(above, line.text, lang);
    }),
    indentOnInput(), bracketMatching(), closeBrackets(),
    autocompletion({ override: [completer(lang, ports)], selectOnOpen: false, icons: false, maxRenderedOptions: 40 }),
    search({ top: true }),
    notesField, noteHover, bandsField,
    lang === 'verilog' || lang === 'sv' ? pairs : [],
    Prec.highest(keymap.of([
      { key: 'Mod-Enter', run: () => { if (!onRun) return false; onRun(); return true; } },
      { key: 'Tab', run: tab, shift: indentLess },
      { key: 'F8', run: (v) => { const { spots } = v.state.field(notesField); const h = v.state.doc.lineAt(v.state.selection.main.head).to; const n = spots.find((s) => s.from > h) ?? spots[0]; if (n) goTo(v.state.doc.lineAt(n.from).number); return true; } },
    ])),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap]),
    EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
    EditorView.domEventHandlers({
      focus: () => { focusCbs.splice(0).forEach((f) => f()); },
      pointermove: (e, v) => { if (hoverCbs.length) { const p = v.posAtCoords({ x: e.clientX, y: e.clientY }, false); hover(v.state.doc.lineAt(p).number); } },
      pointerleave: () => hover(0),
    }),
    EditorView.updateListener.of((u) => {
      if (!u.docChanged) return;
      hideToast();
      if (u.transactions.some((tr) => tr.isUserEvent('reset'))) return;
      const code = u.state.doc.toString();
      onChange?.(code);
      editCbs.forEach((f) => f(code));
      if (!check) { if (u.state.field(notesField).spots.length) queueMicrotask(() => note([])); } else later();
    }),
  ];
  const fresh = (doc) => EditorState.create({ doc, extensions });
  const view = new EditorView({ state: fresh(first), parent: root });
  root.classList.add('is-live');

  // ---- checking while you type
  let timer = 0, turn = 0;
  const later = () => {
    clearTimeout(timer);
    const mine = ++turn;
    timer = setTimeout(async () => {
      const code = view.state.doc.toString();
      const found = await check(code).catch(() => null);
      // A run, a reset or more typing since then has the last word.
      if (mine === turn && found && view.dom.isConnected) note(found);
    }, CHECK_AFTER_MS);
  };
  const note = (list) => view.dispatch({ effects: setNotes.of(list) });
  const settle = (list) => { clearTimeout(timer); turn++; note(list); };

  /** Scroll a line and its note into the editor's own view, without moving the page or the cursor. */
  function show(n) {
    const s = view.scrollDOM;
    if (!n?.line || s.scrollHeight <= s.clientHeight + 1) return;
    view.requestMeasure({
      read: () => view.lineBlockAt(view.state.doc.line(Math.min(n.line, view.state.doc.lines)).from),
      write: (b) => { if (b.top < s.scrollTop + 24 || b.bottom > s.scrollTop + s.clientHeight - 24) s.scrollTop = Math.max(0, b.top - s.clientHeight / 3); },
    });
  }

  function goTo(n) {
    const line = view.state.doc.line(Math.max(1, Math.min(n, view.state.doc.lines)));
    view.dispatch({ selection: { anchor: line.from + /^\s*/.exec(line.text)[0].length, head: line.to }, effects: EditorView.scrollIntoView(line.from, { y: 'center' }) });
    view.focus();
  }

  // ---- after a reset: say so, and offer the way back
  let toast = null, toastTimer = 0;
  function hideToast() { clearTimeout(toastTimer); toast?.remove(); toast = null; }
  function showToast() {
    hideToast();
    toast = document.createElement('p');
    toast.className = 'ed-toast';
    toast.setAttribute('role', 'status');
    toast.innerHTML = 'Back to the starting code. <button type="button">Undo</button>';
    toast.querySelector('button').addEventListener('click', () => { undo(view); view.focus(); });
    root.append(toast);
    toastTimer = setTimeout(hideToast, 15000);
  }

  // ---- phones: the keys their keyboards hide
  if (matchMedia('(pointer: coarse)').matches) {
    const bar = document.createElement('div');
    bar.className = 'ed-keys';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Symbols');
    bar.innerHTML = TOUCH_KEYS[lang].map((k) => `<button type="button" tabindex="-1">${k.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</button>`).join('');
    bar.addEventListener('pointerdown', (e) => e.preventDefault());   // keep the keyboard up
    bar.addEventListener('mousedown', (e) => e.preventDefault());
    bar.addEventListener('click', (e) => {
      const k = e.target.closest('button')?.textContent;
      if (!k) return;
      if (k === 'Tab') tab(view); else view.dispatch(view.state.replaceSelection(k), { userEvent: 'input.type', scrollIntoView: true });
      view.focus();
    });
    root.prepend(bar);
  }

  const api = {
    view,
    get value() { return view.state.doc.toString(); },
    /** Open different code. Undo doesn't reach back past this. */
    set value(code) { settle([]); hideToast(); view.setState(fresh(code)); },
    /** Put the starting code back. Undo brings your own code back. */
    reset(code) {
      if (code !== view.state.doc.toString()) {
        view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: code }, userEvent: 'reset' });
        showToast();
      }
      settle([]);
    },
    /** Notes from a run, written out under their lines: [{ line, severity, title, detail }]. */
    setNotes(list) { settle(list.map((n) => ({ open: n.severity === 'error', ...n }))); show(list.find((n) => n.severity === 'error' && n.line)); },
    /** One error. Without words it only marks the line. */
    markLine(line, title = '', detail = '') { settle([{ line, severity: 'error', title: title || 'Stopped here', detail, open: !!title }]); show({ line }); },
    clearMarks() { settle([]); },
    setBands(lines) { view.dispatch({ effects: setBands.of([...new Set(lines)]) }); },
    goTo,
    focus() { view.focus(); },
    /** Once, the first time someone clicks in. */
    onFocus(f) { focusCbs.push(f); },
    onHoverLine(f) { hoverCbs.push(f); },
    onEdit(f) { editCbs.push(f); },
    suggest() { startCompletion(view); },
  };
  root.editor = api;
  return api;
}
