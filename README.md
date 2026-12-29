# Chiplore

**Learn how chips and circuit boards really work.** Free, open-source, hands-on lessons from a single logic gate to your own chip and the board it sits on. Everything runs in the browser: no installs, no accounts, no tracking.

Live site: https://siliconbeast.github.io/Chiplore/

## What's here

| | |
|---|---|
| **Courses** | Digital logic, the Verilog language, computer architecture, verification, timing and synthesis, chip design, PCB design, RF basics and embedded firmware, with FPGA design on the way. Each course page says how much is written and how much is planned. |
| **Lessons** | MDX files with live parts. Edit the Verilog, press Run, and real Yosys (WebAssembly) rebuilds it; the waves and schematic redraw and stay linked to the code. The Verilog course runs whole testbenches in our own event-driven simulator, and steps through them block by block. |
| **Practice** | Ten no-code exercises for the basics, then 53 graded Verilog problems in six tracks. A judge runs your design against a reference, cycle by cycle, and tells you what kind of mistake it looks like. |
| **Lab** | An open workbench in 3D: pull parts onto a circuit board, write your own chips in Verilog, wire them up, watch it run, send it as a link. |
| **Benches** | cocotb tests in Pyodide, an AVR microcontroller (avr8js), ngspice for transmission lines, a KiCad board viewer and timing explorables. |
| **Chip layouts** | A guide and a recipe that take your own Verilog to a finished SkyWater 130 nm layout (GDS) on your own GitHub, free, and a viewer that finds your registers on it. |
| **Roadmaps** | Six hardware roles, each routed stage by stage through the units it needs. |
| **Mastery** | Every skill is an eye diagram: colour is what you earned, sharpness is how fresh it is. Progress stays in your browser. |

Every engine is self-hosted and loads only when you press Run. Nothing you type leaves the browser.

**Works offline.** After one visit every lesson opens without a connection, and each engine is saved the first time you run it (or all at once from the site's *Use it offline* page). See [docs/offline.md](docs/offline.md).

## Run it locally

```bash
npm install
npm run dev      # http://localhost:4321/Chiplore/
npm run build    # static site in dist/
npm test         # unit tests: simulator, judge, mastery
npm run test:links   # after a build: every internal link and asset exists
npm run test:e2e     # after a build: Playwright walks every track in a real browser
```

Built with [Astro](https://astro.build) and MDX. Pushing to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`.

## Project layout

```
src/
  content/lessons/<course>/<lesson>.mdx   lessons (frontmatter: title, unit, skill, next...)
  data/courses.js                         courses, units, skills, roadmaps
  data/review.js                          review cards per skill
  content/problems/<track>/<slug>.md      graded problems
  components/                             Verilog, Quiz, GatePlay, CocoLab, AvrBench, LineBench...
  sim/                                    real Verilog: Yosys WASM + Chiplore's simulator
  lib/judge/                              problem bank judge
  content/gym/<slug>.md                   debugging gym problems (docs/debugging-gym.md)
  content/proofs/<slug>.md                proof problems; engine in lib/formal/ (docs/prove.md)
  lib/drills/                             the no-code exercises: rounds and checks (docs/drills.md)
  lib/silicon/                            the chip layout viewer and guide (docs/silicon.md)
  content/daily/<design>.yaml             the daily bug (docs/daily-bug.md)
  lib/eye.js                              mastery glyphs
  lib/mastery.js                          signal lock rules: levels, drift, review schedule
  scripts/editor.js                       the code editor (docs/editor.md)
  scripts/progress.js                     record() API + localStorage (see docs/mastery.md)
  pages/                                  routes
chip/                                     the recipe that lays out a learner's Verilog on GitHub (docs/silicon.md)
tests/                                    unit tests (node --test)
e2e/                                      browser tests (Playwright)
```

Testing is described in [docs/testing.md](docs/testing.md).

## Contributing

The most useful contribution is a single good lesson. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

- Code: [MIT](LICENSE)
- Lesson content in `src/content/`: [CC BY-SA 4.0](LICENSE-CONTENT.md)
