// Puts a 3D figure over a flat one, once it's ready. The flat drawing is always in the page: it's what you get
// without a GPU, with data saver on, or if anything here fails. Nothing 3D is downloaded until the figure is near
// the screen. No three.js in this file, so lessons only pay for a few lines. (docs/figures3d.md)

let answer = null;
/** Is there a real GPU to draw with? ?3d=on skips the check, ?3d=off says no. */
export function can3d() {
  if (answer !== null) return answer;
  const ask = new URLSearchParams(location.search).get('3d');
  if (ask === 'on') return (answer = true);
  if (ask === 'off' || navigator.connection?.saveData) return (answer = false);
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) return (answer = false);
    const who = gl.getExtension('WEBGL_debug_renderer_info');
    answer = !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(gl.getParameter(who ? who.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { answer = false; }
  return answer;
}

/**
 * host    the element Stage3D.astro renders
 * load    () => import('./cell.js'): a module whose build(stage) returns the model
 * onReady called with the model, to hand it the figure's current state
 * now     true to start straight away instead of waiting for the figure to scroll near
 * Resolves to the model, or null if the flat drawing stays.
 */
export function mount3d(host, load, { onReady = () => {}, now = false } = {}) {
  if (!host || !can3d()) return Promise.resolve(null);
  return new Promise((done) => {
    const go = async () => {
      let stage;
      const flat = () => { host.classList.remove('live'); stage?.dispose(); done(null); };
      try {
        const [{ createStage }, { build }] = await Promise.all([import('./stage.js'), load()]);
        stage = createStage({
          canvas: host.querySelector('.s3-view canvas'), labels: host.querySelector('[data-s3-tags]'),
          still: matchMedia('(prefers-reduced-motion: reduce)').matches, onLost: flat,
        });
        const model = await build(stage);
        onReady(model);
        await stage.start(model);
        host.querySelector('[data-s3-reset]').addEventListener('click', () => stage.reset());
        host.classList.add('live');
        done(model);
      } catch (e) { console.warn('3D figure: keeping the flat drawing.', e); flat(); }
    };
    if (now) { go(); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); go(); } }, { rootMargin: '500px' });
    io.observe(host);
  });
}
