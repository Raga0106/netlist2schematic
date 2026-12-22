// Turns a parsed cell into electrical roles: rails, vertical / horizontal devices, recognised structures.
import { isGroundName, isPowerName, num } from './parse.js';

export const isMos = d => /mos$|jf$/.test(d.kind);
export const isBjt = d => d.kind === 'npn' || d.kind === 'pnp';
export const isTran = d => isMos(d) || isBjt(d);
const P_KIND = { pmos: 1, pnp: 1, pjf: 1 };
export const isP = d => !!P_KIND[d.moscap || d.kind];
export const ctl = d => (isBjt(d) ? 'b' : 'g');
export const src = d => (isBjt(d) ? 'e' : 's');
export const drn = d => (isBjt(d) ? 'c' : 'd');
// A port that drives nothing but one side of a differential pair (or of a complementary pair of pairs).
export const pairInput = n => n.dir === 'in' && n.pins.length > 0 && n.pins.every(q => isTran(q.d) && q.p === ctl(q.d) && q.d.dp !== undefined) && (n.pins.length === 1 || (n.pins.length === 2 && (n.pins[0].d.mate === n.pins[1].d.id || (n.pins[0].d.split !== undefined && n.pins[0].d.split === n.pins[1].d.split))));

const isBulkName = n => /^inh_/i.test(n); // Virtuoso inherited connection

export function pinDirs(cell, ast, seen = new Set()) {
  // Direction of each port of a cell: annotated, by name, or from what it is wired to inside.
  const dirs = { ...cell.dirs };
  if (seen.has(cell)) return dirs;
  seen.add(cell);
  const use = {};
  for (const d of cell.devices) {
    let sub = null;
    if (d.kind === 'x' && !d.dirs) { const s = ast.subckts[d.model.toLowerCase()]; if (s) { const k = pinDirs(s, ast, new Set(seen)); sub = p => k[p.toLowerCase()]; } }
    for (const p in d.pins) {
      const u = (use[d.pins[p]] ||= { in: 0, out: 0 });
      if (isTran(d)) { if (p === 'b' && isMos(d)) continue; p === ctl(d) ? u.in++ : u.out++; }
      else if (d.dirs) u[d.dirs[p] === 'in' ? 'in' : 'out']++;
      else if (sub) { const x = sub(p); if (x === 'in') u.in++; else if (x === 'out') u.out++; }
    }
  }
  for (const p of cell.ports) {
    const n = cell.names[p];
    if (isPowerName(n)) dirs[p] = 'power';
    else if (isBulkName(n)) dirs[p] = 'bulk';
    else if (isGroundName(n)) dirs[p] = 'ground';
    else if (!dirs[p]) {
      const u = use[p] || { in: 0, out: 0 };
      if (/^v?out|^q[nb]?$|^y$|^z[nb]?$|^v?o[pn]?$/i.test(n)) dirs[p] = 'out';
      else if (/^v?in|^clk|^ck|^en|^[ad]$|^vb|^vc[mnp]|^b[inp]|^i?(bias|ref|bn|bp)/i.test(n)) dirs[p] = 'in';
      else if (u.in && !u.out) dirs[p] = 'in';
      else if (u.out) dirs[p] = 'out';
      else dirs[p] = 'in';
    }
  }
  return dirs;
}

