import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs';
import { parse } from '../src/parse.js'; import { draw } from '../src/layout.js'; import { render, verify } from '../src/scene.js';
const cells = fs.readdirSync('examples').flatMap(f => { const a = parse(fs.readFileSync('examples/' + f, 'utf8')); return [a.top, ...Object.values(a.subckts)].filter(c => c.devices.length).map(c => [f, c, a]); });
for (const [f, c, a] of cells) test(`${f} ${c.name}`, () => {
  const s = draw(c, a); assert.deepEqual(s.check.problems, []); assert.equal(s.stats.overText, 0);
  assert.equal(render(s).svg, render(draw(c, a)).svg, 'same input, same drawing');
});
const ota = () => { const a = parse(fs.readFileSync('examples/01-ota5t.sp', 'utf8')); return draw(a.subckts.ota5t, a); };
test('conventions: symmetric pair over a centred tail, supply on top', () => {
  const s = ota(), g = Object.fromEntries([...s.geo].map(([d, p]) => [d.name, p]));
  assert.equal(g.M1.y, g.M2.y); assert.equal(g.M5.x * 2, g.M1.x + g.M2.x); assert.equal(g.M3.x, g.M1.x); assert.ok(g.M3.y < g.M1.y && g.M1.y < g.M5.y); assert.ok(!g.M1.flip && g.M2.flip);
});
test('the checker notices a missing wire, a false short and a wrong label', () => {
  let s = ota(); s.wires.splice(s.wires.findIndex(w => w.net === 'tail'), 1); assert.ok(!verify(s).ok);
  s = ota(); const g = [...s.geo]; const m1 = g.find(q => q[0].name === 'M1')[1], m5 = g.find(q => q[0].name === 'M5')[1]; s.wires.push({ x1: m1.x - 3, y1: m1.y, x2: m1.x - 3, y2: m5.y, net: 'inp' }, { x1: m1.x - 3, y1: m5.y, x2: m5.x - 3, y2: m5.y, net: 'inp' }); assert.ok(!verify(s).ok);
  s = ota(); s.marks.find(m => m.name === 'inp').name = 'inn'; assert.ok(!verify(s).ok);
});
