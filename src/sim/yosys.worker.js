// Web Worker that owns the Yosys WASM instance. Messages:
//   in:  { id, url, files, args }
//   out: { type: 'progress', done, total } | { type: 'result', id, code, files, log } | { type: 'fatal', id, message }
let mod = null;

async function load(url) {
  if (!mod) mod = import(/* @vite-ignore */ url);
  return mod;
}

self.onmessage = async (e) => {
  const { id, url, files, args } = e.data;
  let log = '';
  const dec = new TextDecoder();
  const sink = (b) => { if (b) log += dec.decode(b, { stream: true }); };
  try {
    const { runYosys } = await load(url);
    try {
      const out = await runYosys(args, files, {
        stdout: sink,
        stderr: sink,
        fetchProgress: ({ doneLength, totalLength }) => self.postMessage({ type: 'progress', done: doneLength, total: totalLength }),
      });
      self.postMessage({ type: 'result', id, code: 0, files: out, log });
    } catch (err) {
      if (err && typeof err.code === 'number') self.postMessage({ type: 'result', id, code: err.code, files: err.files ?? {}, log });
      else throw err;
    }
  } catch (err) {
    mod = null;
    self.postMessage({ type: 'fatal', id, message: String(err?.message ?? err) });
  }
};
