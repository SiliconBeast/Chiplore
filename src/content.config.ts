import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// One MDX file per lesson: src/content/lessons/<course>/<lesson>.mdx
const lessons = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/lessons' }),
  schema: z.object({
    title: z.string(),
    topic: z.string().optional(), // the words people search for, when the title doesn't have them. Goes after it in the page's <title>
    course: z.string(),
    unit: z.number(),
    order: z.number(),
    minutes: z.number(),
    level: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Beginner'),
    art: z.string().default('chip'),
    skill: z.string(),
    summary: z.string(),
    next: z.object({ title: z.string(), href: z.string() }).optional(),
    authors: z.array(z.string()).default([]),
  }),
});

// One Markdown file per graded problem: src/content/problems/<track>/<slug>.md
// Format and authoring guide: docs/problem-bank.md
const num = z.union([z.number(), z.string()]);
const bytes = z.union([z.string(), z.array(num), z.object({ random: z.number().int().min(1) })]);
const gen = z.union([
  z.number(), z.string(),
  z.object({ p: z.number().min(0).max(1) }),
  z.object({ seq: z.array(num).min(1) }),
  z.object({ at: z.array(z.number().int().min(0)) }), // 1 on these cycles of the phase, 0 on the rest
  z.object({ pick: z.array(num).min(1) }),
  // Streams (src/lib/judge/stimulus.js): a UART line, bytes every few cycles, audio samples.
  z.object({ uart: bytes, baud: z.number().positive().optional(), gap: z.number().int().min(0).optional(), lead: z.number().int().min(0).optional(), stop: z.number().int().min(0).max(1).optional() }),
  z.object({ text: bytes, every: z.number().int().min(1).optional(), lead: z.number().int().min(0).optional() }),
  z.object({ tone: z.array(z.tuple([z.number(), z.number()])), noise: z.number().optional(), every: z.number().int().min(1).optional(), lead: z.number().int().min(0).optional(), samples: z.number().int().min(1).optional() }),
  z.object({ strobe: z.string() }),
  z.object({ clock: z.number().positive() }), // a second clock, period in ns (the judged clock's is 10)
]);
// Checks that compare what came out, not exactly when (src/lib/judge/compare.js).
const observe = z.object({
  events: z.array(z.object({ on: z.string(), fields: z.array(z.string()).default([]) })).default([]),
  serial: z.array(z.object({ line: z.string(), baud: z.number().positive() })).default([]),
  final: z.array(z.string()).default([]),
}).optional();

// What the learner writes and how it's graded: shared by problems and capstone stages.
const graded = {
  top: z.string(),
  clock: z.string().optional(),
  oneClock: z.boolean().optional(), // fail any design with a flip-flop on another clock than `clock`
  seed: z.number().optional(),
  summary: z.string(),
  ports: z.array(z.object({
    name: z.string(),
    dir: z.enum(['in', 'out']),
    width: z.number().int().min(1).max(32).default(1),
    about: z.string().default(''),
    as: z.enum(['riscv']).optional(), // show this input as an instruction when a check fails
  })),
  starter: z.string(),
  solution: z.string(),
  hints: z.array(z.string()).default([]),
  phases: z.array(z.object({
    name: z.string(),
    cycles: z.number().int().min(1).optional(),
    set: z.record(z.string(), gen).default({}),
    check: z.boolean().default(true),
  })).min(1),
  compare: z.array(z.string()).optional(),
  dontcare: z.record(z.string(), z.object({ when: z.string(), is: z.number() })).optional(),
  mistakes: z.record(z.string(), z.string()).default({}),
  observe,
  debrief: z.string().optional(),
  skills: z.array(z.string()).optional(),
  authors: z.array(z.string()).default([]),
};

const problems = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/problems' }),
  schema: z.object({
    title: z.string(),
    topic: z.string().optional(),
    track: z.enum(['combinational', 'sequential', 'fsm', 'arbiters', 'memory', 'cdc']),
    order: z.number(),
    difficulty: z.enum(['warmup', 'easy', 'medium', 'hard']),
    tags: z.array(z.string()).default([]),
    ...graded,
    why: z.string().optional(),
    learn: z.object({ title: z.string(), href: z.string() }).optional(),
    boardClock: z.enum(['hz2', 'hz10', 'board', 'serial', 'button']).optional(), // the clock "Run it on a real board" starts with
  }),
});

// Debugging gym: src/content/gym/<slug>.md. Two kinds: 'fix' (find the bug in a broken
// design) and 'test' (write a testbench that catches broken copies). Guide: docs/debugging-gym.md
const { starter: _s, solution: _r, summary, ports, top, clock, hints, debrief, authors, ...judged } = graded;
const gymBase = { title: z.string(), order: z.number(), difficulty: z.enum(['warmup', 'easy', 'medium', 'hard']), tags: z.array(z.string()).default([]), summary, ports, top, clock, hints, debrief, authors, design: z.string(), learn: z.object({ title: z.string(), href: z.string() }).optional() };
const edits = z.array(z.object({ from: z.string(), to: z.string() })).min(1);
const gym = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/gym' }),
  schema: z.discriminatedUnion('kind', [
    z.object({
      ...gymBase, ...judged,
      kind: z.literal('fix'),
      report: z.string(),                                   // the bug report, in the reporter's words
      bug: edits,                                           // turns `design` into the broken version
      watch: z.array(z.string()).min(1),                    // wave rows, insides included
      radix: z.record(z.string(), z.enum(['bin', 'dec', 'hex'])).default({}),
      span: z.number().int().min(8).default(20),            // cycles shown at once
      skills: z.array(z.string()).default(['Reading a failure']),
    }),
    z.object({
      ...gymBase,
      kind: z.literal('test'),
      clock: z.string(),
      starter: z.string(),                                  // testbenches, in SystemVerilog
      solution: z.string(),
      bugs: z.array(z.object({ id: z.string(), title: z.string(), nudge: z.string(), edit: edits })).min(1),
      skills: z.array(z.string()).default(['Self-checking tests']),
    }),
  ]),
});

