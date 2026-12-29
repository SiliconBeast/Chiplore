// The three things the proof lab does, in the order the page shows them.
export const groups = [
  { id: 'prove', mode: 'prove', kinds: ['reach', 'fix', 'rules', 'help'], title: 'Prove it', blurb: "Say what has to be true. The solver shows it holds on every clock of every run there is, or hands you the shortest run that breaks it." },
  { id: 'match', mode: 'match', kinds: ['match'], title: 'Same or different', blurb: 'Two designs side by side. Either they give the same answers for every input, or you get the input that tells them apart.' },
  { id: 'fsm', mode: 'fsm', kinds: ['fsm'], title: 'See the state machine', blurb: "The states and arrows, pulled out of the code and drawn. You can walk it, and see which parts nothing ever gets to." },
];
export const inOrder = (all) => groups.flatMap((g) => all.filter((p) => g.kinds.includes(p.data.kind)).sort((a, b) => a.data.order - b.data.order));
