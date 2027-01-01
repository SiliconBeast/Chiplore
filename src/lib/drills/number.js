// Reads a number the way people type one: "14.6 MHz", "1,250", "14 611 800".
/** @param {{ whole?: boolean }} o  whole: a single group of three after a dot or comma is thousands, not decimals */
export function number(text, { whole = false } = {}) {
  const s = text.trim().replace(/\s*[a-z]+$/i, '');
  if (!s) return NaN;
  const groups = s.match(/^\d{1,3}(?:[,.\s]\d{3})+$/) ? s.split(/[,.\s]/).length - 1 : 0;
  return Number(groups > (whole ? 0 : 1) ? s.replace(/[,.\s]/g, '') : s.replace(',', '.'));
}