// Proof problems: src/content/proofs/<slug>.md. One file is given, the other is the learner's.
// Which is which, and how each kind is judged: src/lib/formal/check.js. Guide: docs/prove.md
const proofs = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/proofs' }),
  schema: z.object({
    title: z.string(),
    topic: z.string().optional(),
    kind: z.enum(['reach', 'fix', 'rules', 'help', 'match', 'fsm']),
    order: z.number(),
    difficulty: z.enum(['warmup', 'easy', 'medium', 'hard']),
    summary: z.string(),
    top: z.string().optional(),
    given: z.string().optional(),                           // the file that can't be changed; a fsm problem has none
    starter: z.string(),
    solution: z.string(),
    depth: z.number().int().min(2).max(40).optional(),      // clocks to look ahead, 20 without it
    goal: z.object({                                        // reach: where the solver's run has to end up
      signal: z.string(), title: z.string(),
      never: z.array(z.string()).default([]), neverTitle: z.string().optional(), cheat: z.string().optional(), elsewhere: z.string().optional(),
    }).optional(),
    bugs: z.array(z.object({ id: z.string(), title: z.string(), nudge: z.string(), edit: edits })).optional(), // rules: the hidden copies
    maxGates: z.number().int().optional(),                  // match
    uses: z.object({ pattern: z.string(), title: z.string() }).optional(), // match: something the code has to look like
    states: z.array(z.string()).optional(),                 // fsm: every one of these has to be reachable
    arrows: z.array(z.tuple([z.string(), z.string()])).optional(), // fsm: these moves have to happen
    hints: z.array(z.string()).default([]),
    debrief: z.string(),
    learn: z.object({ title: z.string(), href: z.string() }).optional(),
    skills: z.array(z.string()).min(1),
    authors: z.array(z.string()).default([]),
  }),
});

// One Markdown file per capstone stage: src/content/capstones/<capstone>/<NN>-<stage>.md
// Capstones themselves are listed in src/data/capstones.js. Guide: docs/capstones.md
const capstones = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/capstones' }),
  schema: z.object({
    title: z.string(),
    topic: z.string().optional(),
    capstone: z.string(),
    stage: z.number().int().min(1),
    ...graded,
    // The view that opens once it passes: a monitor, a terminal, a motor... See docs/capstones.md.
    payoff: z.object({
      kind: z.enum(['raster', 'serial', 'scope', 'analyzer', 'synth', 'fifo', 'motor', 'packet', 'life', 'cpu']),
      mode: z.enum(['sync', 'xy', 'sprite']).optional(),
      live: z.string().optional(),
      frames: z.number().int().optional(),
      line: z.string().optional(),
      baud: z.number().optional(),
      show: z.string().optional(),
      input: z.string().optional(),
      every: z.number().int().optional(),
      synth: z.array(z.string()).optional(),
    }).optional(), // left out where there's no payoff view: the wave tab stands in
    uses: z.array(z.string()).default([]), // stages of other capstones this one builds on: 'video/01-sync-timing'
  }),
});

// The daily bug: one design per file, with several one-line bugs in it. src/data/daily.js says which
// day each one comes up. Guide: docs/daily-bug.md
const drive = z.record(z.string(), gen);
const daily = defineCollection({
  loader: glob({ pattern: '*.yaml', base: './src/content/daily' }),
  schema: z.object({
    top: z.string(),
    name: z.string(),
    spec: z.array(z.string()).min(1),                       // what it should do; settles which line is wrong
    ports: z.array(z.object({ name: z.string(), dir: z.enum(['in', 'out']), width: z.number().int().min(1).default(1) })),
    design: z.string(),                                     // the WORKING design
    watch: z.array(z.string()).min(2),
    radix: z.record(z.string(), z.enum(['bin', 'dec', 'hex'])).default({}),
    dontcare: graded.dontcare,
    cycles: z.number().int().min(8).max(28),                // short enough to read in one go
    drive: drive.default({}),
    learn: z.object({ title: z.string(), href: z.string() }).default({ title: 'From red test to root cause', href: '/learn/verification/red-test-to-root-cause/' }),
    bugs: z.array(z.object({
      id: z.string(),
      level: z.enum(['easy', 'medium', 'hard']),
      report: z.string(),                                   // a symptom, in the words of whoever hit it
      from: z.string(),                                     // this piece of the design...
      to: z.string(),                                       // ...reads like this instead
      others: z.array(z.string()).length(2),                // two fixes that don't work
      why: z.string(),
      drive: drive.optional(),
    })).min(1),
  }),
});

export const collections = { lessons, problems, capstones, gym, proofs, daily };
