// Rule-based placement. prepare() derives everything independent of x; realize() turns an ordering into coordinates.
import { isTran, isMos, isP, ctl, src, drn, pairInput } from './analyze.js';
import { shape, extent, blockSize, textW } from './geom.js';

export function prepare(A) {
  const { nets, vert, flat, blocks, rail, devs } = A;
  const up = d => d.pins[d.path[0]], lo = d => d.pins[d.path[1]];
  const above = {}, below = {}; // per net: devices ending on it from above / starting below it
  for (const d of vert) { (above[lo(d)] ||= []).push(d); (below[up(d)] ||= []).push(d); }
  const U = n => (rail(n) ? [] : above[n] || []), L = n => (rail(n) ? [] : below[n] || []);

  // Rows: P-type hangs from the supply, N-type stands on ground.
  const depth = (get) => {
    const memo = new Map(), st = new Set();
    const f = d => {
      if (memo.has(d)) return memo.get(d);
      if (st.has(d)) return 0;
      st.add(d);
      const v = Math.max(0, ...get(d).filter(q => q.dc && q !== d && !st.has(q)).map(q => 1 + f(q)));
      st.delete(d); memo.set(d, v);
      return v;
    };
    return f;
  };
  const du = depth(d => U(up(d))), dl = depth(d => L(lo(d)));
  const K = Math.max(1, ...vert.map(d => (d.dc ? du(d) + dl(d) + 1 : 1)));
  for (const d of vert) {
    const top = du(d), bot = K - 1 - dl(d);
    if (rail(up(d)) === 'p' && rail(lo(d)) === 'g') d.row = K - 1;
    else if (rail(up(d)) === 'p') d.row = 0;
    else if (rail(lo(d)) === 'g') d.row = K - 1;
    else if (isTran(d)) d.row = isP(d) ? top : bot;
    else d.row = top < dl(d) ? top : bot;
  }
  const partner = d => devs[d.dp ?? d.xc];
  for (const d of vert) if (partner(d) && !partner(d).flat) d.row = isP(d) ? Math.max(d.row, partner(d).row) : Math.min(d.row, partner(d).row);

  // A lone transistor on a rail moves level with the one it shares its gate with, so the gate line runs straight.
  for (const d of vert) if (isTran(d) && !partner(d) && rail(d.pins[src(d)]) && d.pins[drn(d)] !== d.pins[ctl(d)] && !rail(d.pins[ctl(d)])) {
    const same = nets[d.pins[ctl(d)]].pins.filter(q => q.d !== d && isTran(q.d) && !q.d.flat && q.p === ctl(q.d) && isP(q.d) === isP(d)).map(q => q.d);
    if (!same.length || same.some(q => q.row === d.row)) continue;
    const r = same[0].row, near = isP(d) ? L(lo(d)) : U(up(d));
    if (same.every(q => q.row === r) && near.every(q => (isP(d) ? q.row > r : q.row < r))) d.row = r;
  }

  // Strands (columns) and tails (centred parents)
  const next = new Map(), prev = new Map(), tails = new Map();
  for (const n in nets) {
    let u = U(n).slice(), l = L(n).slice();
    if (!u.length || !l.length) continue;
    const commonN = u.filter(d => isTran(d) && !isP(d)), commonP = l.filter(d => isTran(d) && isP(d));
    const dcL = l.filter(d => d.dc && !commonP.includes(d)), dcU = u.filter(d => d.dc && !commonN.includes(d));
    const bestTail = a => a.find(isTran) || a[0];
    if (commonN.length > 1 && dcL.length) { const t = bestTail(dcL.filter(d => !isTran(d) || !isP(d)).length ? dcL.filter(d => !isTran(d) || !isP(d)) : dcL); tails.set(t, commonN); u = u.filter(d => !commonN.includes(d)); l = l.filter(d => d !== t); }
    else if (commonP.length > 1 && dcU.length) { const t = bestTail(dcU); tails.set(t, commonP); l = l.filter(d => !commonP.includes(d)); u = u.filter(d => d !== t); }
    const cand = [];
    for (const a of u) for (const b of l) {
      if (a.row >= b.row && a.dc && b.dc) continue;
      let s = 5;
      if (isTran(a) && isTran(b)) s = a.kind === b.kind ? 10 : isP(a) && !isP(b) ? 8 : 6;
      if (a.inv === b.id) s = 12;
      if (isTran(a) && isTran(b) && !isP(a) && !isP(b) && partner(b) && !partner(a) && u.length > 1) s -= 1;
      if (a.mate !== undefined || b.mate !== undefined) s -= 4; // inputs fold into a branch, they do not belong to it
      for (const [d, k] of [[a, u], [b, l]]) if (k.length > 1 && isTran(d) && rail(d.pins[ctl(d)])) s += 0.5; // a gate tied to a rail makes a plain load: it completes the column, one driven from elsewhere stands by its driver
      if (!a.dc || !b.dc) s = !a.dc && !b.dc ? 4 : 1;
      if (a.row >= b.row) continue;
      cand.push({ a, b, s });
    }
    cand.sort((x, y) => y.s - x.s);
    for (const { a, b, s } of cand) if (!next.has(a) && !prev.has(b) && !(s === 1 && (u.length > 1 || l.length > 1))) { next.set(a, b); prev.set(b, a); }
  }
  const strands = [], strandOf = new Map();
  for (const d of vert) if (!prev.has(d)) {
    const s = { devs: [], id: strands.length };
    for (let q = d; q && !strandOf.has(q); q = next.get(q)) { s.devs.push(q); strandOf.set(q, s); }
    strands.push(s);
  }
  // A tail's strand is centred only if none of its own children live in it.
  const parents = [];
  for (const [t, kids] of tails) {
    const ts = strandOf.get(t), ks = [...new Set(kids.map(d => strandOf.get(d)))].filter(s => s !== ts);
    const reaches = (s, seen = new Set()) => s === ts || (!seen.has(s) && (seen.add(s), (s.kids || []).some(k => reaches(k, seen))));
    if (ks.length > 1 && !ts.kids && !ks.some(k => reaches(k))) { ts.kids = ks; parents.push(ts); }
  }
  const root = s => { while (s.g && s.g !== s) s = s.g; return s; };
  strands.forEach(s => { s.g = s; });
  for (const p of parents) for (const k of p.kids) { const a = root(p), b = root(k); if (a !== b) { if (a.id < b.id) b.g = a; else a.g = b; } }
  // Complementary input pairs: all four inputs on one level, tail sources above and below, so both input lines run level.
  const quads = [], mid = (K - 1) / 2;
  for (const p of vert) if (isP(p) && p.mate !== undefined && p.id < p.dp) {
    const P2 = [p, devs[p.dp]], N2 = P2.map(d => devs[d.mate]), all = [...P2, ...N2], cols = all.map(d => strandOf.get(d));
    const pa = [P2, N2].map(k => parents.find(t => t.kids.length === 2 && k.every(d => t.kids.includes(strandOf.get(d)))));
    if (new Set(cols).size !== 4 || !pa[0] || !pa[1] || pa[0] === pa[1]) continue;
    if (!all.every((d, i) => { const s = cols[i].devs, k = s.indexOf(d); return (!s[k - 1] || s[k - 1].row < mid) && (!s[k + 1] || s[k + 1].row > mid); })) continue;
    if (pa[0].devs[pa[0].devs.length - 1].row >= mid || pa[1].devs[0].row <= mid) continue;
    all.forEach(d => { d.row = mid; d.level = true; });
    const [o, i] = N2.some(d => d.bulk === 'pin') && !P2.some(d => d.bulk === 'pin') ? [P2, N2] : [N2, P2]; // the outer pair passes the input line on to the inner pair
    if (!o.some(d => d.bulk === 'pin')) o.forEach(d => { d.thru = true; });
    const a = root(pa[0]), b = root(pa[1]); if (a !== b) { if (a.id < b.id) b.g = a; else a.g = b; }
    quads.push([o[0], i[0], i[1], o[1]].map(d => strandOf.get(d)));
  }
  // Split inputs: the pair that feeds the far branches outside, the pair with its own load inside, one level line per side.
  const splits = [];
  for (const id of new Set(vert.filter(d => d.split !== undefined).map(d => d.split))) {
    const g = vert.filter(d => d.split === id), len = d => strandOf.get(d).devs.length, gate = d => d.pins[ctl(d)];
    const l = g.filter(d => gate(d) === gate(g[0])).sort((a, b) => len(a) - len(b)), r = g.filter(d => gate(d) !== gate(g[0])).sort((a, b) => len(a) - len(b));
    const q = [l[0], l[1], r[1], r[0]];
    if (new Set(q.map(d => strandOf.get(d))).size !== 4 || new Set(g.map(d => d.row)).size !== 1) continue;
    g.forEach(d => { d.level = true; }); if (l[0].bulk !== 'pin' && r[0].bulk !== 'pin') l[0].thru = r[0].thru = true;
    splits.push(q.map(d => strandOf.get(d)));
  }
  const items = [], groupOf = new Map();
  for (const s of strands) {
    const r = root(s);
    if (!groupOf.has(r)) { const it = { type: 'group', strands: [], leaves: [], tails: [] }; groupOf.set(r, it); items.push(it); }
    groupOf.get(r).strands.push(s);
  }
  for (const it of items) {
    const seen = new Set(), isKid = new Set(it.strands.flatMap(s => s.kids || []));
    const visit = s => {
      if (seen.has(s)) return;
      seen.add(s);
      if (s.kids) { s.kids.forEach(visit); it.tails.push(s); } else it.leaves.push(s);
    };
    it.strands.filter(s => s.kids && !isKid.has(s)).forEach(visit);
    it.strands.forEach(visit);
  }

  for (const it of items) for (const q of quads) if (it.leaves.length === 4 && q.every(s => it.leaves.includes(s))) { it.leaves = q; it.quad = true; }
  for (const it of items) for (const q of splits) if (it.leaves.length === 4 && q.every(s => it.leaves.includes(s))) { it.leaves = q; it.split = true; }
  // The two branches such inputs fold into stand side by side as mirror images, output on the right.
  for (const it of items.slice()) if (it.quad) {
    const sides = [[0, 1], [3, 2]].map(k => k.map(i => it.leaves[i].devs.find(d => d.mate !== undefined).pins[drn(it.leaves[i].devs.find(d => d.mate !== undefined))]));
    const br = sides.map(dr => items.find(o => o !== it && o.strands?.length === 1 && dr.every(n => o.strands[0].devs.some(d => up(d) === n || lo(d) === n))));
    if (!br[0] || !br[1] || br[0] === br[1]) continue;
    const outs = b => b.strands[0].devs.some(d => nets[up(d)].dir === 'out' || nets[lo(d)].dir === 'out');
    if (outs(br[0]) && !outs(br[1])) br.reverse();
    const [l, r] = br.map(b => b.strands[0]);
    items.push({ type: 'group', strands: [l, r], leaves: [l, r], tails: [], fold: [l, r] });
    br.forEach(b => { b.gone = true; });
  }
  for (let i = items.length - 1; i >= 0; i--) if (items[i].gone) items.splice(i, 1);

  // Blocks, ranked along the signal flow; equal ranks are stacked.
  const fb = new Map();
  const nb = blocks.length, drives = blocks.map(() => new Set());
  for (const b of blocks) for (const p of b.side.r) for (const q of nets[b.pins[p]].pins)
    if (q.d.kind === 'x' && q.d !== b && q.d.side.l.includes(q.p) && !rail(b.pins[p])) drives[blocks.indexOf(b)].add(blocks.indexOf(q.d));
  const state = Array(nb).fill(0), fwd = blocks.map(() => []), topo = [];
  const dfs = i => { state[i] = 1; for (const j of drives[i]) if (state[j] !== 1) { fwd[i].push(j); if (!state[j]) dfs(j); } state[i] = 2; topo.unshift(i); };
  const fed = i => blocks[i].side.l.some(p => nets[blocks[i].pins[p]].dir === 'in');
  [...Array(nb).keys()].sort((a, b) => fed(b) - fed(a) || a - b).forEach(i => { if (!state[i]) dfs(i); });
  const rank = Array(nb).fill(0);
  for (const i of topo) for (const j of fwd[i]) rank[j] = Math.max(rank[j], rank[i] + 1);
  const linked = blocks.map((b, i) => drives[i].size || drives.some(s => s.has(i)));
  const cols = {};
  // A block that only drives earlier stages is feedback: turn it round and hang it under its target.
  const under = new Map();
  blocks.forEach((b, i) => { if (drives[i].size && !fwd[i].length && rank[i] > 1 && b.side.r.every(p => nets[b.pins[p]].dir !== 'out')) { const t = [...drives[i]].sort((x, y) => rank[x] - rank[y])[0]; if (!under.has(t) && ![...under.values()].includes(t)) under.set(i, t); } });
  blocks.forEach((b, i) => { if (!under.has(i)) (cols[linked[i] ? rank[i] : 'x' + i] ||= []).push(b); });
  for (const k of Object.keys(cols).sort((a, b) => (+a || 0) - (+b || 0))) items.push({ type: 'blocks', blocks: cols[k], over: [], under: blocks.filter((b, i) => under.has(i) && cols[k].includes(blocks[under.get(i)])) });

  // Flat parts: feedback over a block, parallel parts stacked, others own a column.
  const key = d => [d.pins[d.path[0]], d.pins[d.path[1]]].sort().join('|'), para = {};
  for (const d of flat) {
    const miller = d.kind === 'c' && vert.some(t => isTran(t) && ((t.pins[ctl(t)] === up(d) && t.pins[drn(t)] === lo(d)) || (t.pins[ctl(t)] === lo(d) && t.pins[drn(t)] === up(d))));
    if (miller) d.miller = vert.find(t => isTran(t) && [up(d), lo(d)].includes(t.pins[ctl(t)]) && [up(d), lo(d)].includes(t.pins[drn(t)]) && t.pins[ctl(t)] !== t.pins[drn(t)]);
    const b = !isTran(d) && !miller && blocks.find(b => { const v = Object.values(b.pins); return v.includes(up(d)) && v.includes(lo(d)); });
    if (b) { const it = items.find(i => i.blocks?.includes(b)); it.over.push({ d, b }); continue; }
    if (para[key(d)]) para[key(d)].devs.push(d);
    else items.push((para[key(d)] = { type: 'flat', devs: [d] }));
  }
  // Series flat parts (Rz-Cc, sense resistors) travel together as one chain.
  const flats = items.filter(i => i.type === 'flat' && i.devs.length === 1 && !isTran(i.devs[0]));
  for (const n of Object.values(nets)) {
    if (n.rail) continue;
    const its = flats.filter(i => !i.gone && n.pins.some(q => i.devs.includes(q.d)));
    if (its.length !== 2 || n.pins.some(q => !flat.includes(q.d) && !(isTran(q.d) && q.p === ctl(q.d)))) continue;
    if (n.pins.filter(q => flat.includes(q.d)).length !== 2) continue;
    const [a, b] = its, endAt = (i, d) => i.devs[i.devs.length - 1] === d, hit = i => n.pins.find(q => i.devs.includes(q.d)).d;
    const A1 = endAt(a, hit(a)) ? a.devs : a.devs.slice().reverse(), B1 = b.devs[0] === hit(b) ? b.devs : b.devs.slice().reverse();
    a.devs = A1.concat(B1); a.chain = true; b.gone = true;
  }
  for (let i = items.length - 1; i >= 0; i--) if (items[i].gone) items.splice(i, 1);
  for (const it of items) if (it.type === 'flat' && !it.chain) it.devs.sort((a, b) => (isMos(b) && isP(b)) - (isMos(a) && isP(a)));
  items.forEach((it, i) => { it.id = i; });
  // A capacitor from gate to drain hangs between the gate line and the output column of its transistor.
  const held = new Set();
  for (const it of items) { const m = it.type === 'flat' && !it.chain && it.devs.length === 1 && it.devs[0].miller; if (m && !m.flat && !m.level && !held.has(m)) { held.add(m); it.hang = m; } }
  const linkedV = new Set([...next].map(([a, b]) => `${a.id}|${b.id}`));
  return { A, items, strands, strandOf, K, next, linkedV };
}

