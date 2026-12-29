# Testing

Three layers, cheapest first. CI runs all three on every pull request (`.github/workflows/ci.yml`); the deploy to GitHub Pages (`.github/workflows/deploy.yml`) runs the first two before it publishes.

```bash
npm test             # 1. unit tests, Node only, 2-3 min
npm run build        #    (the build itself is a test: every lesson's Verilog must compile)
npm run test:links   # 2. every internal link, asset and #fragment in dist/ exists
npm run test:e2e     # 3. Playwright walks the built site in Chromium, 12-16 min on GitHub
npm run test:all     #    all of the above, in order
```

## 1. Unit tests: `tests/`

`node --test`, no browser. They cover the parts with rules a student can't see:

| file | what it guards |
|---|---|
| `tests/sim/engine.test.js` | the netlist simulator: 0/1/X, flops, memories, timed inputs, sampling |
| `tests/sim/views.test.js` | waves, schematic and code ↔ net linking |
| `tests/judge/problems.test.js` | every problem: reference builds and passes, starter builds and fails |
| `tests/judge/truth.test.js` | the interview set's references against independent JavaScript models: queues, division, an SPI peripheral, bytes across two clocks |
| `tests/judge/mistakes.test.js` | common wrong answers get the right diagnosis ("one clock late", ...) |
| `tests/judge/units.test.js` | stimulus, compare, friendly Yosys messages |
| `tests/editor/indent.test.js` | the code editor's indentation on Verilog, SystemVerilog and Python, against our own reference designs, and matching `begin` with `end` |
| `tests/gym/fix.test.js` | debugging gym, find the bug: the broken version builds and fails, the working one passes, the first wrong value can be found in the watched signals |
| `tests/gym/hunt.test.js` | debugging gym, write the test: our testbench is quiet on the working design and catches every broken copy on several seeds, the starter doesn't, Verilator accepts both |
| `tests/formal/problems.test.js` | every proof problem: the starter compiles and isn't solved, our answer passes, quickly |
| `tests/formal/engine.test.js` | the proof engine: solver and state explorer agree on random machines and on the problems, counterexamples break the rule in our simulator, the lesson designs do what the text says, friendly messages |
| `tests/daily/` | the daily bug: every bug shows, both wrong fixes fail, the broken line is where things first go wrong; the calendar; days, streaks and the shared text |
| `tests/mastery.test.js` | signal lock: levels, drift, review schedule |
| `tests/drills/drills.test.js` | the no-code exercises: 300 deals of every round, where the right answer passes, the usual wrong ones fail with a reply that fits, and an empty one isn't a try |
| `tests/drills/messages.test.js` | the tool messages in "Who said that?" and "Write the pin file" are still what Yosys, nextpnr and icepack print |
| `tests/courses.test.js` | course data: every digital logic skill has an exercise that can earn it, every skill a problem, lesson or capstone records belongs to a course, courses share a skill name only on purpose, roadmap units are real skills or marked as planned, project links lead somewhere, every lesson file is on a course page, the "3 lessons · 2 planned" labels count right |
| `tests/place.test.js` | the bookmark: what finishes a page, what a course offers next |
| `tests/sv/semantics.test.js` | the SV teaching simulator: pre-edge reads, virtual dispatch, mailboxes, fork, uniform randomize and solve-before odds, SVA attempts, coverage bins |
| `tests/sv/labs.test.js` | every SV lab: starter misses its goal, solution meets it on several seeds, Verilator (WASM) accepts both |
| `tests/sv/designs.test.js` | every SV lab design's JS model matches its Verilog (Yosys + netlist sim) over 400 random cycles |
| `tests/explorables/digital.test.js` | the models behind the digital-logic figures: CMOS switch networks, exact Karnaugh minimisation, latches, shift and count, the mux, reading a byte |
| `tests/lesson-code.test.js` | Verilog inside lessons keeps its indentation (MDX strips two spaces) |
| `tests/figures3d/climb.test.js` | the roadmaps climb: every stage has a model and a picture, steps never overlap, wires land on them, what's up next |
| `tests/riscv/` | the RISC-V assembler against GNU `as`, the model against the reference CPU, the pipeline model against the pipelined one, the cache model against the cache, the chip with interrupts against its model, compiled C and the official RISC-V tests, the wide and out-of-order timing model, the clock counts in the lessons, the hex words in the stage files, and the board programs |
| `tests/dive/rig.test.js` | the home page dive: every level at true scale inside its parent, no jump when passing a level, scroll and zoom convert both ways, edges on wires |
| `tests/electron/electron.test.js` | Follow the electron: the gate-level CPU matches the pipeline model on every program, the adder is right, no gates overlap, every wire reaches its pins, time runs both ways, the tour never rewinds, gates you drive yourself still add |
| `tests/figures3d/` | the math under the 3D lesson figures: the Karnaugh map's edges meet when it rolls up, transistor thresholds, the inverter's rectangles |
| `tests/chip/` | "Your chip": every design has a place that overlaps nothing, every region reaches a pin, shared links survive a round trip and hostile names |
| `tests/bench/` | the Lab's bench: the example boards do what they say, a shared clock edge is fair, copper never shorts two nets or runs under a part, links survive the trip and hostile ones are taken apart |
| `tests/art.test.js` | every course icon is drawn at the right size, and courses only use icons that exist |
| `tests/placement.test.js` | starting quiz: placement rules, and every route unit has a lesson and two well-formed questions |
| `tests/capstones/` | every capstone stage builds on the earlier references, classic mistakes are caught, references match their statements, the benches report what the design did, and every board version works in the simulator |
| `tests/offline/manifest.test.js` | what the service worker precaches, which engine each file belongs to, and that a lesson edit leaves the engine caches alone |

