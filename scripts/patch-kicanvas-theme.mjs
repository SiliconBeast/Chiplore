// Gives the vendored KiCanvas bundle Chiplore's board colours (public/vendor/kicanvas/chiplore-theme.js).
// Safe to run twice. Run it again after rebuilding KiCanvas (docs/tracks.md); it stops with an error if
// the minified code it looks for has changed, so a rebuild can't silently lose the theme.
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../public/vendor/kicanvas/kicanvas.js', import.meta.url);
let js = readFileSync(file, 'utf8');

function patch(name, mark, find, make) {
  if (js.includes(mark)) return console.log(`  ${name}: already there`);
  const m = js.match(find);
  if (!m) throw new Error(`KiCanvas changed: "${name}" not found. Patch by hand (public/vendor/kicanvas/VERSION.md).`);
  js = js.replace(m[0], make(m));
  console.log(`  ${name}: done`);
}

// The colour class: whatever the minifier named the class that has static from_css.
const color = js.match(/var (\w+)=class s\{constructor\(e,t,r,i=1\)\{this\.r=e;this\.g=t;this\.b=r;this\.a=i\}static\{c\(this,"Color"\)\}/);
if (!color) throw new Error('KiCanvas changed: Color class not found. Patch by hand (public/vendor/kicanvas/VERSION.md).');
const C = color[1];

// 1. Register the theme. KiCanvas keeps its themes (Witch Hazel, KiCad) in a list. Its default is
// Witch Hazel, and <kicanvas-embed theme="..."> never reaches the inner viewer (which falls back to the
// default or the reader's saved choice), so Chiplore becomes the default and comes first in the settings
// panel's list. A reader can still pick another theme there.
patch('register theme', '/* chiplore-theme */',
  /var (\w+)=\[(\w+),(\w+)\],(\w+)=new Map\(\1\.map\(s=>\[s\.name,s\]\)\),(\w+)=\{default:\2,/,
  (m) => `/* chiplore-theme */function chiploreTheme(o){return typeof o=="string"?${C}.from_css(o):Object.fromEntries(Object.entries(o).map(([k,v])=>[k,k==="name"||k==="friendly_name"?v:chiploreTheme(v)]))}`
    + `var ${m[1]}=[chiploreTheme(chiploreThemeSrc),${m[2]},${m[3]}],${m[4]}=new Map(${m[1]}.map(s=>[s.name,s])),${m[5]}={default:${m[1]}[0],`);
if (!js.startsWith('import chiploreThemeSrc')) js = `import chiploreThemeSrc from "./chiplore-theme.js";${js}`;

// 2. Paint the theme's background. Upstream only sets it as the canvas's CSS colour; the WebGL clear
// colour stays the black it started with, so every theme's ground came out black.
patch('background clear colour', '/* chiplore-bg */',
  /set background_color\(e\)\{this\.#t=e,this\.canvas\.style\.backgroundColor=this\.background_color\.to_css\(\)\}/,
  (m) => `${m[0].slice(0, -1)},this.gl?.clearColor(...e.to_array())/* chiplore-bg */}`);

writeFileSync(file, js);
