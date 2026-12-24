// Two things every page needs so nothing on it is out of reach. Called by Base.astro. See docs/testing.md, "Phones".

/**
 * Boxes that scroll sideways. On a phone there's no scrollbar, so a table cut off at the screen edge looks finished.
 * The side with more to see fades out (`data-more` and the CSS in global.css), and the box can be scrolled from
 * the keyboard, as can a long listing that scrolls down. The code editor looks after itself.
 */
export function scrollers() {
  const found = new Set();
  const update = (el) => {
    const room = el.scrollWidth - el.clientWidth;
    const more = room > 1 ? `${el.scrollLeft > 1 ? 'left ' : ''}${el.scrollLeft < room - 1 ? 'right' : ''}`.trim() : '';
    if (el.dataset.more !== more) el.dataset.more = more;
    // Tabs and links inside are already reachable. Anything else needs the box itself to take focus.
    if ((room > 1 || el.scrollHeight > el.clientHeight + 1) && !el.hasAttribute('tabindex') && !el.querySelector('a[href], button, input, select, textarea, [tabindex]')) el.tabIndex = 0;
  };
  const sizes = new ResizeObserver((entries) => {
    for (const el of new Set(entries.map((e) => (found.has(e.target) ? e.target : e.target.parentElement)))) if (found.has(el)) update(el);
  });
  const add = (el) => {
    if (found.has(el)) return;
    found.add(el);
    el.addEventListener('scroll', () => update(el), { passive: true });
    sizes.observe(el);
    for (const child of el.children) sizes.observe(child);
    update(el);
  };
  const scan = () => {
    for (const el of document.querySelectorAll('.site-header nav, main :is(div, pre, ol, ul, figure, nav, section, p)')) {
      const wide = el.scrollWidth > el.clientWidth + 1, tall = el.scrollHeight > el.clientHeight + 1;
      if ((!wide && !tall) || el.closest('.cm-editor')) continue;
      const css = getComputedStyle(el);
      if ((wide && /auto|scroll/.test(css.overflowX)) || (tall && /auto|scroll/.test(css.overflowY))) add(el);
    }
  };
  // Where you are comes first: on a phone the last links of the main menu start off screen.
  const nav = document.querySelector('.main-nav'), here = nav?.querySelector('[aria-current]');
  if (here) {
    const n = nav.getBoundingClientRect(), h = here.getBoundingClientRect();
    nav.scrollLeft += h.left - n.left - (n.width - h.width) / 2;
  }
  scan();
  // Again once fonts and pictures have settled, when the screen turns, and after a click has opened something.
  let soon = 0;
  const later = () => { clearTimeout(soon); soon = setTimeout(scan, 150); };
  addEventListener('load', later);
  addEventListener('resize', later);
  addEventListener('click', later);
}

/** Arrow keys, Home and End move between tabs, in every tab list on the site. */
export function tabKeys() {
  document.addEventListener('keydown', (e) => {
    const tab = e.target instanceof Element && e.target.closest('[role="tab"]');
    const list = tab && tab.closest('[role="tablist"]');
    if (!list || e.ctrlKey || e.metaKey || e.altKey) return;
    const tabs = [...list.querySelectorAll('[role="tab"]')].filter((t) => !t.hidden && !t.disabled);
    const i = tabs.indexOf(tab);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1 + tabs.length, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = tabs[to % tabs.length];
    next.click();
    next.focus();
  });
}