const itemEnds = it => {
  const a = it.devs[0], z = it.devs[it.devs.length - 1], e = d => [d.pins[d.path[0]], d.pins[d.path[1]]];
  if (!it.chain) return e(a);
  const inner = (d, q) => e(d).find(n => !e(q).includes(n)) ?? e(d)[0];
  return [inner(a, it.devs[1]), inner(z, it.devs[it.devs.length - 2])];
};
const chainX = it => {
  if (!it.chain) return it.devs.map(() => 0);
  const xs = []; let right = 0;
  it.devs.forEach((d, i) => { const e = extent(d, { x: 0, y: 0 }); const x = i ? right + 2 - e[0] : 0; xs.push(x); right = x + e[2]; });
  return it.rev ? xs.map(x => xs[xs.length - 1] - x) : xs;
};

export function realize(plan, prm) {
  const { A, items, K, next } = plan, { nets, devs, rail } = A;
  const P = 6 + prm.rowGap, H = P / 2, geo = new Map();
  const midY = ((K - 1) * P) / 2;
  const order = prm.order.map(i => items[i]);

  // Ordinal positions decide which way gates face.
  const ord = new Map(), leavesOf = new Map();
  let o = 0;
  for (const it of order) {
    if (it.type === 'group') {
      const lv = prm.mirror.has(it.id) ? it.leaves.slice().reverse() : it.leaves;
      leavesOf.set(it, lv);
      lv.forEach(s => { s.o = o; o += 2; });
      it.tails.forEach(t => { t.o = t.kids.reduce((a, k) => a + k.o, 0) / t.kids.length; });
      it.strands.forEach(s => s.devs.forEach(d => ord.set(d, s.o)));
    } else { for (const d of it.devs || it.blocks.concat(it.under, it.over.map(q => q.d))) ord.set(d, o); o += 2; }
  }
  for (const it of items) if (it.chain) it.rev = prm.mirror.has(it.id);
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const gateFlip = d => {
    if (prm.flip.has(d.id)) return prm.flip.get(d.id);
    const me = ord.get(d), pr = devs[d.dp ?? d.xc];
    if (pr && !pr.flat && ord.get(pr) !== me) { const left = me < ord.get(pr); return d.dp !== undefined ? !left : left; }
    const fold = order.find(i => i.fold?.some(s => s.devs.includes(d)))?.fold;
    if (fold) return fold[0].devs.includes(d); // the two branches mirror each other
    const n = nets[d.pins[ctl(d)]], oth = n.pins.filter(q => q.d !== d && !(q.p === 'b' && isMos(q.d)) && ord.get(q.d) !== me);
    const it = order.find(i => i.type === 'group' && i.strands.includes(plan.strandOf.get(d)));
    const lone = () => (it.leaves.length > 1 ? me > (it.lo + it.hi) / 2 : false);
    it.lo = Math.min(...it.leaves.map(s => s.o)); it.hi = Math.max(...it.leaves.map(s => s.o));
    if (n.rail) return lone();
    if (!oth.length) return lone();
    const same = oth.filter(q => it.strands.includes(plan.strandOf.get(q.d)));
    const drv = oth.filter(q => isTran(q.d) ? q.p === drn(q.d) : q.d.kind === 'x' ? q.d.side.r.includes(q.p) : true);
    if (n.dir === 'in' && !same.length && !drv.length) return lone();
    const use = same.length ? same : drv.length ? drv : oth;
    return mean(use.map(q => ord.get(q.d))) > me;
  };

  // y of upright parts is fixed by rows.
  for (const it of items) if (it.type === 'group') for (const s of it.strands) for (const d of s.devs)
    geo.set(d, { x: 0, y: d.row * P, flip: isTran(d) ? gateFlip(d) : prm.flip.has(d.id) ? prm.flip.get(d.id) : it.leaves.length > 1 && s.o < mean(it.leaves.map(l => l.o)) });

  // Vertical spans of each net (for aligning flat parts and blocks).
  const spans = {};
  const addSpan = (n, a, b, w = 0) => (spans[n] ||= []).push([Math.min(a, b), Math.max(a, b), w]);
  for (const [d, g] of geo) { const s = shape(d, g); for (const p in s.pins) addSpan(d.pins[p], s.pins[p].y, s.pins[p].y); }
  for (const [a, b] of next) addSpan(a.pins[a.path[1]], geo.get(a).y + 3, geo.get(b).y - 3);
  const off = (n, y) => {
    if (!spans[n] || rail(n)) return null;
    const D = spans[n].map(([a, b]) => (y < a ? a - y : y > b ? y - b : a !== b && (y === a || y === b) ? 0.3 : 0));
    return Math.min(...D) + 0.12 * D.reduce((p, q) => p + q, 0);
  };
  // Blocks: line their pins up with what already has a height.
  const anyV = A.vert.length > 0, bspan = {};
  for (const it of order.slice().reverse()) if (it.type === 'blocks') { // from the output back: each block lines up with what it drives
    const tall = it.blocks.map(b => blockSize(b).hh), tot = tall.reduce((a, h) => a + 2 * h + 8, -8);
    let y = Math.round(midY - tot / 2);
    it.blocks.forEach((b, i) => {
      let cy = y + tall[i];
      const s = shape(b, { x: 0, y: 0 });
      if (it.blocks.length === 1 || i === 0) for (const p of b.side.r.concat(b.side.l)) {
        const sp = b.side.r.includes(p) && bspan[b.pins[p]] || spans[b.pins[p]]; // a block it drives sets the height before a transistor does
        if (sp && !rail(b.pins[p])) { const m = sp.reduce((a, q) => (Math.abs((q[0] + q[1]) / 2 - s.pins[p].y - cy) < Math.abs((a[0] + a[1]) / 2 - s.pins[p].y - cy) ? q : a)); cy = Math.round((m[0] + m[1]) / 2) - s.pins[p].y; break; }
      }
      geo.set(b, { x: 0, y: cy });
      y = cy + tall[i] + 8;
      const q = shape(b, geo.get(b));
      for (const p in q.pins) { addSpan(b.pins[p], q.pins[p].y, q.pins[p].y); if (b.side.l.includes(p)) (bspan[b.pins[p]] ||= []).push([q.pins[p].y, q.pins[p].y]); }
    });
    for (const b of it.under) {
      const h = blockSize(b).hh; geo.set(b, { x: 0, y: y + h, flip: true }); y += 2 * h + 8;
      const q = shape(b, geo.get(b)); for (const p in q.pins) addSpan(b.pins[p], q.pins[p].y, q.pins[p].y);
    }
    const cnt = new Map();
    for (const { d, b } of it.over) { const k = cnt.get(b) || 0; cnt.set(b, k + 1); geo.set(d, { x: 0, y: geo.get(b).y - blockSize(b).hh - 5 - (b.side.t.length ? 3 : 0) - 5 * k }); }
  }
  // Flat parts: pick the height that needs the least vertical wire.
  let todo = order.filter(i => i.type === 'flat' && !prm.tuck.has(i.id));
  const yLo = A.power && anyV ? -3 : -H, yHi = (K - 1) * P + 3;
  while (todo.length) {
    const sc = it => { const d = it.devs[0]; return (off(d.pins[d.path[0]], 0) !== null) + (off(d.pins[d.path[1]], 0) !== null); };
    todo.sort((a, b) => sc(b) - sc(a));
    const it = todo.shift(), d = it.devs[0], [n1, n2] = itemEnds(it);
    const ys = new Set();
    for (const n of [n1, n2]) if (spans[n] && !rail(n)) for (const [a, b] of spans[n]) { ys.add(a); ys.add(b); ys.add(Math.round((a + b) / 2)); }
    for (let k = -1; k < 2 * K; k++) ys.add(k * H);
    let best = null;
    const need = it.chain ? 0 : (it.devs.length - 1) * 3;
    for (const y of [...ys].sort((a, b) => a - b)) {
      if (y - need < yLo || y + need > yHi) continue;
      const c = (off(n1, y) ?? 0) + (off(n2, y) ?? 0) + Math.abs(y - midY) * 0.001 + (y % H ? 0.1 : 0);
      if (!best || c < best.c - 1e-9) best = { y, c };
    }
    const y0 = best ? best.y : midY, tran = isTran(d);
    it.devs.forEach((q, i) => {
      const y = it.chain ? y0 : y0 + Math.round((i - (it.devs.length - 1) / 2) * 6);
      geo.set(q, { x: 0, y, down: tran && it.devs.length > 1 && i === it.devs.length - 1 });
    });
    for (const q of it.devs) { addSpan(q.pins[q.path[0]], y0, y0); addSpan(q.pins[q.path[1]], y0, y0); }
  }

  // A differential input keeps free space beside its gate, so its name can sit at the end of a level line.
  const hung = new Map(order.filter(i => i.hang && prm.tuck.has(i.id)).map(i => [i.hang, i]));
  const hangAt = (t, g) => { // geometry of the capacitor held by transistor t
    const c = hung.get(t).devs[0], s = g.flip ? -1 : 1, v = shape(t, g).pins[drn(t)].y > g.y ? 1 : -1;
    return [c, { x: g.x - 3 * s, y: g.y + 5 * v, flip: (c.pins[c.path[0]] === t.pins[ctl(t)]) !== s > 0, hang: { s, v } }];
  };
  const room = (d, g) => {
    const r = [extent(d, g)], n = isTran(d) && d.dp !== undefined && nets[d.pins[ctl(d)]];
    if (n && pairInput(n) && (d.mate === undefined || d.thru)) { const x = shape(d, g).pins[ctl(d)].x, w = Math.ceil(textW(n.name) + 1.4); r.push(g.flip ? [x, g.y - 1, x + w, g.y + 1] : [x - w, g.y - 1, x, g.y + 1]); }
    if (hung.has(d)) { const e = extent(...hangAt(d, g)); r.push([e[0] - 1, e[1], e[2], e[3]]); }
    return r;
  };
  // x by sliding each item left until it touches what is already there.
  const placed = [];
  const fit = (rects, gap) => {
    let x = -1e9;
    for (const [a, b, , e] of rects) for (const [, pb, pc, pe] of placed) if (b - 2 <= pe && pb <= e + 2) x = Math.max(x, pc + gap - a);
    return x;
  };
  let axis = -1e9;
  for (const it of order) {
    let ds, rel = new Map();
    if (it.type === 'group') {
      ds = it.strands.flatMap(s => s.devs);
      const lv = leavesOf.get(it);
      let extra = 0, ok = false;
      while (!ok && extra < 20) {
        const done = [];
        const slot = s => s.devs.flatMap(d => room(d, { ...geo.get(d), x: 0 }));
        lv.forEach((s, i) => {
          let x = i ? lv[i - 1].x + 8 + extra : 0;
          for (const [a, b, , e] of slot(s)) for (const [, pb, pc, pe] of done) if (b - 1 <= pe && pb <= e + 1) x = Math.max(x, pc + prm.gap - a);
          if (i && (x - lv[i - 1].x) % 2) x++;
          s.x = x;
          for (const r of slot(s)) done.push([r[0] + x, r[1], r[2] + x, r[3]]);
        });
        if (it.quad || it.split) { // equal spacing on both sides of the axis
          const [a, b, c, e] = lv, w = Math.max(b.x - a.x, e.x - c.x), m = c.x - b.x;
          b.x = a.x + w; c.x = b.x + m; e.x = c.x + w;
          done.length = 0; lv.forEach(s => slot(s).forEach(r => done.push([r[0] + s.x, r[1], r[2] + s.x, r[3]])));
        }
        ok = true;
        for (const t of it.tails) {
          t.x = Math.round(mean(t.kids.map(k => k.x)));
          for (const r of slot(t)) {
            const q = [r[0] + t.x, r[1], r[2] + t.x, r[3]];
            const hits = () => done.some(p => q[0] <= p[2] + 1 && p[0] <= q[2] + 1 && q[1] <= p[3] && p[1] <= q[3]);
            if (hits()) ok = false;
            if (extra >= 18) while (hits()) { t.x++; q[0]++; q[2]++; } // no centred slot exists: take the next free one
            done.push(q);
          }
        }
        if (!ok) extra += 2;
      }
      it.strands.forEach(s => s.devs.forEach(d => rel.set(d, s.x)));
    } else if (it.type === 'blocks') { ds = it.blocks.concat(it.under, it.over.map(q => q.d)); ds.forEach(d => rel.set(d, 0)); }
    else if (prm.tuck.has(it.id)) continue;
    else { ds = it.devs; chainX(it).forEach((x, i) => rel.set(ds[i], x)); }
    const rects = ds.flatMap(d => room(d, { ...geo.get(d), x: rel.get(d) }));
    if (it.type === 'group') for (const s of it.strands) for (let k = 0; k + 1 < s.devs.length; k++) // the wire inside a column is taken space too
      rects.push([s.x - 1, geo.get(s.devs[k]).y + 3, s.x + 1, geo.get(s.devs[k + 1]).y - 3]);
    let x = placed.length ? Math.max(fit(rects, prm.gap), axis + 7 - Math.min(...rel.values())) : 0;
    ds.forEach(d => { geo.get(d).x = rel.get(d) + x; });
    rects.forEach(r => placed.push([r[0] + x, r[1], r[2] + x, r[3]]));
    axis = Math.max(axis, Math.max(...rel.values()) + x);
  }
  // Tucked parts: slip into free space halfway between the two nets they join.
  for (const it of hung.values()) { const [c, g] = hangAt(it.hang, geo.get(it.hang)); geo.set(c, g); placed.push(extent(c, g)); }
  for (const it of order) if (it.type === 'flat' && prm.tuck.has(it.id) && !(it.hang && hung.get(it.hang) === it)) {
    const [n1, n2] = itemEnds(it), at = n => { const r = []; for (const q of nets[n].pins) if (geo.has(q.d) && !it.devs.includes(q.d) && placed.length) { const s = shape(q.d, geo.get(q.d)).pins[q.p]; if (s) r.push(s); } return r; };
    const p1 = at(n1), p2 = at(n2);
    let best = null, mid = 0;
    if (p1.length && p2.length) { let w = 1e9; for (const a of p1) for (const b of p2) { const m = Math.abs(a.x - b.x) + 0.5 * Math.abs(a.y - b.y); if (m < w && a.x !== b.x) { w = m; mid = Math.round((a.x + b.x) / 2); } } } else mid = Math.round(mean(p1.concat(p2).map(p => p.x).concat(p1.length + p2.length ? [] : [0])));
    const mt = !it.chain && it.devs[0].miller;
    if (mt) mid = geo.get(mt).x + (geo.get(mt).flip ? 1 : -1) * 7; // a gate-drain capacitor sits on the gate side of its transistor
    const cx = chainX(it), cm = Math.round((cx[0] + cx[cx.length - 1]) / 2), top = Math.min(...placed.map(r => r[1]), 0), end = Math.max(...placed.map(r => r[3]), 0);
    const boxes = (x, y) => it.devs.map((d, i) => extent(d, { x: x + cx[i] - cm, y: it.chain ? y : y + Math.round((i - (it.devs.length - 1) / 2) * 6), down: false }));
    for (let y = top - 6; y <= end + 4; y++) for (let dx = -8; dx <= 8; dx++) {
      if (boxes(mid + dx, y).some(q => placed.some(p => q[0] <= p[2] + 2 && p[0] <= q[2] + 2 && q[1] <= p[3] + 1 && p[1] <= q[3] + 1))) continue;
      const c = (off(n1, y) ?? 0) + (off(n2, y) ?? 0) + Math.abs(dx) * 0.7;
      if (!best || c < best.c - 1e-9) best = { x: mid + dx, y, c };
    }
    best ||= { x: mid, y: top - 8 };
    it.devs.forEach((d, i) => geo.set(d, { x: best.x + cx[i] - cm, y: it.chain ? best.y : best.y + Math.round((i - (it.devs.length - 1) / 2) * 6) }));
    placed.push(...boxes(best.x, best.y));
  }
  // Flat parts point their first terminal at whichever side it connects to.
  const xs = {};
  for (const [d, g] of geo) { const s = d.flat ? null : shape(d, g).pins; for (const p in d.pins) (xs[d.pins[p]] ||= []).push([d, s && s[p] ? s[p].x : g.x]); }
  for (const [d, g] of geo) if (d.flat && !g.hang) {
    const m = n => { const v = (xs[n] || []).filter(q => q[0] !== d).map(q => q[1]); return v.length && !rail(n) ? mean(v) : nets[n].dir === 'out' ? 1e4 : nets[n].dir === 'in' ? -1e4 : g.x; };
    const [a, b] = isTran(d) ? [d.pins[drn(d)], d.pins[src(d)]] : [d.pins[d.path[0]], d.pins[d.path[1]]];
    const it = items.find(i => i.devs?.includes(d) && i.chain), ov = items.find(i => i.over?.some(q => q.d === d));
    if (it) { // chain members face their neighbour
      const k = it.devs.indexOf(d), q = it.devs[k + 1] || it.devs[k - 1], right = geo.get(q).x > g.x;
      const shared = Object.values(q.pins).includes(b) ? b : a;
      g.flip = (shared === b) !== right;
    } else if (ov) { const bl = ov.over.find(q => q.d === d).b; g.flip = bl.side.r.some(p => bl.pins[p] === a); }
    else g.flip = prm.flip.has(d.id) ? prm.flip.get(d.id) : m(a) > m(b);
  }
  return { A, geo, P, K, plan };
}

