import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'fs';
import { parse } from '../src/parse.js'; import { handle } from '../src/handle.js'; import { draw } from '../src/layout.js';
const ota = `// Cell name: amp
subckt amp inn inp out inh_bulk_n
    M1 (x inn t inh_bulk_n) nch18 w=4u l=180.0n as=1e-12 \\
        ad=1e-12 m=1 region=sat
    M2 (out inp t inh_bulk_n) nch18 w=4u l=180.0n m=1 region=sat
    M3 (x x vdd! vdd!) pch18 w=(8u) l=180.0n m=1 region=sat
    M4 (out x vdd! vdd!) pch18 w=(8u) l=180.0n m=1 region=sat
    M5 (t vb 0 gnd!) nch18 w=2u l=360.0n m=2 region=sat
    M6 (vb vb 0 gnd!) nch18 w=2u l=360.0n m=2 region=sat
    R0 (vdd! vb) resistor r=20K
`;
test('Spectre subcircuit without an ends line, with continued lines', () => {
  const c = parse(ota).subckts.amp; assert.equal(c.devices.length, 7); assert.deepEqual(c.ports, ['inn', 'inp', 'out', 'inh_bulk_n']);
  assert.equal(c.devices[0].value, '4u/180n'); assert.deepEqual(c.devices[4].pins, { d: 't', g: 'vb', s: '0', b: 'gnd!' });
  const r = handle({ id: 1, text: ota }); assert.ok(r.check.ok, r.check?.problems?.join()); assert.equal(r.check.devices, 7);
});
test('0 and gnd! stay separate nets', () => { const a = parse(ota), s = draw(a.subckts.amp, a); assert.equal(s.A.ground, '0'); assert.ok(s.check.ok); assert.notEqual(s.A.nets['0'], s.A.nets['gnd!']); });
test('Spectre top level: sources, passives, blocks, escapes, comments, language switch', () => {
  const a = parse(`// Generated for: spectre
simulator lang=spectre
global 0 vdd!
parameters vb=0.9
include "models.scs" section=tt
subckt inv A Y
    MN (Y A 0 0) nch w=(1u) l=180.00n
    MP (Y A vdd! vdd!) pch w=(2u) l=180.00n
ends inv
I0 (net\\<0\\> out) inv
V0 (vdd! 0) vsource dc=1.8 type=dc
I5 (vdd! b) isource dc=10u type=dc
R0 (out b) resistor r=1K
C0 (b 0) capacitor c=1p
E0 (z 0 out b) vcvs gain=10
Q0 (z b 0 0) npn2 area=1
simulatorOptions options reltol=1e-3
tran tran stop=1u errpreset=moderate
saveOptions options save=allpub
simulator lang=spice
R9 z 0 5k
`);
  assert.deepEqual(a.warnings, []);
  assert.deepEqual(a.top.devices.map(d => d.kind), ['x', 'v', 'i', 'r', 'c', 'x', 'npn', 'r']);
  assert.deepEqual(a.top.devices[0].pins, { A: 'net<0>', Y: 'out' }); assert.equal(a.top.devices[3].value, '1K'); assert.equal(a.subckts.inv.devices[0].value, '1u/180n');
});
