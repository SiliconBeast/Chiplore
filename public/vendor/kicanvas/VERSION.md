# Local changes to kicanvas.js

- Chiplore patch: the Google Fonts stylesheet link (Material Symbols Outlined + Nunito) now points to
  `fonts/fonts.css`, self-hosted from @fontsource (SIL OFL 1.1, licences in `fonts/`).
  Re-apply after rebuilding KiCanvas: search kicanvas.js for `fonts.googleapis.com`.
- Chiplore patch: `kc-ui-icon` builds its sprite `<svg><use>` with DOM calls. Its template put a
  `$$:0:$$` placeholder in `xlink:href`, which the browser fetched as a relative URL (a 404 on every page
  with a board). Search kicanvas.js for `createElementNS("http://www.w3.org/2000/svg","use")`.
- Chiplore patch: board colours. `chiplore-theme.js` (next to the bundle) holds the Chiplore theme as plain
  CSS colours; `node scripts/patch-kicanvas-theme.mjs` makes kicanvas.js import it, registers it as the
  default theme, and makes the WebGL clear colour follow the theme's background (upstream left it black).
  Re-apply after rebuilding KiCanvas: run that script. It stops with an error if the code it looks for moved.
