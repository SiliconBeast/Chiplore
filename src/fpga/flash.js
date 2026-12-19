// Load a bitstream onto a board over USB, from the browser.
//
// openFPGALoader (Apache-2.0) compiled to WebAssembly by YoWASP talks to the
// board's USB chip through WebUSB. Two browser rules apply:
//   1. WebUSB: Chrome, Edge or Opera on a desktop. Not Firefox or Safari.
//   2. openFPGALoader uses shared memory, which a page only gets when it is
//      "cross-origin isolated". GitHub Pages can't send the headers for that,
//      so a tiny service worker on /board/load/ adds them (public/board/load/isolate-sw.js).
//      That page does nothing but load: Yosys and nextpnr run their workers from
//      /_astro/, outside its scope, and an isolated page would block them.
const base = () => (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/');

export function flashSupport() {
  return {
    usb: typeof navigator !== 'undefined' && 'usb' in navigator,
    isolated: typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated,
    sw: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  };
}

/**
 * Make the board page cross-origin isolated, reloading once if needed.
 * Returns 'isolated' | 'reloading' | 'unavailable'.
 */
export async function ensureIsolation() {
  const s = flashSupport();
  if (s.isolated) return 'isolated';
  if (!s.usb || !s.sw) return 'unavailable';
  const scope = `${base()}board/load/`;
  try {
    const reg = await navigator.serviceWorker.register(`${scope}isolate-sw.js`, { scope });
    // A page is only isolated if its own response carried the headers, so the
    // first visit has to reload once the worker is in charge.
    if (sessionStorage.getItem('chiplore:isolate-reload')) return 'unavailable';
    const worker = reg.installing ?? reg.waiting ?? reg.active;
    const reload = () => { sessionStorage.setItem('chiplore:isolate-reload', '1'); location.reload(); };
    if (worker?.state === 'activated') { reload(); return 'reloading'; }
    worker?.addEventListener('statechange', () => { if (worker.state === 'activated') reload(); });
    return 'reloading';
  } catch {
    return 'unavailable';
  }
}

/** Plain-language advice for the things that usually go wrong. */
export function explainFlashError(log) {
  if (/LIBUSB_ERROR_ACCESS|Access denied|unable to claim|claimInterface|SecurityError/i.test(log)) {
    return 'The browser found the board but your computer\'s serial driver is holding it. On Linux, unload it with "sudo rmmod ftdi_sio" (it comes back on the next plug-in) or add a udev rule. On Windows, use Zadig to give interface 0 the WinUSB driver. On macOS, unplug other serial tools and try again. Or use the build script, which has no such problem.';
  }
  if (/No device|not found|unable to open|cable.*not/i.test(log)) {
    return 'No board answered. Check the USB cable carries data (some only charge), plug the board in, and press Flash again.';
  }
  if (/flash|verify|ID|JEDEC/i.test(log)) return 'The board answered but writing its flash failed. Unplug it, plug it back in, and try once more.';
  return 'Loading stopped. The log below shows how far it got.';
}

/**
 * Ask for the board (needs a click), then load the bitstream.
 * @param {{ board: object, bitstream: Uint8Array, keep?: boolean, onLog?: (s: string) => void }} o
 */
export async function flashBoard({ board, bitstream, keep = false, onLog = () => {} }) {
  // requestDevice has to be the first await after the click.
  await navigator.usb.requestDevice({ filters: board.loader.usb });
  const { runOpenFPGALoader } = await import(/* @vite-ignore */ `${location.origin}${base()}engines/openfpgaloader/bundle.js`);
  let log = '';
  const dec = new TextDecoder();
  const sink = (b) => { if (b) { const s = dec.decode(b, { stream: true }); log += s; onLog(s); } };
  const args = ['-b', board.loader.board, ...(keep && board.loader.keepArgs ? board.loader.keepArgs : board.loader.args), board.bitstream.file];
  try {
    await runOpenFPGALoader(args, { [board.bitstream.file]: bitstream }, { stdout: sink, stderr: sink });
    return { ok: true, log };
  } catch (e) {
    if (typeof e?.code !== 'number') log += `\n${e?.message ?? e}`;
    return { ok: false, log, advice: explainFlashError(log) };
  }
}
