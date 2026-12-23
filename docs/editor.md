# The code editor

Every place you write code uses one editor: lessons, practice, capstones, the debugging gym, the SystemVerilog and cocotb labs, the Lab's chips, the board page and the CPU benches. It's [CodeMirror 6](https://codemirror.net) (MIT, bundled with the site, about 390 KB before compression) with Chiplore's colours, indentation and error notes on top.

| file | what it does |
|---|---|
| `src/scripts/editor.js` | `mountEditor`: puts it together, error notes, reset with undo, the symbol row on phones |
| `src/lib/editor/indent.js` | how far to indent a line, and which `end` closes which `begin`. No editor in it, so it's tested in Node |
| `src/lib/editor/languages.js` | colouring for Verilog, SystemVerilog, Python and RISC-V assembly |
| `src/lib/editor/complete.js` | suggestions: the problem's ports, names in the file, the language's words, common blocks |
| `src/scripts/highlight.js` | the same colours as HTML, for read-only code |
| `src/scripts/live-check.js` | checks Verilog after a pause in typing |
| `src/scripts/workbench.js` | the bar between editor and results on problem pages |

## Adding it to a page

Ship a textarea with the starting code. It holds the space until the script takes over.

```html
<div class="editor" data-editor><textarea aria-label="Verilog code">module ...</textarea></div>
```

```js
const ed = mountEditor(root.querySelector('[data-editor]'), {
  lang: 'verilog',                      // or 'sv', 'python', 'asm'
  value: loadDraft(id),                 // a saved draft, or null for the starting code
  ports: P.ports,                       // suggested first, with their descriptions
  onChange: (code) => saveDraft(id, code),
  onRun: run,                           // Ctrl/Cmd+Enter
  check: verilogCheck({ top: P.top }),  // optional: errors while you type
});
ed.setNotes(result.notes);              // [{ line, severity, title, detail }], written under their lines
ed.reset(starter);                      // undoable. `ed.value = code` opens new code and isn't
```

In a lesson, `lessonDraft(key, startingCode)` from `practice-store.js` gives you the draft. It's dropped when the lesson's own code changes.

## Rules

- **Enter is a new line.** It only takes a suggestion if you've moved into the list with the arrow keys. Tab takes one.
- **Tab must not trap the keyboard.** Esc, then Tab, leaves the editor.
- **Reset is never the end of someone's work.** It can be undone, and the draft comes back with it.
- **A pause in typing never starts the Yosys download.** Until Yosys is loaded, live checks are only our own quick ones (`lint` in `src/lib/judge/explain.js`).
- **Live checks underline; a run explains.** Words under a line would push the code around while you type, so they appear after a run and fold away at the first edit. The underline stays, and pointing at it shows the message.
- On problem pages at least 1001 px wide and 560 px tall, the statement, editor and results each scroll on their own and all stay on screen. Put `bench-page` on the grid and `split-col` on the column, then call `mountSplit(column, results)`. Smaller screens get one long page, and a run scrolls to the results.

In browser tests use `setCode` and `getCode` from `e2e/helpers.js`: the editor only draws the lines you can see, so reading the page's text isn't enough.