Run one problem's tests with `PROBLEM=sync-fifo npm test`.

## 2. Link check: `scripts/check-links.mjs`

Reads every HTML file in `dist/` and fails on any `href`/`src` that points inside `/Chiplore/` with no file behind it, a directory link without its trailing slash, or a `#fragment` with no matching `id` (tabbed pages may use `data-role` instead). External links are not fetched.

It also fails on a page that search engines couldn't find or tell apart: nothing links to it, it has no canonical link or isn't in the sitemap, or its title or description is another page's too. See [findability.md](findability.md).

## 3. Browser tests: `e2e/`

`@playwright/test` against `astro preview` of `dist/` (so build first). Every test uses the `page` from `e2e/helpers.js`, which fails the test on anything a student would hit as broken: an uncaught exception, a console error, a 4xx/5xx from the site, or **any request that leaves the site** (the brief promises no third-party calls; this is how the KiCanvas Google Fonts call was caught). The Surfer 404 is allowed, since Surfer is only fetched in CI and deploy.

| file | what a student does |
|---|---|
| `pages.spec.js` | opens every page in `dist/`, scrolls through it; the 404 page; course counts come from the data; formulas are drawn once; pages work when the browser refuses to store anything |
| `place.spec.js` | stops partway through a lesson, finishes it, solves a practice: the home page and course page offer the right next step, and the course page ticks what's finished |
| `mobile.spec.js` | every page at 320 px wide: nothing scrolls sideways (wide code, waves and tables scroll in their own box) and no text runs out of its column; the menu shows where you are; a wide figure scrolls from the keyboard |
| `roadmaps.spec.js` | the climb in 3D and flat, unit links, project links, the way to interview problems |
| `digital-logic.spec.js` | edits a lesson's Verilog and runs real Yosys; breaks it and gets the error on the right line; draws the waveform; negates a byte, flips a NAND, a Karnaugh map, a mux, a pair of latches and four flip-flops |
| `editor.spec.js` | types Verilog and lets the editor indent it, gets an error under its line, undoes a reset, comes back to saved code, resizes the results, leaves with the keyboard |
| `practice.spec.js` | one problem per track: starter fails, reference passes, shows as solved; syntax errors in plain words; the bank lists every problem and filters by topic and level; arrow keys in the result tabs |
| `drills.spec.js` | every no-code exercise from start to finish, on a laptop and on a 320 px phone; an empty answer, a wrong one, the keyboard, going again; Blinky reaches the board page on a slow clock |
| `gym.spec.js` | traces a wrong value to its source, fixes it and sees it marked solved; a two-clock and a serial problem; a fix that doesn't build; a testbench that is too weak, too loud, broken, then right; no answers in the search index |
| `prove.spec.js` | proves a design wrong, reads the waves and the map, fixes it; writes rules that catch broken copies; walks a state machine; the free bench in all three modes; random tests against the whole map in a lesson |
| `daily.spec.js` | the daily bug: a win, a loss, sharing, older days, midnight, keyboard only, a phone, the 3D reel |
| `tracks.spec.js` | cocotb in Pyodide (pass, then a failing test), every explorable control, the synthesis bench, the KiCad viewer, ngspice, the AVR |
| `capstones.spec.js` | every capstone stage: starter fails, reference passes, payoff opens; the monitor plays live, the sprite moves, the receiver slider, the terminal answers, synthesis counts cells; each newer bench gets driven once, and a finished capstone goes to the board page |
| `chip.spec.js` | "Your chip": bare silicon points at a first problem; solving it puts a block on the die; a full region says so; the poster downloads with the name on it; a shared link opens as somebody else's chip; all of it in 3D |
| `lab.spec.js` | the Lab's bench: press, flip and turn parts; drag one from the tray and wire it; rewrite a chip and run it with real Yosys; undo, share and come back; all of it from the keyboard; a phone; the 3D view; a computer that draws slowly |
| `mastery.spec.js` | solving a problem stores the skill and puts it in review; a fresh browser has nothing to review; counters move; a review passed when due earns Verified; a skill with no cards goes back to its own exercise; clearing progress clears all of it |
| `sv.spec.js` | each SV lab: starter says "Not yet", solution passes, Verilator checked it; a syntax error comes from Verilator; the constraint and assertion explorables respond |
| `cpu.spec.js` | the CPU bench steps, plays, takes the learner's own program and stops a wrong CPU at the right clock; the instruction and clock figures respond; forwarding on and off, a load that waits, the learner's five stages and finished pipeline, the branch guesses, rows against columns, two ways, write-back, and the learner's cache; the handshake and bus figures, a handler that leaves a mess, and the learner's interruptible CPU and chip; compiled C, the stack, byte lanes, the Mandelbrot run, and the official tests on the learner's CPU; two instructions per clock, renaming, and overtaking a slow load |
| `placement.spec.js` | the starting quiz: a beginner skips to lesson one; clearing units places you further in and marks skills; starting high steps back down; the home page remembers |
| `search.spec.js` | opens search with / and Cmd-K (even from a code editor), finds lessons, problems and `always_ff`, filters by kind, puts a page typed by name first, keeps hints and solutions out of the index, loads nothing until asked (see docs/search.md) |
| `offline.spec.js` | after one visit, unvisited lessons open with the network cut; Yosys runs offline after its first run; *Save every simulator* on `/offline/`, then cocotb, Verilator (an SV lab), synthesis, ngspice, the AVR and KiCanvas all run offline; a new deploy waits for Reload and keeps every saved cache |
| `board.spec.js` | the board page builds both FPGA boards with the shipped engines, the loader tab comes up cross-origin isolated, a bad pin map is refused, a chip from the Lab's bench hands its code over |

