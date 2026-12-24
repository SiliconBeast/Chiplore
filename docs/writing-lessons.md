# Writing a Chiplore lesson

How lessons should read, look and cite. CONTRIBUTING.md has the mechanics (frontmatter, where files go); this is about the writing.

## Shape of a lesson

1. **Open with the problem.** One short paragraph. What goes wrong without this idea? A stuck bus, a chip that only works when it's cold, a counter that skips. No "In this lesson we will".
2. **Intuition.** A picture, a figure in `src/components/figures/`, or a `<Hook kind="explorable">`. Physical analogies are fine if they're accurate. Drop the analogy as soon as the real thing is clear.
3. **The rule.** The exact statement. Use maths when it's shorter than words:
   `$t_{cq} + t_{logic} + t_{su} \le T_{clk}$`. Put each display equation on its own lines with `$$`. Define every symbol right after.
4. **A worked number.** Plug in realistic values and get an answer in ns, mW or MHz. Learners trust a rule once they've seen it give a number.
5. **In real silicon.** An `<InSilicon>` block: how shipping chips, tools or teams actually handle this. It must be specific and cited.
6. **Do something.** At least one `<Quiz>`. Add `<Hook kind="problem">` or `<Hook kind="sim">` where a graded problem or real simulation belongs. If the lesson's skill has its own exercise, make it the `next` page.
7. **Sources.** Markdown footnotes (`[^1]`) render as a Sources list at the bottom.

### Verilog inside a lesson

MDX strips two spaces from the start of every line inside ``code={`...`}``. Indent every line after the first by two extra spaces, or the code shows up flat on the page. `npm test` checks this.

## Voice

Write like a senior engineer explaining something at a whiteboard to someone they respect.

- Short sentences. One idea each.
- Concrete over abstract. "A 100 MHz clock gives you 10 ns" beats "clock frequency constrains available time".
- Say what's true even when it's messy: "Tools do this for you now. You still need to know it to read their output."
- Use "you" for the learner and "we" only for things we'll do together on the page.
- Contractions are fine.
- Admit opinions as opinions: "Most teams use async reset assert, sync release. Here's why."

Cut these on sight:

- "delve", "dive into", "let's explore", "in today's world", "it's important to note", "crucial", "robust", "seamless", "leverage", "unlock", "journey", "landscape", "game-changer"
- Sentences that announce what the next sentence will say
- Three-item lists of adjectives
- Summaries that repeat the lesson ("In summary, we learned...")
- Em-dash chains. Use a full stop.
- Emoji

## Visuals

Follow the locked theme (see global.css and the project brief):

- Dark ground, hairlines and rows, no boxes, no tinted fills, no gradients.
- Colour carries meaning. In waveforms: clk light grey, inputs blue `#9DB8FF`, outputs green `#62D6A2`, timing markers amber `#F2B35A`, delays purple `#C3A6FF`, unknown/error red `#F0697F`.
- Gold `#E7A93A` means real silicon or "taped out". That's why `<InSilicon>` has a gold rule.
- Figures animate by drawing along their wires (`class="reveal" pathLength="1"`), and must make sense with motion off.
- Every SVG gets a real `aria-label` that says what the picture shows.

## Honesty rules

- Every number is either derived on the page or cited.
- Process numbers (delays, capacitances) are given as ranges or tied to a named process like SKY130.
- If something is a simplification, say so in one line and say what the full story adds.
- Never copy or closely paraphrase copyrighted text. Read the source, close it, then write. Check docs/resources.md for what each source allows.