// How far the drawing departs from left-to-right signal flow.
export function backward({ A, geo }) {
  const { nets, rail } = A; let cost = 0;
  for (const n of Object.values(nets)) if (!n.rail) {
    const pts = n.pins.filter(q => q.p !== 'b').map(q => ({ ...q, x: geo.get(q.d).x })), turned = d => d.kind === 'x' && geo.get(d).flip;
    for (const q of pts) if (q.d.kind === 'x' && !turned(q.d) && q.d.side.r.includes(q.p)) // a block pushes the signal on to its right
      for (const k of pts) if (k.d !== q.d && k.x < q.x && !turned(k.d) && (isTran(k.d) ? k.p === ctl(k.d) : k.d.kind === 'x' && k.d.side.l.includes(k.p))) cost += 25 + 0.5 * (q.x - k.x);
    // A signal source stands left of everything it feeds.
    const v = pts.find(q => q.d.kind === 'v' && !q.d.flat && Object.values(q.d.pins).some(rail));
    if (v) for (const q of pts) if (q.d !== v.d && q.x < v.x) cost += 25 + 0.5 * (v.x - q.x);
    // An input pair stands left of the branches its current folds into.
    for (const q of pts) if (isTran(q.d) && q.d.dp !== undefined && !q.d.flat && q.p === drn(q.d))
      for (const k of pts) if (k.d !== q.d && isTran(k.d) && !k.d.flat && k.d.dp === undefined && k.p === src(k.d) && k.x < q.x) cost += 14 + 0.4 * (q.x - k.x);
    // A load to ground hangs on the far side of whatever drives it.
    const out = pts.filter(q => isTran(q.d) && !q.d.flat && q.p === drn(q.d)).map(q => q.x);
    if (out.length && pts.some(q => q.d.kind === 'x' && q.d.side.l.includes(q.p))) for (const q of pts) if ('rci'.includes(q.d.kind) && !q.d.flat && Object.values(q.d.pins).some(rail) && q.x < Math.max(...out)) cost += 12 + 0.5 * (Math.max(...out) - q.x);
  }
  return cost;
}

