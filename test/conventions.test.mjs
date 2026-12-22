// Drawing conventions taken from published schematics.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { parse } from '../src/parse.js'; import { draw } from '../src/layout.js'; import { handle } from '../src/handle.js';
const load = (f, cell) => { const a = parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8')); return draw(a.subckts[cell], a); };
const top = f => { const a = parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8')); return draw(a.top, a); };
const at = s => { const m = {}; for (const [d, g] of s.geo) m[d.name] = g; return m; };

const good = s => { assert.ok(s.check.ok, s.check.problems.join()); assert.equal(s.stats.overText, 0); return at(s); };
const level = (p, ...n) => n.forEach(x => assert.equal(p[x].y, p[n[0]].y, `${x} level with ${n[0]}`));
const order = (p, ...n) => n.forEach((x, i) => i && assert.ok(p[n[i - 1]].x < p[x].x, `${n[i - 1]} left of ${x}`));
const column = (p, ...n) => n.forEach((x, i) => i && (assert.equal(p[x].x, p[n[0]].x), assert.ok(p[n[i - 1]].y < p[x].y, `${n[i - 1]} above ${x}`)));
const facing = (p, l, r) => { level(p, l, r); order(p, l, r); assert.ok(p[l].flip && !p[r].flip, `${l} and ${r} face each other`); };

test('complementary inputs: all four on one level, output stage right', () => {
  let p = good(load('../examples/16-vcda.sp', 'vcda')); level(p, 'M1a', 'M1b', 'M2a', 'M2b');
  p = good(load('../examples/17-class-ab.sp', 'class_ab')); level(p, 'M1', 'M2', 'M3', 'M4'); order(p, 'M4', 'M2', 'M1', 'M3', 'M11', 'M12', 'M25'); level(p, 'M19', 'M20'); level(p, 'M27', 'M28'); column(p, 'M25', 'M26');
});
test('recycling folded cascode: split inputs level, own loads inside', () => {
  const p = good(load('../examples/18-recycling-fc.sp', 'rfc_ota'));
  level(p, 'M1A', 'M1B', 'M2A', 'M2B'); order(p, 'M1A', 'M1B', 'M2B', 'M2A', 'M9', 'M10'); column(p, 'M1B', 'M12', 'M4A'); column(p, 'M2B', 'M11', 'M3A');
});
test('LDO drawn from transistors: input pair, cascodes, pass device, load from left to right', () => {
  const s = load('../examples/19-ldo-fc.sp', 'ldo_fc'), p = good(s);
  order(p, 'M1B', 'M1A', 'M2A', 'M2B', 'MP', 'CL'); column(p, 'MP', 'Rf1', 'Rf2'); assert.ok(p.MC.x < p.MP.x && p.MP.y < p.MC.y);
  const t = s.A.structures.map(q => q.type); assert.ok(t.some(x => x.includes('Miller')) && t.some(x => x.includes('去耦')));
});
test('three-stage amplifier: stages follow the signal', () => {
  order(good(load('../examples/20-three-stage.sp', 'nmc')), 'M1', 'M2', 'M5', 'M7', 'M9', 'CL');
});
test('signal sources stand left', () => { const p = good(top('../examples/12-sallenkey.sp')); order(p, 'V1', 'R1', 'R2', 'X1'); });
test('MOS capacitors keep every connection', () => {
  const one = (l) => { const a = parse(`.subckt c a out vdd vss\nM1 out a vss vss nch W=1u L=1u\nM2 out a vdd vdd pch W=1u L=1u\n${l}\n.ends`); return draw(a.subckts.c, a); };
  let s = one('MC vss vdd vss vss nch W=9u L=9u'); assert.ok(s.check.ok, s.check.problems.join()); assert.equal(s.A.devs[2].moscap, 'nmos'); assert.ok(!s.A.devs[2].flat);
  s = one('MC out a out vss nch W=9u L=9u'); assert.ok(s.check.ok, s.check.problems.join()); assert.equal(s.A.devs[2].bulk, 'hidden');
  s = one('MC out a out a nch W=9u L=9u'); assert.ok(s.check.ok, s.check.problems.join()); assert.equal(s.A.devs[2].moscap, undefined); // odd bulk: stay a transistor and show it
});
test('a MOS capacitor at the edge of the sheet keeps the routing grid whole', () => {
  // Its body is not a whole number of units tall; this once made the wire search run away.
  for (const t of ['MC a b a a nch W=1u L=1u\nR1 a b 1k', 'MC a b a a pch W=1u L=1u\nMD b a b b nch W=1u L=1u\nR1 a c 1k\nR2 c b 1k']) {
    const a = parse(`.subckt c a b\n${t}\n.ends`), s = draw(a.subckts.c, a); assert.ok(s.check.ok, s.check.problems.join());
    for (const w of s.wires) for (const v of [w.x1, w.y1, w.x2, w.y2]) assert.ok(Number.isInteger(v));
  }
});
test('net names never overlap each other', () => {
  for (const f of ['02-miller.sp', '03-folded.sp', '16-vcda.sp', '19-ldo-fc.sp']) {
    const r = handle({ id: 1, text: fs.readFileSync(new URL('../examples/' + f, import.meta.url), 'utf8'), names: true });
    const t = [...r.svg.matchAll(/class="nn"[^>]* x="([\d.-]+)" y="([\d.-]+)" text-anchor="(\w+)">([^<]*)/g)].map(m => { const w = m[4].length * 5.2, x = +m[1] - (m[3] === 'middle' ? w / 2 : 0); return [x, +m[2] - 8, x + w, +m[2]]; });
    assert.ok(t.length > 1);
    for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) { const [a, b] = [t[i], t[j]]; assert.ok(!(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]), f); }
  }
});
test('the order of lines in the file does not change the drawing', () => {
  for (const [f, cell] of [['../examples/03-folded.sp', 'folded'], ['../examples/09-sram6t.sp', 'sram6t'], ['../examples/12-sallenkey.sp', null], ['../examples/13-fdamp.sp', 'fda']]) {
    const go = turn => { const a = parse(fs.readFileSync(new URL(f, import.meta.url), 'utf8')), c = cell ? a.subckts[cell] : a.top; turn(c.devices); return JSON.stringify(Object.entries(at(draw(c, a))).map(([n, g]) => [n, g.x, g.y, !!g.flip]).sort()); };
    const one = go(() => {}); assert.equal(go(d => d.reverse()), one, f); assert.equal(go(d => d.push(...d.splice(0, 3))), one, f);
  }
});
