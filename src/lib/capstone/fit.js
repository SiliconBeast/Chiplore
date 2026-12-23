// Turns an entry of src/data/capstone-fit.js into something to draw. ELK does the
// layout when the site is built, once wide and once tall for phones, so nothing
// about it runs in the browser.
import ELK from 'elkjs/lib/elk.bundled.js';

/** Every part in the tree, with its parent. Frames come before what's inside them. */
export function flatten(chips, parent = null, depth = 0) {
  return chips.flatMap((p) => [{ ...p, parent, depth }, ...flatten(p.of ?? [], p.id, depth + 1)]);
}

/** 'core.mem_addr+mem_we' -> { node: 'core', ports: ['mem_addr', 'mem_we'] } */
export function endpoint(text) {
  const [node, ports] = text.trim().split('.');
  return { node, ports: ports ? ports.split('+') : [], pin: ports ? `${node}.${ports}` : null };
}

/** The hops of every wire: [{ wire, name, from, to }], in the order they were written. */
export function hops(wires) {
  const out = [];
  for (const [wire, [name, ...routes]] of Object.entries(wires)) {
    for (const route of routes) {
      const groups = route.split('>').map((g) => g.split(',').map(endpoint));
      for (let i = 0; i + 1 < groups.length; i++) {
        // After a fan-out, the route carries on from the last one named.
        for (const to of groups[i + 1]) out.push({ wire, name, from: groups[i].at(-1), to });
      }
    }
  }
  return out;
}

const CH = 7.85;                       // one character of 13px Geist Mono
const width = (title, note, numbered) => Math.ceil(Math.max(title.length * CH + (numbered ? 30 : 0), (note?.length ?? 0) * 6.2) + 26);

/**
 * @param fit    an entry of FIT
 * @param title  (part) => the text on the part
 * @param tall   lay out top to bottom, for phones
 */
