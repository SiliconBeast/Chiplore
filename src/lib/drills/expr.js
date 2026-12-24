// Writes logic the way the lessons do: letters side by side are ANDed, + is OR, and a bar means NOT.
/** One letter, with a bar over it when `on` is 0. */
export const letter = (name, on = 1) => (on ? name : bar(name));
/** A bar over anything. Screen readers get the word. */
export const bar = (html) => `<span class="n"><span class="sr-only">not </span>${html}</span>`;
/** { a: 1, c: 0 } -> "a c̄" */
export const product = (t) => Object.entries(t).map(([n, on]) => letter(n, on)).join('');
export const sumOf = (terms) => terms.map(product).join(' + ');
export const holds = (t, row) => (Object.entries(t).every(([n, on]) => row[n] === on) ? 1 : 0);
export const ex = (html) => `<span class="ex">${html}</span>`;
/** { a: 1, b: 0 } -> "a = 1, b = 0" */
export const spot = (row) => Object.entries(row).map(([k, v]) => `${k} = ${v}`).join(', ');
