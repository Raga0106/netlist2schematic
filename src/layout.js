// Search over rule-generated candidates; the score is measured on the finished, routed drawing. No randomness.
import { analyze, isTran, ctl, drn } from './analyze.js';
import { prepare, realize, estimate, backward } from './place.js';
import { route } from './route.js';
import { verify } from './scene.js';

const canMirror = it => (it.leaves?.length > 1 && !it.fold) || it.chain;
// The order of lines in a file means nothing, but ties in the rules are settled by it. So start from the names,
// scout a few fixed orders with little effort, and finish the most promising ones.
export function draw(cell, ast, opt = {}) {
  const nat = (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }) || JSON.stringify(a.pins).localeCompare(JSON.stringify(b.pins), 'en');
  const base = cell.devices.slice().sort(nat), nd = base.length;
  if (!nd) return null;
  const deal = seed => { const o = base.slice(); let r = seed; for (let j = nd - 1; j > 0; j--) { r = r * 48271 % 2147483647; const q = r % (j + 1); [o[j], o[q]] = [o[q], o[j]]; } return o; };
  const orders = nd > 30 ? [base] : [base, base.slice().reverse(), ...(nd <= 24 ? [11, 23, 37, 59, 71, 97] : [11]).map(deal)];
  const go = (devices, o) => drawOnce({ ...cell, devices }, ast, o), rank = sc => sc.total + (sc.check.ok ? 0 : 1e6);
  if (orders.length === 1) return go(base, opt); // large circuits: one fixed order
  const scouts = orders.map((o, i) => ({ o, i, v: rank(go(o, { ...opt, budget: 12, passes: 0 })) })).sort((a, b) => a.v - b.v || a.i - b.i);
  let best = null;
  for (const { o } of scouts.slice(0, 2)) { const sc = go(o, opt); if (!best || rank(sc) < rank(best) - 0.01) best = sc; }
  return best;
}
function drawOnce(cell, ast, opt = {}) {
  const A = analyze(cell, ast);
  if (!A.devs.length) return null;
  const plan = prepare(A), n = plan.items.length, nd = A.devs.length;
  let prm = { order: plan.items.map((_, i) => i), mirror: new Set(), flip: new Map(), tuck: new Set(plan.items.filter(i => i.hang).map(i => i.id)), gap: 3, rowGap: 4 };
  let spent = 0; // effort is counted in steps, not time, so the result never depends on machine speed
  const cheap = p => { spent += nd + 4; return estimate(realize(plan, p)); };
  // Sifting: move every item to its best slot, until nothing improves.
  let best = cheap(prm);
  const tryP = q => { if (spent > 60000) return false; const c = cheap(q); if (c < best - 1e-6) { best = c; prm = q; return true; } return false; };
  for (let pass = 0, go = true; go && pass < 6; pass++) {
    go = false;
    for (let it = 0; it < n; it++) {
      for (let to = 0; to < n; to++) {
        const o = prm.order.filter(i => i !== it); o.splice(to, 0, it);
        if (tryP({ ...prm, order: o })) go = true;
      }
      if (canMirror(plan.items[it])) { const m = new Set(prm.mirror); m.has(it) ? m.delete(it) : m.add(it); if (tryP({ ...prm, mirror: m })) go = true; }
    }
    for (let len = 2; len <= 3 && n < 30; len++) for (let a = 0; a + len <= n; a++) for (let to = 0; to <= n - len; to++) {
      const o = prm.order.slice(), seg = o.splice(a, len); o.splice(to, 0, ...seg);
      if (tryP({ ...prm, order: o })) go = true;
      if (tryP({ ...prm, order: (o.splice(to, len, ...seg.slice().reverse()), o) })) go = true;
    }
    if (n < 40) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const o = prm.order.slice(); [o[i], o[j]] = [o[j], o[i]]; if (tryP({ ...prm, order: o })) go = true; }
  }
  const turned = p => { const m = new Set(p.mirror); plan.items.forEach(it => { if (canMirror(it)) m.has(it.id) ? m.delete(it.id) : m.add(it.id); }); return { ...p, order: p.order.slice().reverse(), mirror: m }; };
  tryP(turned(prm));
  const folded = new Set(plan.items.flatMap(it => (it.fold || []).flatMap(s => s.devs.map(d => d.id))));
  // Refine on real drawings.
  let evals = 0;
  const budget = opt.budget ?? (nd <= 14 ? 260 : nd <= 30 ? 110 : nd <= 60 ? 30 : 6);
  let work = 0;
  const quick = opt.passes ?? (nd <= 16 ? 3 : 1), seen = new Map(); // the same placement comes up again and again
  const real = (p, passes = quick) => { evals++; const pl = realize(plan, p), k = passes + [...pl.geo.values()].map(g => `|${g.x},${g.y},${+!!g.flip},${+!!g.hang},${+!!g.down}`).join(''); let sc = seen.get(k); if (!sc) { sc = route(pl, { passes }); seen.set(k, sc); } work += sc.work; return sc; };
  let cur = real(prm);
  const flow = p => {
    const r = realize(plan, p);
    let v = estimate(r) * 0.4 + backward(r);
    for (const it of plan.items) v += it.hang ? (p.tuck.has(it.id) ? 0 : 25) : p.tuck.has(it.id) ? 6 : 0;
    for (const [d, g] of r.geo) if (isTran(d) && !d.flat && d.dp === undefined && d.xc === undefined) { // a gate faces whatever drives it
      const src = A.nets[d.pins[ctl(d)]].pins.filter(q => q.d !== d && (isTran(q.d) ? !q.d.flat && q.p === drn(q.d) : q.d.kind === 'x' && q.d.side.r.includes(q.p))).map(q => r.geo.get(q.d).x);
      if (src.length && src.every(x => (g.flip ? x < g.x : x > g.x))) v += 14;
    }
    for (const [u, l] of plan.next) if (isTran(u) && isTran(l) && !folded.has(u.id) && r.geo.get(u).flip !== r.geo.get(l).flip) v += 3; // one column, one side for its gates
    for (const it of plan.items) if (it.fold) { // gates of a folded-cascode branch face one way, and so do both tail sources
      const n = it.fold[0].devs.filter(d => r.geo.get(d).flip).length;
      v += 8 * Math.min(n, it.fold[0].devs.length - n);
    } else if (it.quad) {
      const t = it.tails.flatMap(s => s.devs.filter(isTran)).map(d => r.geo.get(d).flip);
      v += 6 * t.filter(f => !f).length; // tail gates look towards the branches on the right
    }
    for (const it of plan.items) if (it.quad || it.split) { // the non-inverting input is the one on the left
      const [a, b] = [it.leaves[0], it.leaves[3]].map(q => q.devs.find(d => d.dp !== undefined)).sort((p, q) => r.geo.get(p).x - r.geo.get(q).x).map(d => A.nets[d.pins[ctl(d)]].name);
      if (/([-n]|minus|neg)!?$/i.test(a) && /([+p]|plus|pos)!?$/i.test(b)) v += 30;
    }
    return v;
  };
  let curS = cur.score + flow(prm);
  const accept = q => { if (evals >= budget || work > 5e6) return false; const s = real(q), v = s.score + flow(q); if (v < curS - 0.01) { cur = s; curS = v; prm = q; return true; } return false; };
  for (const it of plan.items) if (it.fold || it.quad) { // try whole branches turned round, and both tails together
    const all = (ds) => { const f = new Map(prm.flip); ds.filter(isTran).forEach(d => f.set(d.id, !cur.geo.get(d).flip)); return { ...prm, flip: f }; };
    accept(all((it.fold || it.tails).flatMap(s => s.devs)));
  }
  accept(turned(prm)); // the whole sheet seen from behind
  for (const [g, r] of [[3, 6], [5, 4], [5, 6]]) if (nd > 5) accept({ ...prm, gap: g, rowGap: r });
  for (let go = true; go && evals < budget && work <= 5e6;) {
    go = false;
    if (n < 16) for (let i = 0; i < n; i++) for (let to = 0; to < n; to++) if (Math.abs(to - i) > 1) { const o = prm.order.filter(x => x !== prm.order[i]); o.splice(to, 0, prm.order[i]); if (accept({ ...prm, order: o })) go = true; }
    for (let i = 0; i + 1 < n; i++) { const o = prm.order.slice(); [o[i], o[i + 1]] = [o[i + 1], o[i]]; if (accept({ ...prm, order: o })) go = true; }
    for (const it of plan.items) if (canMirror(it)) { const m = new Set(prm.mirror); m.has(it.id) ? m.delete(it.id) : m.add(it.id); if (accept({ ...prm, mirror: m })) go = true; }
    for (const it of plan.items.filter(i => i.type === 'flat' && !isTran(i.devs[0])).sort((a, b) => (b.devs[0].kind === 'c') - (a.devs[0].kind === 'c'))) { const t = new Set(prm.tuck); t.has(it.id) ? t.delete(it.id) : t.add(it.id); if (accept({ ...prm, tuck: t })) go = true; }
    for (const it of plan.items) if (it.fold) for (const d of it.fold[0].devs) { // mirrored branches turn together
      const e = it.fold[1].devs.find(q => q.row === d.row && isTran(q)), f = new Map(prm.flip);
      if (!isTran(d) || !e) continue;
      for (const q of [d, e]) f.set(q.id, !cur.geo.get(q).flip);
      if (accept({ ...prm, flip: f })) go = true;
    }
    for (const d of A.devs) if (isTran(d) && d.dp === undefined && d.xc === undefined && !d.flat && !folded.has(d.id)) {
      const now = cur.geo.get(d).flip, f = new Map(prm.flip); f.set(d.id, !now);
      if (accept({ ...prm, flip: f })) go = true;
    }
  }
  const last = opt.passes ?? (nd > 25 ? 2 : 3);
  let sc = quick === last ? cur : real(prm, last);
  if (cur.score < sc.score) sc = cur;
  for (let g = 0; sc.failed && g < 3; g++) { prm = { ...prm, gap: prm.gap + 3, rowGap: prm.rowGap + 2 }; sc = real(prm, last); }
  sc.check = verify(sc); sc.evals = evals; sc.work = work; sc.spent = spent; sc.prm = prm; sc.total = sc.score + flow(prm);
  return sc;
}