export async function layout(fit, title, tall = false) {
  const parts = flatten(fit.chip);
  const edges = hops(fit.wires);
  const byId = new Map(parts.map((p) => [p.id, p]));
  const pins = new Map();
  for (const e of edges) for (const end of [e.from, e.to]) {
    const key = end.pin ?? end.node;
    if (end.pin) pins.set(key, end.node);
  }
  const portsOf = (id) => [...pins].filter(([, n]) => n === id).map(([k]) => ({
    id: k, width: 1, height: 1,
    layoutOptions: byId.get(id)?.of ? { 'elk.port.side': tall ? (far(k, id) ? 'SOUTH' : 'NORTH') : (far(k, id) ? 'EAST' : 'WEST') } : {},
  }));
  const spacing = {
    'elk.spacing.nodeNode': tall ? '18' : '24',
    'elk.spacing.edgeNode': '14',
    'elk.spacing.edgeEdge': '11',
    'elk.spacing.edgeLabel': '3',
    'elk.spacing.labelNode': '4',
    'elk.layered.spacing.nodeNodeBetweenLayers': tall ? '20' : '14',
    'elk.layered.spacing.edgeNodeBetweenLayers': '12',
    'elk.layered.spacing.edgeEdgeBetweenLayers': '9',
  };
  const node = (p) => {
    const t = title(p);
    const w = width(p.times ? `${t} × ${p.times}` : t, p.note, !!p.stage);
    const n = { id: p.id, ports: portsOf(p.id), layoutOptions: { ...spacing } };
    if (p.of) {
      n.children = p.of.map(node);
      n.layoutOptions['elk.portConstraints'] = 'FIXED_SIDE';
      n.layoutOptions['elk.padding'] = '[top=44,left=18,bottom=18,right=18]';
      n.layoutOptions['elk.nodeSize.constraints'] = 'MINIMUM_SIZE';
      n.layoutOptions['elk.nodeSize.minimum'] = `(${w},60)`;
    } else Object.assign(n, { width: w, height: p.note ? 52 : 36 });
    return n;
  };
  // Something outside goes in front of the chip if the first wire it's on comes from it.
  const starts = (id) => fit.first?.includes(id) ?? edges.find((e) => e.from.node === id || e.to.node === id)?.from.node === id;
  const outer = (id) => ({ id, width: Math.ceil(fit.outside[id].length * CH) + 14, height: 28, ports: portsOf(id) });

  // Parts are drawn in the order they're listed. A signal that goes back to an earlier
  // part is handed to ELK the other way round (and flipped back afterwards), so it
  // takes the short way home instead of a lap around the whole chip.
  const rank = new Map([...Object.keys(fit.outside).filter(starts), ...parts.map((p) => p.id), ...Object.keys(fit.outside).filter((id) => !starts(id))].map((id, i) => [id, i]));
  const chain = (id) => { const c = [id]; for (let p = byId.get(id); p?.parent; p = byId.get(p.parent)) c.unshift(p.parent); return c; };
  const encloses = (a, b) => a !== b && chain(b).includes(a);
  /** Is this pin on a frame at the frame's far side (right, or bottom)? */
  const far = (pin, node) => {
    for (const e of edges) {
      const other = e.from.pin === pin ? e.to : e.to.pin === pin ? e.from : null;
      if (!other || encloses(node, other.node)) continue;
      return encloses(other.node, node) ? far(other.pin, other.node) : rank.get(node) < rank.get(other.node);
    }
    return false;
  };
  const backwards = (e) => {
    const { from, to } = e;
    if (encloses(from.node, to.node)) return far(from.pin, from.node);
    if (encloses(to.node, from.node)) return !far(to.pin, to.node);
    return rank.get(from.node) > rank.get(to.node);
  };

  const root = {
    id: 'root',
    layoutOptions: {
      ...spacing,
      'elk.algorithm': 'layered',
      'elk.direction': tall ? 'DOWN' : 'RIGHT',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      'elk.layered.thoroughness': '40',
      'elk.layered.considerModelOrder.strategy': 'PREFER_NODES',
      'elk.padding': '[top=2,left=2,bottom=2,right=2]',
    },
    children: [...Object.keys(fit.outside).filter(starts).map(outer), ...fit.chip.map(node), ...Object.keys(fit.outside).filter((id) => !starts(id)).map(outer)],
    edges: edges.map((e, i) => {
      const first = edges.findIndex((x) => x.wire === e.wire) === i;
      const ends = [[e.from.pin ?? e.from.node], [e.to.pin ?? e.to.node]];
      if (backwards(e)) ends.reverse();
      return {
        id: `e${i}`,
        sources: ends[0],
        targets: ends[1],
        labels: first ? [{ text: e.name, width: Math.ceil(e.name.length * 6.7) + 4, height: 14 }] : [],
      };
    }),
  };
  const elk = new ELK();
  const laid = await elk.layout(structuredClone(root)).catch(() => {
    // ELK trips over fixed frame sides in a few tall drawings. Let it pick the sides then.
    const free = (n) => { if (n.layoutOptions) delete n.layoutOptions['elk.portConstraints']; n.children?.forEach(free); };
    free(root);
    return elk.layout(root);
  });

  // ELK gives positions relative to the enclosing frame; make them absolute.
  const at = new Map([['root', { x: 0, y: 0 }]]);
  const boxes = [];
  const dots = [];
  (function walk(n, ox, oy) {
    for (const c of n.children ?? []) {
      const x = ox + c.x, y = oy + c.y;
      at.set(c.id, { x, y });
      boxes.push({ id: c.id, x, y, w: c.width, h: c.height, part: byId.get(c.id) ?? null, name: fit.outside[c.id] });
      for (const q of c.ports ?? []) dots.push({ node: c.id, x: x + q.x + 0.5, y: y + q.y + 0.5 });
      walk(c, x, y);
    }
  })(laid, 0, 0);
  const wires = [];
  (function walk(n) {
    for (const e of n.edges ?? []) {
      const o = at.get(e.container ?? n.id);
      const i = +e.id.slice(1);
      const s = e.sections[0];
      const points = [s.startPoint, ...(s.bendPoints ?? []), s.endPoint];
      if (backwards(edges[i])) points.reverse();
      const d = points.map((p, k) => `${k ? 'L' : 'M'}${+(p.x + o.x).toFixed(1)} ${+(p.y + o.y).toFixed(1)}`).join('');
      const l = e.labels?.[0];
      // Is the label under its wire? Then a value goes under the label, not on the wire.
      const mid = l && l.x + l.width / 2;
      const over = l && points.some((p, k) => k && p.y === points[k - 1].y && p.y <= l.y && l.y - p.y < 12 && Math.min(p.x, points[k - 1].x) <= mid && Math.max(p.x, points[k - 1].x) >= mid);
      wires[i] = { ...edges[i], d, label: l && { under: tall || over, x: l.x + o.x + l.width / 2, y: l.y + o.y + 11, text: l.text } };
    }
    for (const c of n.children ?? []) walk(c);
  })(laid);
  return { w: Math.ceil(laid.width), h: Math.ceil(laid.height), boxes, dots, wires };
}
