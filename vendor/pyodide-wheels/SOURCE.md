# Pyodide wheels for gowin_pack

`gowin_pack` (Apycula, MIT) is Python. In the browser it runs in the Pyodide that
`scripts/pyodide-assets.mjs` already self-hosts for the cocotb course, and it needs
these packages built for that exact Pyodide. They aren't published on npm or PyPI,
so they are kept here and copied to `public/engines/nextpnr-gowin/wheels/` by
`scripts/copy-engines.mjs`, which checks each one against the SHA-256 in
`node_modules/pyodide/pyodide-lock.json` and stops the build if they disagree.

| wheel | licence |
|---|---|
| micropip-0.11.1-py3-none-any.whl | MPL-2.0 |
| numpy-2.4.6-cp314-cp314-pyemscripten_2026_0_wasm32.whl | BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0 |
| msgspec-0.20.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl | BSD-3-Clause |

Source: the Pyodide 314.0.8 release, `pyodide-314.0.8.tar.bz2` on
https://github.com/pyodide/pyodide/releases/tag/314.0.8 (the full distribution).

## After a Pyodide upgrade

The build will fail with "doesn't match pyodide's lock file". Refresh the wheels
from the matching release (replace VERSION), then update the file names in
`WHEELS` in `src/fpga/engines.js`:

```sh
VERSION=314.0.8
curl -L https://github.com/pyodide/pyodide/releases/download/$VERSION/pyodide-$VERSION.tar.bz2 \
  | tar xjf - --wildcards 'pyodide/numpy-*.whl' 'pyodide/msgspec-*.whl' 'pyodide/micropip-*.whl'
mv pyodide/*.whl vendor/pyodide-wheels/ && rmdir pyodide
```
