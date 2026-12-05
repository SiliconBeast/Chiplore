import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// One MDX file per lesson: src/content/lessons/<course>/<lesson>.mdx
const lessons = defineCollection({
  loader: glob({ pattern: '**/*.mdx', base: './src/content/lessons' }),
  schema: z.object({
    title: z.string(),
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
const gen = z.union([
  z.number(), z.string(),
  z.object({ p: z.number().min(0).max(1) }),
  z.object({ seq: z.array(z.union([z.number(), z.string()])).min(1) }),
  z.object({ pick: z.array(z.union([z.number(), z.string()])).min(1) }),
]);
const problems = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/problems' }),
  schema: z.object({
    title: z.string(),
    track: z.enum(['combinational', 'sequential', 'fsm', 'arbiters', 'memory', 'cdc']),
    order: z.number(),
    difficulty: z.enum(['warmup', 'easy', 'medium', 'hard']),
    tags: z.array(z.string()).default([]),
    top: z.string(),
    clock: z.string().optional(),
    seed: z.number().optional(),
    summary: z.string(),
    ports: z.array(z.object({
      name: z.string(),
      dir: z.enum(['in', 'out']),
      width: z.number().int().min(1).max(32).default(1),
      about: z.string().default(''),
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
    why: z.string().optional(),
    debrief: z.string().optional(),
    learn: z.object({ title: z.string(), href: z.string() }).optional(),
    skills: z.array(z.string()).optional(),
    authors: z.array(z.string()).default([]),
  }),
});

export const collections = { lessons, problems };
