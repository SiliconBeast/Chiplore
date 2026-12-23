// One file per entry of the calendar, built and simulated at build time. See docs/daily-bug.md.
import { getCollection } from 'astro:content';
import { ORDER } from '../../../data/daily.js';
import { buildBug } from '../../../lib/daily/build.js';

export async function getStaticPaths() {
  const designs = new Map((await getCollection('daily')).map((e) => [e.id, e.data]));
  return ORDER.map((name, i) => {
    const [file, id] = name.split('/'), design = designs.get(file), bug = design?.bugs.find((b) => b.id === id);
    if (!bug) throw new Error(`src/data/daily.js lists ${name}, which isn't in src/content/daily`);
    return { params: { slot: String(i) }, props: { design, bug } };
  });
}

export async function GET({ props }) {
  return new Response(JSON.stringify(await buildBug(props.design, props.bug)), { headers: { 'Content-Type': 'application/json' } });
}