export function analyze(cell, ast) {
  const devs = cell.devices.map((d, i) => ({ ...d, id: i, pins: { ...d.pins } }));
  // A MOS with source and drain on one net carries no channel current: it is a capacitor, gate against the rest.
  const usual = {};
  for (const d of devs) if (isMos(d) && d.pins.b !== undefined && d.pins.b !== d.pins.s && d.pins.d !== d.pins.s) { const u = (usual[isP(d)] ||= {}); u[d.pins.b] = (u[d.pins.b] || 0) + 1; }
  const common = P => Object.entries(usual[P] || {}).sort((x, y) => y[1] - x[1])[0]?.[0];
  for (const d of devs) if (/mos$/.test(d.kind) && d.pins.d === d.pins.s && d.pins.g !== d.pins.s) {
    const { g, s, b } = d.pins, tied = b === undefined || b === s;
    const own = isP(d) ? isPowerName(cell.names[b] ?? '') : isGroundName(cell.names[b] ?? ''); // bulk on its usual rail
    if (!tied && !(b === common(isP(d)) && (isGroundName(cell.names[b]) || isPowerName(cell.names[b]))) && !(own && common(isP(d)) === undefined)) continue;
    d.moscap = d.kind; d.kind = 'c'; d.pins = tied ? { 1: g, 2: s } : { 1: g, 2: s, b }; d.tiedBulk = b !== undefined && tied;
  }
  const nets = {};
  devs.forEach(d => { for (const p in d.pins) (nets[d.pins[p]] ||= { key: d.pins[p], name: cell.names[d.pins[p]], pins: [] }).pins.push({ d, p }); });
  for (const p of cell.ports) nets[p] ||= { key: p, name: cell.names[p], pins: [] };
  const N = Object.values(nets);
  const dirs = pinDirs(cell, ast);
  const isTop = cell === ast.top;
  if (isTop) for (const n of N) {
    if (dirs[n.key]) continue;
    if (isPowerName(n.name)) dirs[n.key] = 'power'; else if (isGroundName(n.name)) dirs[n.key] = 'ground';
  }

  // Rails
  const gnd = new Set(N.filter(n => isGroundName(n.name)).map(n => n.key));
  const pwr = new Set(N.filter(n => isPowerName(n.name)).map(n => n.key));
  const vote = (kind, set) => {
    const c = {};
    devs.forEach(d => { if (d.kind === kind && !gnd.has(d.pins.b) && !pwr.has(d.pins.b) && d.pins.b === d.pins.s) c[d.pins.b] = (c[d.pins.b] || 0) + 1; });
    const best = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
    if (best) set.add(best[0]);
  };
  if (!gnd.size) vote('nmos', gnd);
  if (!pwr.size) vote('pmos', pwr);
  if (!pwr.size) for (const d of devs) // unnamed supply: DC source whose + side feeds sources of P devices
    if (d.kind === 'v' && gnd.has(d.pins[2]) && nets[d.pins[1]].pins.some(q => isTran(q.d) && isP(q.d) && q.p === src(q.d))) pwr.add(d.pins[1]);
  const count = k => nets[k].pins.reduce((a, q) => a + (isMos(q.d) && q.p === 'b' ? 0.001 : 1), 0); // bulk ties do not make a net the main rail
  const primary = set => [...set].sort((a, b) => count(b) - count(a))[0] ?? null;
  const power = primary(pwr), ground = primary(gnd);
  const rail = n => (pwr.has(n) ? 'p' : gnd.has(n) ? 'g' : null);
  for (const n of N) { n.rail = rail(n.key); n.dir = cell.ports.includes(n.key) ? dirs[n.key] : null; }

  // Terminals of the current path: [upper, lower]
  const ends = d => {
    if (d.kind === 'nmos' || d.kind === 'njf') return ['d', 's'];
    if (d.kind === 'pmos' || d.kind === 'pjf') return ['s', 'd'];
    if (d.kind === 'npn') return ['c', 'e'];
    if (d.kind === 'pnp') return ['e', 'c'];
    return ['1', '2'];
  };
  const two = devs.filter(d => d.kind !== 'x');
  two.forEach(d => { d.path = ends(d); d.dc = d.kind !== 'c'; });
  const A = d => d.pins[d.path[0]], B = d => d.pins[d.path[1]];
  const swap = d => { d.path = [d.path[1], d.path[0]]; };

  const pullUp = (n, not) => nets[n].pins.some(({ d, p }) => d !== not && isTran(d) && isP(d) && p === drn(d));
  const pullDn = (n, not) => nets[n].pins.some(({ d, p }) => d !== not && isTran(d) && !isP(d) && p === drn(d));
  const driven = (n, not) => pullUp(n, not) && pullDn(n, not);

  const reach = (start, dirn, not) => { // can `start` reach a rail going up (1) / down (0) through DC devices?
    const seen = new Set([start]), st = [start];
    while (st.length) {
      const n = st.pop(), r = rail(n);
      if (r) { if (r === (dirn ? 'p' : 'g')) return true; continue; }
      for (const { d, p } of nets[n].pins) {
        if (d === not || (Array.isArray(not) && not.includes(d)) || !d.path || !d.dc || d.flat) continue;
        const [a, b] = d.path;
        let to = null;
        if (d.kind === 'r' || d.kind === 'l' || d.kind === 'v') to = p === a ? d.pins[b] : d.pins[a];
        else if (dirn && p === b) to = d.pins[a];
        else if (!dirn && p === a) to = d.pins[b];
        if (to !== null && !seen.has(to)) { seen.add(to); st.push(to); }
      }
    }
    return false;
  };
  // A device that carries a branch current from the supply side to the ground side stands upright, whatever its gate does.
  const inBranch = (hi, lo, not) => reach(hi, 1, not) && reach(lo, 0, not) && (!reach(lo, 1, not) || !reach(hi, 0, not));
  // Pass devices / transmission gates lie flat.
  const structures = [];
  const chan = d => [d.pins[drn(d)], d.pins[src(d)]].sort().join('|');
  const mos = devs.filter(isMos);
  for (const n of mos) if (!isP(n)) {
    if (rail(A(n)) || rail(B(n))) continue;
    const p = mos.find(q => isP(q) && !q.flat && chan(q) === chan(n) && q.pins.g !== n.pins.g);
    if (p && inBranch(A(n), B(n), [n, p]) && A(p) === A(n)) { n.beside = p.id; p.beside = n.id; structures.push({ type: '浮動偏壓對', devs: [p, n] }); continue; }
    if (p) { n.flat = p.flat = true; n.tg = p.id; p.tg = n.id; structures.push({ type: '傳輸閘', devs: [p, n] }); }
  }
  const passEnd = (n, me) => driven(n, me) || (nets[n].dir && nets[n].pins.length === 1) ||
    nets[n].pins.every(q => q.d === me || q.d.kind === 'c' || q.d.kind === 'x' || q.d.kind === 'v' || (isTran(q.d) && q.p === ctl(q.d)) || q.d.flat);
  for (const d of mos) if (!d.flat && d.beside === undefined && !inBranch(A(d), B(d), d) && !rail(A(d)) && !rail(B(d)) && A(d) !== B(d) && passEnd(A(d), d) && passEnd(B(d), d)) {
    d.flat = true; structures.push({ type: '開關', devs: [d] });
  }

  // Two-terminal parts: vertical when they carry the branch current, otherwise flat.
  const passive = d => 'rcl'.includes(d.kind);
  for (const d of two) if (!isTran(d)) {
    const [a, b] = [A(d), B(d)], ra = rail(a), rb = rail(b);
    if (ra === 'g' || rb === 'p') { if (!(rb === 'g' && ra === 'g')) swap(d); continue; }
    if (ra || rb) continue;
    if (!d.dc) { d.flat = true; continue; }
    if (d.kind === 'i' || d.kind === 'd') { if (!(reach(a, 1, d) || reach(b, 0, d))) d.flat = true; continue; }
    const s = n => [reach(n, 1, d), reach(n, 0, d)];
    const [au, ad] = s(a), [bu, bd] = s(b);
    const above = (xu, xd, xn, yu, yd, yn) => (xu && !xd && yd && !driven(xn, d)) || (xu && yd && !yu && !driven(xn, d) && !(xd && nets[xn].pins.every(q => !isTran(q.d) || q.p !== src(q.d))));
    if (above(au, ad, a, bu, bd, b)) continue;
    if (above(bu, bd, b, au, ad, a)) { swap(d); continue; }
    d.flat = true;
  }
  for (const n of N) if (n.dir && !n.rail && !cell.dirs[n.key] && n.pins.length && n.pins.every(q => q.d.flat && isTran(q.d) && q.p !== ctl(q.d))) n.dir = /^v?in|^d$|^a$/i.test(n.name) ? 'in' : /^v?out|^q|^b$/i.test(n.name) ? 'out' : 'io';
  // A series resistor/capacitor between a flat part and a rail-less node stays flat; done above.

  const vert = two.filter(d => !d.flat);
  // Structure recognition -----------------------------------------------------
  const tr = vert.filter(isTran), pairOf = new Map();
  const c = d => d.pins[ctl(d)], s = d => d.pins[src(d)], q = d => d.pins[drn(d)];
  for (let i = 0; i < tr.length; i++) for (let j = i + 1; j < tr.length; j++) {
    const a = tr[i], b = tr[j];
    if (a.kind !== b.kind || pairOf.has(a) || pairOf.has(b)) continue;
    if (c(a) === q(b) && c(b) === q(a) && c(a) !== c(b)) {
      a.xc = b.id; b.xc = a.id; pairOf.set(a, b); pairOf.set(b, a);
      structures.push({ type: '交叉耦合對', devs: [a, b] });
    }
  }
  for (let i = 0; i < tr.length; i++) for (let j = i + 1; j < tr.length; j++) {
    const a = tr[i], b = tr[j];
    if (a.kind !== b.kind || pairOf.has(a) || pairOf.has(b)) continue;
    if (s(a) === s(b) && !rail(s(a)) && c(a) !== c(b) && q(a) !== q(b) &&
        nets[s(a)].pins.some(x => x.d !== a && x.d !== b && x.d.path && x.p === (isP(a) ? x.d.path[1] : x.d.path[0]))) {
      a.dp = b.id; b.dp = a.id; pairOf.set(a, b); pairOf.set(b, a);
      structures.push({ type: '差動對', devs: [a, b] });
    }
  }
  // Rail-to-rail inputs: a P pair and an N pair driven by the same two gates.
  for (const a of tr) if (isP(a) && a.dp !== undefined && a.id < a.dp) {
    const b = devs[a.dp], m = tr.find(x => !isP(x) && x.dp !== undefined && c(x) === c(a) && c(devs[x.dp]) === c(b) && x.mate === undefined);
    if (!m) continue;
    const k = devs[m.dp];
    a.mate = m.id; m.mate = a.id; b.mate = k.id; k.mate = b.id;
    structures.push({ type: '互補輸入對', devs: [a, b, m, k] });
  }
  // Split inputs (recycling folded cascode): two devices per side on one tail.
  for (const a of tr) if (a.dp !== undefined && a.split === undefined && a.mate === undefined) {
    const g = tr.filter(x => x.kind === a.kind && x.dp !== undefined && s(x) === s(a)), l = g.filter(x => c(x) === c(a)), r = g.filter(x => c(x) !== c(a));
    if (g.length !== 4 || l.length !== 2 || r.length !== 2 || c(r[0]) !== c(r[1])) continue;
    g.forEach(x => { x.split = a.id; });
    structures.push({ type: '分裂輸入對', devs: [...l, ...r] });
  }
  // What a MOS capacitor is there for follows from the two nets it joins.
  for (const d of devs) if (d.moscap) {
    const g = d.pins[1], o = d.pins[2], t = tr.find(x => c(x) !== q(x) && ((c(x) === g && q(x) === o) || (c(x) === o && q(x) === g)));
    const use = t ? 'Miller 補償' : rail(g) && rail(o) ? '電源去耦' : rail(g) || rail(o) ? '對地/電源' : '耦合';
    structures.push({ type: `MOS 電容（${use}）`, devs: t ? [d, t] : [d] });
  }
  const mirrors = {};
  for (const d of tr) if (d.xc === undefined) (mirrors[`${d.kind}|${c(d)}|${rail(s(d)) ? s(d) : '~'}`] ||= []).push(d);
  for (const k in mirrors) {
    const g = mirrors[k];
    if (g.length < 2 || rail(c(g[0]))) continue;
    const onRail = rail(s(g[0]));
    const drivenGate = nets[c(g[0])].pins.some(x => isTran(x.d) && x.p !== ctl(x.d) && x.p !== 'b');
    const diode = g.find(d => c(d) === q(d));
    if (onRail && (diode || drivenGate)) { g.forEach(d => { d.mirror = c(d); }); structures.push({ type: diode ? '電流鏡' : '共閘極電流源', devs: diode ? [diode, ...g.filter(x => x !== diode)] : g }); }
  }
  for (const u of tr) for (const l of tr) {
    if (u === l || u.kind !== l.kind || s(u) !== q(l) || u.dp !== undefined || u.xc !== undefined || c(u) === q(u)) continue;
    if (nets[s(u)].pins.filter(x => x.p !== 'b' && !(isTran(x.d) && x.p === ctl(x.d))).length <= 3 && c(u) !== c(l) && !(nets[c(u)].pins.some(x => isTran(x.d) && x.p === ctl(x.d) && isP(x.d) !== isP(u))))
      structures.push({ type: '疊接', devs: [u, l] });
  }
  for (const p of tr) if (isP(p) && isMos(p) && rail(s(p)) === 'p')
    for (const n of tr) if (isMos(n) && !isP(n) && rail(s(n)) === 'g' && c(n) === c(p) && q(n) === q(p)) { p.inv = n.id; n.inv = p.id; structures.push({ type: '反相器', devs: [p, n] }); }
  for (const d of two) if (d.flat && (passive(d))) {
    const t = tr.find(x => x.xc === undefined && (c(x) === A(d) && q(x) === B(d)) || x.xc === undefined && (c(x) === B(d) && q(x) === A(d)));
    if (t && !d.moscap) structures.push({ type: d.kind === 'c' ? '回授/補償電容' : '回授元件', devs: [d, t] });
  }

  // Bulk handling: implicit when it sits on the usual rail.
  let hiddenBulk = { n: null, p: null };
  const usualBulk = P => { // the rail most bulks of this polarity share
    const c = {};
    for (const d of devs) if ((isMos(d) || d.moscap) && isP(d) === P && rail(d.pins.b)) c[d.pins.b] = (c[d.pins.b] || 0) + 1;
    return Object.entries(c).sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
  }, bulkP = usualBulk(true), bulkN = usualBulk(false);
  for (const d of devs) if ((isMos(d) || d.moscap) && d.pins.b !== undefined) {
    const want = isP(d) ? bulkP : bulkN;
    if (d.pins.b === d.pins.s && !rail(d.pins.s)) d.bulk = 'tie';
    else if (d.pins.b === want) { d.bulk = 'hidden'; hiddenBulk[isP(d) ? 'p' : 'n'] = want; }
    else d.bulk = 'pin';
  }
  // Blocks whose contents are unknown: a net nobody drives yet is an output of the block with the fewest other choices.
  const blind = devs.filter(d => d.kind === 'x' && !d.dirs && !ast.subckts[d.model.toLowerCase()]), guess = new Map();
  if (blind.length) {
    const dirIn = (d, p) => { const sub = ast.subckts[d.model.toLowerCase()]; return d.dirs ? d.dirs[p] : pinDirs(sub, ast)[p.toLowerCase()]; };
    const driven = new Set(), wanted = new Set();
    for (const n of N) for (const { d, p } of n.pins) {
      if (n.dir === 'in' || n.rail || (isTran(d) && p !== ctl(d) && p !== 'b') || d.kind === 'v') driven.add(n.key);
      if (isTran(d) && p === ctl(d)) wanted.add(n.key);
      if (d.kind === 'x' && !blind.includes(d)) { const k = dirIn(d, p); if (k === 'out') driven.add(n.key); if (k === 'in') wanted.add(n.key); }
    }
    const open = d => Object.keys(d.pins).filter(p => !driven.has(d.pins[p]) && wanted.has(d.pins[p]));
    for (const d of blind.slice().sort((a, b) => open(a).length - open(b).length || a.id - b.id)) {
      const g = {}, o = open(d);
      if (!o.length && !Object.values(d.pins).some(n => driven.has(n) && !rail(n))) continue; // nothing to go by
      for (const p in d.pins) if (o.includes(p)) { g[p] = 'out'; } else if (driven.has(d.pins[p])) g[p] = 'in';
      o.forEach(p => driven.add(d.pins[p]));
      guess.set(d, g);
    }
  }
  // Block pin sides
  for (const d of devs) if (d.kind === 'x') {
    const sub = d.dirs ? null : ast.subckts[d.model.toLowerCase()];
    const pd = sub ? pinDirs(sub, ast) : {};
    const side = { l: [], r: [], t: [], b: [] };
    Object.keys(d.pins).forEach((p, i, all) => {
      const dir = d.dirs ? d.dirs[p] : pd[p.toLowerCase()] || (rail(d.pins[p]) === 'p' ? 'power' : rail(d.pins[p]) === 'g' ? 'ground' : isBulkName(nets[d.pins[p]].name) ? 'bulk' : guess.get(d)?.[p] || (i < all.length / 2 ? 'in' : 'out'));
      side[{ in: 'l', out: 'r', io: i < all.length / 2 ? 'l' : 'r', power: 't', ground: 'b', bulk: 'b' }[dir]].push(p);
    });
    if (!side.l.length && side.r.length > 1) side.l = side.r.splice(0, side.r.length >> 1);
    d.side = side; d.sub = sub || null;
  }
  const order = ['互補輸入對', '分裂輸入對', '差動對', '浮動偏壓對', '交叉耦合對', '電流鏡', '共閘極電流源', '疊接', '反相器', 'MOS 電容', '傳輸閘', '開關', '回授/補償電容', '回授元件'];
  const at = x => order.findIndex(o => x.type.startsWith(o));
  structures.sort((x, y) => at(x) - at(y));
  return { cell, devs, nets, power, ground, pwr, gnd, structures, hiddenBulk, vert, flat: two.filter(d => d.flat), blocks: devs.filter(d => d.kind === 'x'), rail };
}
export { num };
