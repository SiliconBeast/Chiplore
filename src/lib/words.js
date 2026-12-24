// Small sentences with a number in them, so one of something never reads "1 checks".

/** count(1, 'check') -> '1 check', count(3, 'check') -> '3 checks' */
export const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** What the judge says when everything passes. */
export const allPass = (n) => (n === 1 ? 'The check passes.' : `All ${n} checks pass.`);

/** ...and when something doesn't. With one check there's no first failure to point at. */
export const someFail = (n, total) => (total === 1 ? 'The check fails.' : `${n} of ${total} checks failing. The first failure is usually the one to fix.`);