// Fast estimate used while searching for a left-to-right order.
export function estimate(pl) {
  const { A, geo } = pl, { nets, rail } = A;
  let cost = 0, xmin = 1e9, xmax = -1e9;
  const pos = new Map();
  for (const [d, g] of geo) { const s = shape(d, g).pins; pos.set(d, s); for (const p in s) { xmin = Math.min(xmin, s[p].x); xmax = Math.max(xmax, s[p].x); } }
  for (const n of Object.values(nets)) {
    if (n.rail) { for (const { d } of n.pins) if (d.kind === 'v' && Object.values(d.pins).every(rail)) cost += 0.8 * (xmax - geo.get(d).x); continue; } // supplies stand apart at the right end
    const pts = n.pins.map(q => ({ ...q, ...pos.get(q.d)[q.p] })).filter(q => q.x !== undefined);
    if (!pts.length) continue;
    const X = pts.map(q => q.x), Y = pts.map(q => q.y), x0 = Math.min(...X), x1 = Math.max(...X);
    cost += Math.min(x1 - x0 + 0.6 * (Math.max(...Y) - Math.min(...Y)), 70);
    const drv = [], snk = [];
    for (const q of pts) {
      if (isTran(q.d) ? q.p === ctl(q.d) : q.d.kind === 'x' && q.d.side.l.includes(q.p)) snk.push(q.x);
      else if (isTran(q.d) ? q.p === drn(q.d) : q.d.kind === 'x' ? q.d.side.r.includes(q.p) : q.d.kind === 'v') drv.push(q.x);
    }
    if (drv.length) for (const s of snk) { const m = Math.min(...drv); if (s < m) cost += 3 + 0.5 * (m - s); }
    if (n.dir === 'in') cost += 0.3 * (x0 - xmin);
    if (n.dir === 'out') { const o = pts.filter(q => !snk.includes(q.x) || drv.includes(q.x)).map(q => q.x); cost += 1.3 * (xmax - (o.length ? Math.max(...o) : x1)); }
    for (const q of pts) if (q.d.kind === 'v' && !Object.values(q.d.pins).every(rail)) cost += 0.6 * (q.x - xmin);
    if (!A.cell.ports.length && /out/.test(n.key)) cost += 0.6 * (xmax - x1);
  }
  const at = it => { const v = it.leaves.map(l => geo.get(l.devs[0]).x); return v.reduce((a, b) => a + b, 0) / v.length; };
  const qd = pl.plan.items.find(i => i.quad), fo = pl.plan.items.find(i => i.fold);
  if (qd && fo && at(qd) > at(fo)) cost += 150; // input stage first, then the branches it folds into
  return cost + backward(pl) + 0.15 * (xmax - xmin);
}