The service worker is blocked in every spec except `offline.spec.js` and `board.spec.js` (the loader tab needs its own worker for cross-origin isolation) (`serviceWorkers: 'block'` in `playwright.config.js`), so the other tests see the network exactly as before. The offline spec cuts the network with `context.setOffline(true)` and checks that a fetch of an unsaved file really fails, so a pass means the worker answered. Its deploy test runs a tiny server for `dist/` on a spare port and changes the bytes of `sw.js`, which is what a real deploy does.

Useful while working:

```bash
npx playwright test e2e/practice.spec.js        # one file
npx playwright test -g "judges fsm"             # by name
npx playwright test --project=phone             # only the phone sweep
npx playwright test --trace on                  # record a trace to debug a failure
```

On a CI failure, the run uploads `playwright-report/` and `test-results/` as an artifact.

### Adding a test for a new lesson or bench

- A new page is covered by `pages.spec.js` and `mobile.spec.js` automatically.
- A new interactive part gets one test in the spec for its track: do the thing a student would do, then assert on the visible result (a status line, a verdict, a count), not on internals.
- A test that draws in 3D (`?3d=on`) draws in software: up to a second a frame on GitHub's slower machines, and pages move at most 0.1 s per frame. Keep such tests in one file, run them one at a time (`mode: 'default'`, see `electron.spec.js`) and give their waits minutes, not seconds.
- If the part loads an engine, wait on its status text with a generous timeout (`{ timeout: 60_000 }`); engines load lazily on first Run.
- A new problem needs nothing here: `tests/judge/problems.test.js` checks its reference and starter, and the bank test checks it's listed.

## Phones

`src/scripts/reach.js` runs on every page (from `Base.astro`) and does three things, so a new page gets them for free:

- **A box that scrolls sideways fades out on the side with more to see.** Phones draw no scrollbar, so a cut-off table looks finished otherwise. The script sets `data-more`; the fade is in `global.css`.
- **A box that scrolls can be scrolled from the keyboard.** If nothing inside takes focus, the box does.
- **Arrow keys, Home and End move between tabs** in anything with `role="tablist"`.

A drawing whose labels get too small on a phone goes inside `<div class="wide-fig">`. It then stays at least 560 px wide and scrolls in its own box. A row of tabs (`.tabs`) stays one row and scrolls.

320 px is the narrowest screen we check. It's also what a laptop shows at 400% zoom, which is why accessibility rules use it.

## What the first full walk-through found (December 2026)

Fixed in the same pull request that added these tests, each now guarded by one of them:

- Four pages scrolled sideways on phones: home (roadmap rows), courses (status column), firmware (register table), metastability (a long source URL).
- The courses page and README still said only digital logic was open; seven courses are. The page now counts from `src/data/courses.js`.
- The Lab said "4 checks still failing" when the code didn't build at all; it now says nothing ran and shows the first error.
- Review titled a list of skills that weren't due yet "Up for review".
- The vendored KiCanvas loaded Google Fonts, and its icon template requested a `$$:0:$$` URL (404). Both patched; fonts are self-hosted (see `public/vendor/kicanvas/VERSION.md`). Its purple chrome now uses the site palette. Its board drawing used Witch Hazel colours on a black ground; now it uses `chiplore-theme.js` (docs/tracks.md). `e2e/tracks.spec.js` screenshots the viewer and counts pixels of the site ground, the gold copper, the blue pour and the green edge, and fails if Witch Hazel's colours or black show up; `tests/kicanvas-theme.test.js` checks the patch is in the bundle and that the theme covers every colour KiCanvas reads.
- Draw the waveform had no `h1`.
