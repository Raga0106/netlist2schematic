// node build.mjs → netlist2schematic.html (single file, no dependencies)
import fs from 'fs';
const mods = ['parse', 'analyze', 'geom', 'place', 'route', 'scene', 'layout', 'edit', 'handle'];
const js = mods.map(m => fs.readFileSync(`src/${m}.js`, 'utf8').replace(/^import .*$/gm, '').replace(/^export \{.*$/gm, '').replace(/^export /gm, '')).join('\n');
new Function(js);
const ex = fs.readdirSync('examples').sort().map(f => { const text = fs.readFileSync('examples/' + f, 'utf8'); return { title: text.split('\n')[0].replace(/^\*\s*/, ''), text }; });
const put = (s, k, v) => { if (!s.includes(k)) throw Error(k); return s.replace(k, () => v); };
let html = fs.readFileSync('src/app.html', 'utf8');
html = put(html, '/*ENGINE*/', js.replace(/<\/script/gi, '<\\/script'));
html = put(html, '/*EXAMPLES*/[]', JSON.stringify(ex).replace(/</g, '\\u003c'));
fs.writeFileSync('netlist2schematic.html', html);
console.log('netlist2schematic.html', (html.length / 1024).toFixed(0) + ' KB');
