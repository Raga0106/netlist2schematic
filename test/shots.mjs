// node test/shots.mjs <outdir> [filter] — draw every example to SVG and print a summary
import fs from 'fs'; import { parse } from '../src/parse.js'; import { draw } from '../src/layout.js'; import { render } from '../src/scene.js';
const [, , out, filter = ''] = process.argv; fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync('examples').filter(f => f.includes(filter))) {
  const a = parse(fs.readFileSync('examples/' + f, 'utf8'));
  for (const c of [a.top, ...Object.values(a.subckts)]) if (c.devices.length) {
    const t = Date.now(), s = draw(c, a);
    fs.writeFileSync(`${out}/${f.slice(0, 2)}-${c.name}.svg`, render(s, { netNames: false }).svg);
    console.log(f, c.name, s.check.ok ? 'OK' : 'BAD ' + s.check.problems.slice(0, 3).join('; '), s.score.toFixed(0), JSON.stringify(s.stats), s.evals, Date.now() - t + 'ms');
  }
}
