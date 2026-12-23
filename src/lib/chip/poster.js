// The poster: 1080 × 1350, the tall shape that LinkedIn and Instagram show whole. The chip on top, the name under it,
// and what's on it in one line.
export const W = 1080, H = 1350;
const INK = '#E7EAF0', SOFT = '#A9B2C1', M = 72;

/** Break text into lines no wider than `wide`, at most `max` of them. */
function lines(g, text, wide, max) {
  const out = [''];
  for (const word of text.split(' ')) {
    const next = out.at(-1) ? `${out.at(-1)} ${word}` : word;
    if (g.measureText(next).width <= wide) out[out.length - 1] = next;
    else if (out.length < max) out.push(word);
    else { out[out.length - 1] = `${out.at(-1).replace(/[,.]$/, '')}…`; break; }
  }
  return out;
}

const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
/** The words under the name. */
export function caption({ blocks, of, gates, done }) {
  const size = blocks === of ? `All ${plural(blocks, 'block')} placed, about ${plural(gates, 'gate')}.` : `${plural(blocks, 'block')} placed, about ${plural(gates, 'gate')}.`;
  return { size, built: done.length ? `Finished: ${done.map((r) => r.name).join(', ')}.` : '' };
}

/** chip: a canvas with the chip on a clear background. */
export async function poster({ chip, name, sums, address }) {
  await Promise.all(['900 120px "Doto Variable"', '600 34px "Geist Variable"', '400 30px "Geist Variable"'].map((f) => document.fonts.load(f, name || 'A')));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#0D131C'; g.fillRect(0, 0, W, H);
  const k = Math.min(W / chip.width, 950 / chip.height), w = chip.width * k, h = chip.height * k;
  g.drawImage(chip, (W - w) / 2, (950 - h) / 2 + 10, w, h);
  // Whatever runs off the picture fades out instead of being cut.
  for (const [x0, y0, x1, y1] of [[0, 960, 0, 820], [0, 0, 70, 0], [W, 0, W - 70, 0]]) {
    const f = g.createLinearGradient(x0, y0, x1, y1); f.addColorStop(0, '#0D131C'); f.addColorStop(1, 'rgba(13, 19, 28, 0)');
    g.fillStyle = f; g.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) || W, Math.abs(y1 - y0) || 960);
  }

  // The name, as big as fits.
  const title = name || 'My chip', wide = W - 2 * M;
  let px = 132;
  const font = () => { g.font = `900 ${px}px "Doto Variable", "Geist Variable", sans-serif`; };
  for (font(); px > 44 && g.measureText(title).width > wide; px -= 2) font();
  g.fillStyle = INK; g.textBaseline = 'alphabetic'; g.fillText(title, M - px * 0.04, 1060, wide);

  const { size, built } = caption(sums);
  g.font = '600 34px "Geist Variable", sans-serif'; g.fillStyle = INK; g.fillText(size, M, 1124);
  g.font = '400 29px "Geist Variable", sans-serif'; g.fillStyle = SOFT;
  if (built) lines(g, built, wide, 2).forEach((l, i) => g.fillText(l, M, 1168 + i * 40));

  // The mark, drawn from the same shapes as the logo.
  g.save(); g.translate(M, 1252); g.scale(44 / 64, 44 / 64); g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = '#E7A93A'; g.lineWidth = 3.5; g.stroke(new Path2D('M3 21h7M3 32h7M3 43h7M54 21h7M54 32h7M54 43h7'));
  g.fillStyle = '#3FBF86'; g.beginPath(); g.roundRect(10, 10, 44, 44, 11); g.fill();
  g.strokeStyle = '#04140C'; g.lineWidth = 5.5; g.stroke(new Path2D('M20 42H30V22H44')); g.restore();
  g.font = '900 34px "Doto Variable", monospace'; g.letterSpacing = '2px'; g.fillStyle = INK; g.fillText('CHIPLORE', M + 58, 1285); g.letterSpacing = '0px';
  g.font = '400 27px "Geist Variable", sans-serif'; g.fillStyle = SOFT; g.textAlign = 'right'; g.fillText(address, W - M, 1284);
  return cv;
}
