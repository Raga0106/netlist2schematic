// Moving parts and wires by hand must never change the circuit.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { handle } from '../src/handle.js';
const text = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const ldo = text('../examples/19-ldo-fc.sp'), go = (m = {}) => handle({ id: 1, text: ldo, ...m });
const of = (st, net) => JSON.stringify(st.wires.filter(w => w.net === net)), mk = (st, net, type) => st.marks.findIndex(m => m.net === net && m.type === type);

test('a part moves, everything else stays', () => {
  const a = go().state, [x, y] = a.pos.CL, b = go({ from: a, op: { part: 'CL', to: [x + 6, y] } });
  assert.ok(b.check.ok); assert.deepEqual(b.state.pos, { ...a.pos, CL: [x + 6, y] }); assert.equal(of(b.state, 'v1'), of(a, 'v1'));
  assert.equal(go().svg, go({ from: a }).svg, 'putting a drawing back gives the same drawing');
});
test('a part dropped on another slides beside it', () => {
  const a = go().state, b = go({ from: a, op: { part: 'CL', to: a.pos.MP } });
  assert.ok(b.check.ok); assert.deepEqual(b.state.pos.MP, a.pos.MP); assert.notDeepEqual(b.state.pos.CL, a.pos.MP);
});
test('a supply symbol moves with its part, and joins the rail when dropped on it', () => {
  const a = go().state, i = mk(a, 'vdd', 'supply'), m = a.marks[i], b = go({ from: a, op: { mark: i, by: [3, 0] } });
  assert.ok(b.check.ok); const q = b.state.marks[mk(b.state, 'vdd', 'supply')]; assert.deepEqual([q.x, q.y], [m.x + 3, m.y]);
  const c = go({ from: b.state, op: { part: 'MD', to: [a.pos.MD[0] + 1, a.pos.MD[1]] } }), r = c.state.marks[mk(c.state, 'vdd', 'supply')]; assert.ok(c.check.ok); assert.deepEqual([r.x, r.y], [q.x + 1, q.y]);
  const n = st => st.marks.filter(k => k.net === 'vdd' && k.type === 'rail').length, y = a.marks.find(k => k.net === 'vdd' && k.type === 'rail').y, d = go({ from: a, op: { mark: i, by: [0, y - m.y] } });
  assert.ok(d.check.ok); assert.equal(mk(d.state, 'vdd', 'supply'), -1); assert.equal(n(d.state), n(a) + 1);
});
test('rails move up and down but never enter the circuit', () => {
  const a = go().state, y = st => st.marks.find(m => m.net === 'vdd' && m.type === 'rail').y, up = go({ from: a, op: { rail: 't', by: [0, -5] } });
  assert.ok(up.check.ok); assert.equal(y(up.state), y(a) - 5); assert.deepEqual(up.state.pos, a.pos);
  const into = go({ from: a, op: { rail: 't', by: [0, 30] } }); assert.ok(into.check.ok); assert.ok(y(into.state) < a.pos.M2A[1] - 3);
});
test('every wire and part of the examples can be pushed about without breaking a connection', () => {
  let n = 0, done = 0;
  for (const f of fs.readdirSync('examples').filter(f => /^(01|02|06|09|13|19)/.test(f))) {
    const t = fs.readFileSync('examples/' + f, 'utf8'), g = m => handle({ id: 1, text: t, ...m }); let st = g({}).state;
    for (let i = 0; i < 14; i++) {
      const w = st.wires[(i * 7) % st.wires.length], names = Object.keys(st.pos), p = names[(i * 5) % names.length];
      const r = g({ from: st, op: i % 3 ? { wire: w, by: [2, -2, 5, -3][i % 4] } : { part: p, to: [st.pos[p][0] + [4, -6, 8][i % 3 + (i % 2)], st.pos[p][1] + (i % 5) - 2] } }); n++;
      if (r.refused) continue; // refused is allowed, wrong is not
      assert.ok(r.svg, r.message); assert.deepEqual(r.check.problems, [], f); assert.ok(r.check.ok); st = r.state; done++;
    }
  }
  assert.ok(done > n * 0.6, `${done} of ${n} moves accepted`); console.log(`${done} of ${n} moves accepted`);
});
test('every part can be mirrored in place, and mirrored back', () => {
  let n = 0; const refused = [], done = new Set();
  for (const f of fs.readdirSync('examples').map(f => 'examples/' + f)) {
    const t = fs.readFileSync(f, 'utf8');
    for (const { key } of handle({ id: 1, text: t }).cells) {
      const same = key === 'top' ? f : key.replace(/^s:/, ''); if (done.has(same)) continue; done.add(same); // several files hold the same cells
      const g = m => handle({ id: 1, text: t, cell: key, ...m }), a = g(); 
      for (const name in a.state.pos) {
        const b = g({ from: a.state, op: { part: name, mirror: true } }); n++;
        if (b.refused) { refused.push(f + ' ' + name); continue; }
        assert.ok(b.svg, b.message); assert.ok(b.check.ok, `${f} ${name}: ${b.check.problems}`); assert.equal(b.state.flip[name], !a.state.flip[name]);
        const c = g({ from: b.state, op: { part: name, mirror: true } });
        if (!c.refused && String(b.state.pos[name]) === String(a.state.pos[name])) assert.deepEqual([c.state.pos, c.state.flip], [a.state.pos, a.state.flip]);
        const moved = Object.keys(a.state.pos).filter(k => k !== name && String(a.state.pos[k]) !== String(b.state.pos[k])); assert.deepEqual(moved, []);
      }
    }
  }
  console.log(`${n} mirrored, refused: ${refused.join(', ') || 'none'}`); assert.ok(refused.length < n * 0.03);
});
test('every symbol, name and rail of the examples can be pushed about without breaking a connection', () => {
  let n = 0, done = 0; const seen = new Set();
  for (const f of fs.readdirSync('examples').map(f => 'examples/' + f)) {
    const t = fs.readFileSync(f, 'utf8');
    for (const { key } of handle({ id: 1, text: t }).cells) {
      const same = key === 'top' ? f : key; if (seen.has(same)) continue; seen.add(same);
      const g = m => handle({ id: 1, text: t, cell: key, ...m }), a = g().state; let st = a;
      const ops = a.marks.flatMap((m, i) => (m.type === 'rail' ? [] : [i])).slice(0, 12).map((i, j) => ({ mark: i, by: [[3, 2], [-4, 0], [0, -5], [7, 6]][j % 4] })).concat([{ rail: 't', by: [0, -4] }, { rail: 'b', by: [5, 3], end: 'x2' }, { rail: 'b', by: [0, -9] }]);
      for (const [j, op] of ops.entries()) {
        if (op.rail && !a.marks.some(m => m.type === 'rail')) continue;
        if (op.mark !== undefined && st.marks[op.mark]?.type === 'rail') continue;
        const r = g({ from: st, op }); n++;
        if (r.refused) continue;
        assert.ok(r.svg, `${f} ${r.message}`); assert.ok(r.check.ok, `${f}: ${r.check.problems}`); assert.deepEqual(r.state.pos, st.pos); st = r.state; done++;
        if (j % 4 === 3) { const p = Object.keys(st.pos)[j % Object.keys(st.pos).length], q = g({ from: st, op: { part: p, to: [st.pos[p][0] + 3, st.pos[p][1]] } }); if (!q.refused) { assert.ok(q.svg, `${f} ${q.message}`); assert.ok(q.check.ok); st = q.state; } }
      }
    }
  }
  console.log(`${done} of ${n} symbol and rail moves accepted`); assert.ok(done > n * 0.8);
});
