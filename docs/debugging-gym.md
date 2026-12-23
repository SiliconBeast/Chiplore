# Debugging gym

`/gym/` is practice at the part of the job that takes longest: working out why a design is wrong. There are two kinds of problem.

- **Find the bug** (`kind: fix`). The learner gets a bug report, a broken design and its waves. They click the first wrong value in the waves, see how it spread, and fix the code.
- **Write the test** (`kind: test`). The learner gets a design that works and several hidden copies that don't. They write a SystemVerilog testbench that stays quiet on the first and complains about every other one.

Everything runs in the browser, on the same Yosys, simulator and judge as the problem bank ([problem-bank.md](problem-bank.md)) and the same SystemVerilog runner as the verification course ([sv-course.md](sv-course.md)).

## Files

| path | what |
|---|---|
| `src/content/gym/<slug>.md` | one problem: frontmatter + what the design should do |
| `src/content.config.ts` | the `gym` schema |
| `src/lib/gym/patch.js` | makes a broken copy from the working design; line diff for "our fix" |
| `src/lib/gym/fix.js` | stimulus, grading and the opening time window for `fix` |
| `src/lib/gym/trace.js` | where each signal first goes wrong, and what to say about a pick |
| `src/lib/gym/hunt.js` | runs and scores a testbench for `test` |
| `src/components/gym/GymFix.astro`, `GymTest.astro` | the two benches |
| `src/pages/gym/` | the list and the problem page |
| `tests/gym/`, `e2e/gym.spec.js` | see below |

Solved marks and drafts use the problem bank's store, under `gym/<slug>`.

## How it works

You write the design once, **working**. Each bug is a small text edit on it. The site builds both versions with Yosys at build time, so a typo in an edit fails the build.

**Find the bug.** The page runs the broken design and the working one with the same inputs and compares every signal in `watch` at every step. The earliest difference is the answer to "Where does it start?", so nobody types the answer in and it can't go stale. If two signals go wrong at the same moment, either one counts. A pick gets one of these replies: it's right here; it's right here but something else is already wrong; it's wrong but only passing the mistake on; it's the right signal but too late; that's it. After a correct pick, amber rings show where each signal first went wrong, joined in order.

Tracing is there to help. The problem is solved when every check passes, traced or not.

If a learner renames or removes an internal signal, it just drops out of the comparison. Ports have to stay.

**Write the test.** The testbench goes through Verilator's lint, then runs once per design in a Web Worker. A copy counts as caught if the test reports an error or never reaches `$finish` (a timeout fails a regression too). Nothing counts until the test is quiet on the working design. A missed copy shows its `nudge`, and its title stays hidden until it's caught. One run covers up to 100 µs of simulated time per design, and 15 s in total.

The working design and the bugs are in the page source for anyone who looks, as with the problem bank.

## Writing a "find the bug" problem

```yaml
---
title: The clock that loses time
kind: fix
order: 1                     # position in its list
difficulty: warmup           # warmup | easy | medium | hard
top: tick_gen
clock: clk
summary: One line for the list. Describe the symptom.
report: "What the person who hit it would say. A symptom, never the cause."
ports: [...]                 # as in the problem bank
design: |                    # the WORKING design
  ...
bug:                         # edits that break it; each `from` must appear exactly once
  - { from: "cnt == DIV - 1", to: "cnt == DIV" }
watch: [clk, rst, cnt, last, tick]   # wave rows, inside signals included
radix: { cnt: dec }          # bin | dec | hex per signal, optional
span: 20                     # clocks on screen at once, optional
phases: [...]                # as in the problem bank; also compare, dontcare, observe, mistakes, seed
hints: [...]
debrief: |                   # what happened, and how to spot it sooner next time
  ...
learn: { title: "...", href: "/learn/..." }
skills: ["Reading a failure"]
---

What the design should do, exactly enough to tell right from wrong.
```

- Use bugs people really write: an off-by-one, a width that's one bit short, a default that's missing, a stage that isn't delayed with the others, a pulse across clocks. A typo is no fun to find.
- No comment in the code may give the bug away, or lie about it.
- The report has to be true of the simulated design. If it says "every second press", the waves show every second press.
- Put the signal where it starts in `watch`, and the ones between it and the output. Six to eight rows is plenty.
- An output that means nothing at some moments needs a `dontcare`, or the tracer will call garbage a mistake.
- In a multi-line `from`, YAML removes the block's indentation (two spaces). Write it as it looks after that.

## Writing a "write the test" problem

```yaml
kind: test
design: |                    # the working design; learners can read it
  ...
bugs:
  - id: wrap-top
    title: "Runs past 9"                                   # shown once it's caught
    nudge: "How high did your test ever push the level?"   # shown while it isn't
    edit: [{ from: "if (level != 4'd9) level", to: "level" }]
starter: |                   # runs, is quiet on the working design, misses at least one bug
  ...
solution: |                  # catches them all, whatever the random seed
  ...
```

- Four or five bugs, each needing a different idea: an edge value, two things at once, a full queue, a reset in the middle.
- Every bug has to be visible at the ports, within the rules in the statement. If the statement says `dout` means nothing while empty, a bug can't live there.
- A nudge asks what the test did. It doesn't name the bug.
- Testbenches have to stay inside the subset in [sv-subset.md](sv-subset.md).

Voice rules are the same as for the problem bank.

## Checking it

```
node --test --test-name-pattern=slow-tick "tests/gym/*.test.js"
npm run build && npx playwright test e2e/gym.spec.js
```

The unit tests fail if the broken version doesn't build, or passes; if the first wrong value can't be found in `watch`; if our testbench misses a copy on any of several seeds; or if a starter already catches everything.
