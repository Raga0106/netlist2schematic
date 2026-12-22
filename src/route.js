// Orthogonal maze router on the unit grid. Different nets may only cross at right angles.
import { shape, textBox, textW, DIRV } from './geom.js';
import { isTran, ctl, pairInput } from './analyze.js';

const OPP = [2, 3, 0, 1], BIT = [1, 2, 4, 8];

class Heap {
  constructor() { this.k = []; this.v = []; }
  push(k, v) {
    const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v);
    while (i) { const p = (i - 1) >> 1; if (K[p] < k || (K[p] === k && V[p] <= v)) break; K[i] = K[p]; V[i] = V[p]; i = p; }
    K[i] = k; V[i] = v;
  }
  pop() {
    const K = this.k, V = this.v, rk = K[0], rv = V[0], k = K.pop(), v = V.pop(), n = K.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && (K[c + 1] < K[c] || (K[c + 1] === K[c] && V[c + 1] < V[c]))) c++;
        if (K[c] > k || (K[c] === k && V[c] >= v)) break;
        K[i] = K[c]; V[i] = V[c]; i = c;
      }
      K[i] = k; V[i] = v;
    }
    this.topK = rk; return rv;
  }
  get size() { return this.k.length; }
}

export function route(pl, opt = {}) {
  const { A, geo } = pl, { nets } = A, passes = opt.passes ?? 2, CUT = opt.cut ?? (A.devs.length <= 16 ? 130 : 80);
  const shapes = new Map();
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [d, g] of geo) {
    const s = shape(d, g); shapes.set(d, s);
    const upd = (a, b, c, e) => { x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, c); y1 = Math.max(y1, e); };
    upd(...s.body); for (const p of Object.values(s.pins)) upd(p.x, p.y, p.x, p.y); for (const t of s.texts) upd(...textBox(t).map(Math.round));
  }
  x0 = Math.floor(x0); y0 = Math.floor(y0); x1 = Math.ceil(x1); y1 = Math.ceil(y1); // the grid is whole units; bodies need not be
  // Rails are drawn only when there are enough parts hanging on them to be worth it.
  const cnt = k => (k === null ? 0 : nets[k].pins.filter(q => shapes.get(q.d).pins[q.p]).length);
  const useTop = cnt(A.power) > 1 && A.vert.length > 0, useBot = cnt(A.ground) > 1 && A.vert.length > 0;
  const M = 16;
  // Nets kept from an edited drawing are laid down as they are; the sheet grows around them.
  const fixed = opt.fixed || {}, kept = Object.entries(fixed);
  let w0 = 1e9, w1 = -1e9; // rows taken by kept wires, symbols and names
  const own = k => (k === A.power && useTop ? 't' : k === A.ground && useBot ? 'b' : '');
  for (const [k, f] of kept) {
    for (const w of f.wires) { // the uprights of a rail's own net reach the rail, everything else stays inside
      const h = w.y1 === w.y2; x0 = Math.min(x0, w.x1, w.x2); x1 = Math.max(x1, w.x1, w.x2);
      if (h || own(k) !== 't') w0 = Math.min(w0, w.y1, w.y2); if (h || own(k) !== 'b') w1 = Math.max(w1, w.y1, w.y2);
    }
    for (const m of f.marks) { x0 = Math.min(x0, m.x); x1 = Math.max(x1, m.x); if (m.type !== 'rail') { w0 = Math.min(w0, m.y, Math.ceil(m.box[1])); w1 = Math.max(w1, m.y, Math.floor(m.box[3])); } }
    if (f.want) { x0 = Math.min(x0, f.want.x); x1 = Math.max(x1, f.want.x); if (!useTop) w0 = Math.min(w0, f.want.y); if (!useBot) w1 = Math.max(w1, f.want.y); }
  }
  const setT = opt.rail?.t || {}, setB = opt.rail?.b || {}; // rails placed by hand: never closer than the circuit allows
  const railT = setT.y !== undefined ? Math.min(setT.y, y0 - 1, w0 - 1) : Math.min(y0 - 3, w0 - 1);
  const railB = setB.y !== undefined ? Math.max(setB.y, y1 + 1, w1 + 1) : Math.max(w1 + 1, y1 + (useBot && Object.values(nets).some(n => n.rail === 'g' && n.key !== A.ground && n.pins.some(q => shapes.get(q.d).pins[q.p])) ? 6 : 3)); // a second, named ground needs room above the main rail
  const top = useTop ? railT : Math.min(y0 - 9, w0 - 4), bot = useBot ? railB : Math.max(y1 + 9, w1 + 4);
  const ox = x0 - M, oy = top, W = x1 - x0 + 2 * M + 1, Hh = bot - top + 1, NN = W * Hh;
  const id = (x, y) => (y - oy) * W + (x - ox), X = n => (n % W) + ox, Y = n => ((n / W) | 0) + oy;
  const inside = (x, y) => x >= ox && x < ox + W && y >= oy && y < oy + Hh;

  const block = new Uint8Array(NN), txt = new Uint8Array(NN), pinNet = new Int16Array(NN).fill(-1), near = new Uint8Array(NN);
  const occ1 = new Int16Array(NN).fill(-1), m1 = new Uint8Array(NN), occ2 = new Int16Array(NN).fill(-1), m2 = new Uint8Array(NN);
  const keys = Object.keys(nets), nid = Object.fromEntries(keys.map((k, i) => [k, i]));
  const box = (arr, b, v) => { for (let y = Math.ceil(b[1]); y <= Math.floor(b[3]); y++) for (let x = Math.ceil(b[0]); x <= Math.floor(b[2]); x++) if (inside(x, y)) arr[id(x, y)] += v; };
  for (const [d, s] of shapes) {
    box(block, s.body, 1);
    for (const t of s.texts) { const b = textBox(t); box(txt, [b[0], b[1] - 0.2, b[2], b[3] + 0.2], 1); }
    for (const p in s.pins) { const q = s.pins[p]; pinNet[id(q.x, q.y)] = nid[d.pins[p]]; }
    if (s.thru) pinNet[id(s.thru.x, s.thru.y)] = nid[d.pins[ctl(d)]];
  }
  const N = keys.map((k, i) => ({ i, k, net: nets[k], rail: nets[k].rail, dir: nets[k].dir, mask: new Map(), marks: [], cross: 0,
    level: pairInput(nets[k]), fold: nets[k].pins.some(q => q.d.level && q.p !== ctl(q.d)),
    pins: nets[k].pins.flatMap(q => {
      const sh = shapes.get(q.d), s = sh.pins[q.p]; if (!s) return [];
      const a = { ...q, ...s, n: id(s.x, s.y) }, t = q.p === ctl(q.d) && isTran(q.d) && sh.thru;
      if (!t) return [a];
      const b = { ...q, ...t, n: id(t.x, t.y) }; a.twin = b; b.twin = a; return [a, b]; // two ends of one drawn line
    }) }));

  // Feedback into a block input returns underneath the signal path.
  for (const net of N) {
    const into = net.pins.filter(p => p.d.kind === 'x' && p.d.side.l.includes(p.p) && !p.d.dirs), src = net.pins.filter(p => (isTran(p.d) ? p.p !== ctl(p.d) && p.p !== 'b' : p.d.kind === 'x' && p.d.side.r.includes(p.p)));
    if (into.length && src.length && src.every(p => p.x > into[0].x)) net.under = Math.max(...into.map(p => p.y));
  }

  // --- occupancy bookkeeping
  const setMask = (net, n, m) => {
    net.mask.set(n, m);
    if (occ1[n] === net.i) m1[n] = m; else if (occ2[n] === net.i) m2[n] = m;
    else if (occ1[n] < 0) { occ1[n] = net.i; m1[n] = m; } else { occ2[n] = net.i; m2[n] = m; }
  };
  const addEdge = (net, n, d) => { const b = n + DIRV[d][0] + DIRV[d][1] * W; setMask(net, n, (net.mask.get(n) || 0) | BIT[d]); setMask(net, b, (net.mask.get(b) || 0) | BIT[OPP[d]]); };
  const clear = net => {
    for (const n of net.mask.keys()) { if (occ1[n] === net.i) { occ1[n] = -1; m1[n] = 0; } if (occ2[n] === net.i) { occ2[n] = -1; m2[n] = 0; } }
    net.mask.clear();
    net.marks.forEach(k => box(txt, k.box, -1)); net.marks = [];
  };
  const other = (n, i) => (occ1[n] >= 0 && occ1[n] !== i) || (occ2[n] >= 0 && occ2[n] !== i);
  const passable = (n, i, d) => { // may net i go straight through n in direction d?
    const need = d & 1 ? 5 : 10; // moving vertically needs the other wire to be exactly L+R
    if (occ1[n] >= 0 && occ1[n] !== i) { if (m1[n] !== need) return false; if (occ2[n] >= 0 && occ2[n] !== i) return false; return true; }
    if (occ2[n] >= 0 && occ2[n] !== i) return m2[n] === need;
    return true;
  };
  const parallel = (n, i, d) => { // another net running alongside at distance 1
    const [a, b] = d & 1 ? [n - 1, n + 1] : [n - W, n + W], bits = d & 1 ? 10 : 5;
    const t = q => q >= 0 && q < NN && ((occ1[q] >= 0 && occ1[q] !== i && m1[q] & bits) || (occ2[q] >= 0 && occ2[q] !== i && m2[q] & bits));
    return (t(a) ? 1 : 0) + (t(b) ? 1 : 0);
  };
  const onRail = y => (useTop && y === railT) || (useBot && y === railB);
  const boxFree = (b, i, self) => {
    for (let y = Math.ceil(b[1]); y <= Math.floor(b[3]); y++) for (let x = Math.ceil(b[0]); x <= Math.floor(b[2]); x++) {
      if (!inside(x, y) || onRail(y)) return false;
      const n = id(x, y);
      if (n === self) continue;
      if (block[n] || txt[n] || pinNet[n] >= 0 || occ1[n] >= 0 || occ2[n] >= 0) return false;
    }
    return true;
  };

  // --- search
  const S = NN * 4, dist = new Float64Array(S), from = new Int32Array(S), stamp = new Int32Array(S);
  let tick = 0, work = 0;
  const FIN = 1 << 26;
  // starts: [{n, o}] ; goalNodes: Set|null ; finish(n, d) -> [extraCost, tag] | null
  function search(net, starts, goalNodes, finish, limit) {
    tick++;
    const h = new Heap(), i = net.i, fin = [];
    // Distance still to go (to the box around the goals) steers the search; it never overestimates.
    let g0 = 1e9, g1 = -1e9, g2 = 1e9, g3 = -1e9;
    if (goalNodes && !finish) for (const n of goalNodes) { const x = X(n), y = Y(n); g0 = Math.min(g0, x); g1 = Math.max(g1, x); g2 = Math.min(g2, y); g3 = Math.max(g3, y); }
    const togo = goalNodes && !finish ? n => { const x = X(n), y = Y(n); return Math.max(0, g0 - x, x - g1) + Math.max(0, g2 - y, y - g3); } : () => 0;
    const relax = (n, d, c, f) => { const s = n * 4 + d; if (stamp[s] === tick && dist[s] <= c + 1e-6) return; stamp[s] = tick; dist[s] = c; from[s] = f; h.push(c + togo(n), s); };
    for (const { n, o, tree } of starts) {
      if (finish && o !== undefined) { const e = finish(n, o); if (e) { fin.push({ n, d: o, tag: e[1], s: -1 }); h.push(e[0] + 0.5, FIN + fin.length - 1); } }
      const own = net.mask.get(n) || 0;
      if (other(n, i)) continue;
      const wires = (own & 1) + ((own >> 1) & 1) + ((own >> 2) & 1) + ((own >> 3) & 1);
      for (let d = 0; d < 4; d++) {
        if (own & BIT[d]) continue;
        const c = tree ? (wires >= 3 ? 7 : wires === 2 ? 1.6 : 0.8) : o === undefined || o === d ? 0 : 1.2;
        step(n, d, c, -1);
      }
    }
    function step(n, d, c, f) {
      const x = X(n) + DIRV[d][0], y = Y(n) + DIRV[d][1];
      if (!inside(x, y) || (onRail(y) && !(d & 1 && net.k === (y === railT ? A.power : A.ground)))) return;
      const m = n + DIRV[d][0] + DIRV[d][1] * W;
      const p = pinNet[m];
      if (p >= 0 && p !== i) return;
      if (block[m] && p !== i) return;
      if (p === i && !(goalNodes && goalNodes.has(m))) { if (!net.mask.has(m) && !(net.rail)) return; }
      // leaving a node backwards into a body is prevented by block[]
      if (!passable(m, i, d)) return;
      const cross = other(m, i);
      if (net.mask.has(m) && !(goalNodes && goalNodes.has(m))) return;
      relax(m, d, c + 1 + (cross ? 5 : 0) + (txt[m] ? 9 : 0) + parallel(m, i, d) * 0.7 + (net.under !== undefined && y < net.under ? 0.7 : 0), f);
    }
    while (h.size) {
      const s = h.pop(), k = h.topK; work++;
      if (k > limit) return null;
      if (s >= FIN) { const q = fin[s - FIN]; return { cost: k, end: q.n, tag: q.tag, path: q.s < 0 ? [] : trace(q.s), d: q.d }; }
      const n = s >> 2, d = s & 3, c = dist[s];
      if (k > c + togo(n) + 1e-4) continue;
      if (goalNodes && goalNodes.has(n) && !other(n, i)) return { cost: c, end: n, path: trace(s), d };
      const busy = other(n, i);
      if (finish && !busy) { const e = finish(n, d); if (e) { fin.push({ n, d, tag: e[1], s }); h.push(c + e[0], FIN + fin.length - 1); } }
      for (let e = 0; e < 4; e++) {
        if (e === OPP[d] || (busy && e !== d)) continue;
        step(n, e, c + (e === d ? 0 : 2.2), s);
      }
    }
    return null;
  }
  function trace(s) { // list of [node, dir] edges
    const out = [];
    while (s >= 0) { const n = s >> 2, d = s & 3; out.push([n - DIRV[d][0] - DIRV[d][1] * W, d]); s = from[s]; }
    return out.reverse();
  }

  // --- marks: net labels, ports, supply symbols
  const labelBox = (n, d, w) => { const x = X(n), y = Y(n); return d === 0 ? [x, y - 0.6, x + w + 1, y + 0.6] : d === 2 ? [x - w - 1, y - 0.6, x, y + 0.6] : d === 3 ? [x - w / 2 - 0.4, y - 2, x + w / 2 + 0.4, y] : [x - w / 2 - 0.4, y, x + w / 2 + 0.4, y + 2]; };
  const finishLabel = net => {
    const w = textW(net.net.name) + 0.4, dc = net.level ? [0, 30, 0, 30] : net.dir === 'out' ? [0, 10, 10, 10] : net.dir === 'in' ? [2, 9, 0, 9] : [0.5, 7, 0, 7];
    const xs = net.pins.map(p => p.x), far = net.dir === 'out' ? n => 0.4 * (Math.max(...xs) - X(n)) : net.dir === 'in' ? n => 0.4 * (X(n) - Math.min(...xs)) : () => 0; // outputs leave at the right end, inputs enter at the left
    return (n, d) => { const b = labelBox(n, d, w); return boxFree(b, net.i, n) && !occAt(n, net.i) ? [dc[d] + Math.max(0, far(n)), { type: 'label', d, box: b }] : null; };
  };
  const occAt = (n, i) => other(n, i);
  const finishRail = net => {
    const up = net.rail === 'p', main = net.k === (up ? A.power : A.ground), line = main && (up ? useTop : useBot) ? (up ? railT : railB) : null, D = up ? 3 : 1;
    const w = up || !main ? textW(net.net.name) : 0;
    return (n, d) => {
      if (d !== D) return null;
      if (Y(n) === line) return [0, { type: 'rail', d }];
      const x = X(n), y = Y(n), hw = Math.max(1, w / 2);
      const b = up ? [x - hw, y - 2, x + hw, y] : [x - hw, y, x + hw, y + (w ? 3 : 1.4)];
      return boxFree(b, net.i, n) ? [line !== null ? 9 : 1, { type: 'supply', d, box: b, named: !!w }] : null;
    };
  };
  const commit = (net, r) => {
    for (const [n, d] of r.path) addEdge(net, n, d);
    if (r.tag) { const k = { ...r.tag, x: X(r.end), y: Y(r.end), n: r.end, box: r.tag.box || [0, 0, -1, -1] }; net.marks.push(k); box(txt, k.box, 1); if (!net.mask.has(r.end)) setMask(net, r.end, 0); }
  };
  let failed = 0;
  // Kept wires and symbols go down as they were; uprights grow or shrink with their rail.
  function lay(net, f) {
    const up = net.rail === 'p', line = up ? railT : railB, moved = f.marks.some(m => m.type === 'rail' && m.y !== line);
    let { wires, marks } = f;
    if (moved) {
      wires = wires.map(w => w.y1 === w.y2 ? w : { x1: w.x1, x2: w.x1, y1: up ? Math.max(line, Math.min(w.y1, w.y2)) : Math.min(w.y1, w.y2), y2: up ? Math.max(w.y1, w.y2) : Math.min(line, Math.max(w.y1, w.y2)) }).filter(w => w.y1 < w.y2 || w.y1 === w.y2 && w.x1 !== w.x2);
      for (const m of marks) if (m.type === 'rail' && (up ? m.y > line : m.y < line)) wires.push({ x1: m.x, x2: m.x, y1: m.y, y2: line });
      marks = marks.map(m => (m.type === 'rail' ? { ...m, y: line } : m));
    }
    for (const w of wires) { const d = w.y1 === w.y2 ? 0 : 1, L = Math.abs(w.x2 - w.x1) + Math.abs(w.y2 - w.y1), n = id(Math.min(w.x1, w.x2), Math.min(w.y1, w.y2)); for (let i = 0; i < L; i++) addEdge(net, n + i * (d ? W : 1), d); }
    for (const m of marks) { const k = { type: m.type, d: m.d, box: m.box, named: m.named, x: m.x, y: m.y, n: id(m.x, m.y) }; net.marks.push(k); box(txt, k.box, 1); if (!net.mask.has(k.n)) setMask(net, k.n, 0); }
  }
  // Put one supply symbol or name at the place asked for, or the nearest one that is free, and wire it to its part.
  function putMark(net, { type, d: was, x, y, from }) {
    const tree = new Set([id(...from)]), pinAt = new Map(net.pins.map(p => [p.n, p]));
    for (const n of tree) for (let d = 0; d < 4; d++) if ((net.mask.get(n) || 0) & BIT[d]) tree.add(n + DIRV[d][0] + DIRV[d][1] * W);
    const up = net.rail === 'p', line = own(net.k) ? (up ? railT : railB) : null, w = textW(net.net.name), named = type === 'supply' && (up || line === null && net.k !== A.ground);
    const ty = type === 'label' ? Math.max(useTop ? railT + 1 : oy, Math.min(useBot ? railB - 1 : oy + Hh - 1, y)) : y;
    const f = (n, d) => {
      const X0 = X(n), Y0 = Y(n);
      if (type === 'supply') {
        if (d !== (up ? 3 : 1)) return null;
        if (Y0 === line) return [30 * Math.hypot(X0 - x, Math.max(0, (up ? y - line : line - y) - 0.5)), { type: 'rail', d }]; // dropped on its own rail: joins it
        const hw = Math.max(1, named ? w / 2 : 0), b = up ? [X0 - hw, Y0 - 2, X0 + hw, Y0] : [X0 - hw, Y0, X0 + hw, Y0 + (named ? 3 : 1.4)];
        return boxFree(b, net.i, n) ? [30 * Math.hypot(X0 - x, Y0 - ty), { type, d, box: b, named }] : null;
      }
      const b = labelBox(n, d, w + 0.4);
      return boxFree(b, net.i, n) && !other(n, net.i) ? [30 * Math.hypot(X0 - x, Y0 - ty) + (d === was ? 0 : 4), { type, d, box: b }] : null;
    };
    const r = search(net, [...tree].map(n => { const p = pinAt.get(n); return p && !net.mask.get(n) ? { n, o: p.o } : { n, tree: 1 }; }), null, f, 3000);
    if (r) commit(net, r); else net.fail = 1;
  }
  function routeNet(net) {
    clear(net); net.fail = 0;
    const pins = net.pins;
    if (!pins.length) return;
    for (const p of pins) if (!net.mask.has(p.n)) setMask(net, p.n, 0);
    if (net.rail) {
      const done = new Set();
      if (net.keep) { lay(net, net.keep); net.marks.forEach(m => done.add(m.n)); for (const [n, m] of net.mask) if (m) done.add(n); }
      const f = finishRail(net), ord = pins.slice().sort((a, b) => (net.rail === 'p' ? a.y - b.y : b.y - a.y) || a.x - b.x);
      const tree = new Set([...done].filter(n => net.mask.get(n) && !net.marks.some(m => m.n === n)));
      for (const p of ord) {
        if (tree.has(p.n) || done.has(p.n)) continue;
        // let the search end on wire already tied to the rail
        const goals = new Set([...tree].filter(n => !other(n, net.i)));
        const r = search(net, [{ n: p.n, o: p.o }], goals.size ? goals : null, f, 400);
        if (!r) { net.fail++; failed++; continue; }
        commit(net, r); tree.add(p.n);
        let n = p.n; for (const [a, d] of r.path) { tree.add(a); n = a + DIRV[d][0] + DIRV[d][1] * W; tree.add(n); }
        if (r.tag?.type === 'supply' ) tree.delete(r.end);
      }
      return;
    }
    const gates = pins.every(p => (isTran(p.d) && (p.p === ctl(p.d) || p.p === 'b')) || (p.d.kind === 'x' && p.d.side.l.includes(p.p)));
    const cut = net.fold ? CUT * 2.2 : pins.length <= 3 && !net.dir ? CUT * 1.4 : gates && net.dir === 'in' ? CUT * 0.45 : CUT;
    const left = new Map(); pins.forEach(p => { if (!left.has(p.n)) left.set(p.n, p); });
    const clusters = [];
    while (left.size) {
      const p0 = left.values().next().value; left.delete(p0.n);
      const tree = new Map([[p0.n, p0]]);
      const twin = p => { if (p?.twin && left.has(p.twin.n)) { left.delete(p.twin.n); tree.set(p.twin.n, p.twin); } };
      twin(p0);
      while (left.size) {
        const starts = [...tree].map(([n, p]) => (p && !(net.mask.get(n)) ? { n, o: p.o } : { n, tree: 1 }));
        // Same-height pins with a clear straight line come first: symmetric tails, mirror gates.
        let r = null;
        const level = new Map();
        for (const [n, p] of tree) if (p) for (const q of left.values()) if ((q.y === p.y || q.x === p.x) && q.n !== n) { const w = Math.abs(q.x - p.x) + Math.abs(q.y - p.y); if (!level.has(q.n) || level.get(q.n) > w) level.set(q.n, w); }
        if (level.size) r = search(net, starts, new Set(level.keys()), null, Math.min(cut, Math.min(...level.values()) + 3.4));
        r ||= search(net, starts, new Set(left.keys()), null, cut);
        if (!r) break;
        commit(net, r);
        for (const [a, d] of r.path) { const b = a + DIRV[d][0] + DIRV[d][1] * W; for (const q of [a, b]) if (!tree.has(q)) tree.set(q, left.get(q) || null); }
        const got = left.get(r.end); left.delete(r.end); twin(got);
      }
      clusters.push(tree);
    }
    net.clusters = clusters.length;
    if (clusters.length > 1 || net.dir || pins.length === 1) {
      const f = finishLabel(net);
      for (const tree of clusters) {
        const starts = [...tree].map(([n, p]) => (p && !net.mask.get(n) ? { n, o: p.o } : { n, tree: 1 }));
        const r = search(net, starts, null, f, 400);
        if (!r) { net.fail++; failed++; continue; }
        commit(net, r);
      }
    }
  }

  const span = n => { const a = n.pins.map(p => p.x), b = n.pins.map(p => p.y); return Math.max(...a) - Math.min(...a) + Math.max(...b) - Math.min(...b); };
  const cls = n => (n.level ? -1 : n.pins.length === 2 && !n.rail && n.pins[0].x === n.pins[1].x ? 0 : n.rail ? 1 : n.pins.length === 1 ? 2 : 3);
  const ordr = N.filter(n => n.pins.length).sort((a, b) => cls(a) - cls(b) || span(a) - span(b) || a.i - b.i);
  const held = new Set();
  for (const net of N) {
    const f = Object.hasOwn(fixed, net.k) ? fixed[net.k] : null;
    if (!f) continue;
    if (f.partial) { net.keep = f; continue; } // only what is missing is wired again
    held.add(net);
    for (const p of net.pins) if (!net.mask.has(p.n)) setMask(net, p.n, 0);
    lay(net, f);
  }
  const open = ordr.filter(n => !held.has(n));
  open.forEach(routeNet);
  for (const net of held) if (fixed[net.k].want) putMark(net, fixed[net.k].want);
  for (let k = 0; k < passes; k++) for (const n of open) routeNet(n);
  failed = N.reduce((a, n) => a + (n.fail || 0), 0);

  // --- collect drawing
  const wires = [], dots = [], marks = [];
  let len = 0, bends = 0, cross = 0, labels = 0, overText = 0, joins4 = 0;
  for (const net of N) {
    const pinAt = new Map(net.pins.map(p => [p.n, p]));
    for (const [n, m] of net.mask) {
      const lead = pinAt.has(n) ? BIT[OPP[pinAt.get(n).o]] : 0;
      const markLead = net.marks.some(k => k.n === n && k.type !== 'rail') ? 1 : 0;
      const deg = (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1) + (lead ? 1 : 0);
      if (deg + (markLead && deg > 1 ? 1 : 0) >= 3) dots.push({ x: X(n), y: Y(n), net: net.k });
      if (deg >= 4) joins4++;
      if (m && m !== 5 && m !== 10 && deg === 2 && !lead) bends++;
      else if (lead && deg === 2 && (m | lead) !== 5 && (m | lead) !== 10) bends += 0.6;
      if (m && txt[n] && !net.marks.some(k => k.n === n)) overText++;
      if ((occ1[n] >= 0 && occ1[n] !== net.i && m1[n]) || (occ2[n] >= 0 && occ2[n] !== net.i && m2[n])) cross += 0.5;
      for (const [d, back] of [[0, 4], [1, 8]]) { // straight runs start where nothing arrives from behind
        if (!(m & BIT[d])) continue;
        const stop = q => { const w = net.mask.get(q), l = pinAt.has(q); return l || !(w === 5 || w === 10); };
        if (m & back && !stop(n)) continue;
        let q = n, L = 0;
        do { q += DIRV[d][0] + DIRV[d][1] * W; L++; } while (!stop(q));
        wires.push({ x1: X(n), y1: Y(n), x2: X(q), y2: Y(q), net: net.k }); len += L;
      }
    }
    for (const k of net.marks) { marks.push({ ...k, net: net.k, name: net.net.name, rail: net.rail, dir: net.dir }); if (k.type === 'label' && !net.dir) labels++; }
    if (net.dir && !net.rail) labels += Math.max(0, (net.clusters || 1) - 1);
  }
  const rails = [];
  for (const [k, y, on, set] of [[A.power, railT, useTop, setT], [A.ground, railB, useBot, setB]]) if (on) {
    const xs = marks.filter(m => m.type === 'rail' && m.net === k).map(m => m.x);
    if (xs.length) { rails.push({ net: k, name: nets[k].name, y, x1: Math.min(...xs, set.x1 ?? Math.min(...xs) - 2), x2: Math.max(...xs, set.x2 ?? Math.max(...xs) + 2), rail: nets[k].rail }); for (const x of new Set(xs)) dots.push({ x, y, net: k }); }
  }
  const supplies = marks.filter(m => m.type === 'supply').length;
  const area = (x1 - x0) * (y1 - y0);
  const score = failed * 500 + cross * 9 + bends * 2.2 + len * 0.22 + labels * 9 + overText * 60 + joins4 * 3 + supplies * (useTop || useBot ? 0.8 : 0) + area * 0.004 + (x1 - x0) * 0.1;
  return { work, A, geo, shapes, wires, dots, marks, rails, railY: [useTop ? railT : null, useBot ? railB : null], score, stats: { failed, cross, bends, len, labels, overText }, failed };
}
