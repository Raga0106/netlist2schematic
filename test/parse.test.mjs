import test from 'node:test'; import assert from 'node:assert/strict';
import { parse } from '../src/parse.js'; import { handle } from '../src/handle.js';
const one = t => parse('* t\n' + t).top.devices[0];
test('continuation lines, mixed case, trailing comments', () => {
  const a = parse('* t\nm1 OUT in\n+ GND gnd NMOS w=1u ; hi\n+ l = 2u\nR1 out Vdd 1k $ load\n');
  assert.deepEqual(a.top.devices[0].pins, { d: 'out', g: 'in', s: 'gnd', b: 'gnd' });
  assert.equal(a.top.devices[0].value, '1u/2u'); assert.deepEqual(a.top.devices[1].pins, { 1: 'out', 2: 'vdd' }); assert.deepEqual(a.warnings, []);
});
test('foundry transistors wrapped as X are MOS', () => { const d = one('XM1 d g s b sky130_fd_pr__pfet_01v8 L=0.15 W=1'); assert.equal(d.kind, 'pmos'); assert.equal(d.pins.g, 'g'); });
test('.model decides polarity', () => { assert.equal(one('M1 a b c d foo\n.model foo pmos(vto=-1)').kind, 'pmos'); assert.equal(one('Q1 c b e 2N3906\n.model 2N3906 PNP').kind, 'pnp'); });
test('CDL: slash, $PINS and PININFO', () => {
  const a = parse('.SUBCKT inv A Y\n*.PININFO A:I Y:O\nMN Y A gnd! gnd! nch\n.ENDS\nXI0 n1 n2 / inv\nXI1 inv $PINS A=n2 Y=n3\n');
  assert.deepEqual(a.top.devices.map(d => d.pins), [{ A: 'n1', Y: 'n2' }, { A: 'n2', Y: 'n3' }]); assert.deepEqual(a.subckts.inv.dirs, { a: 'in', y: 'out' });
});
test('first line may be a title', () => assert.equal(parse('My amplifier v2\nR1 a b 1k').warnings.length, 0));
test('page answers for empty, junk, unknown block and broken lines', () => {
  assert.match(handle({ id: 1, text: '' }).message, /貼上/); assert.match(handle({ id: 1, text: '* only\n* comments' }).message, /找不到/); assert.ok(handle({ id: 1, text: 'hello <b>world</b>\n???' }).message);
  const r = handle({ id: 1, text: '* t\nX1 a b c mystery\nM1 a b\nR1 a 0 1k' }); assert.ok(r.check.ok); assert.equal(r.warnings.length, 2);
});
test('names are escaped in the drawing', () => { const r = handle({ id: 1, text: '* t\nR<img> a 0 1k\nR2 a 0 <script>' }); assert.ok(!/<img|<script/.test(r.svg)); });
