// Changes made by hand on a finished drawing. Everything not touched stays where it is, and every result is
// checked against the netlist again; a change that cannot be drawn correctly returns null.
import { shape, extent, textBox } from './geom.js';
import { route } from './route.js';
import { verify } from './scene.js';
import { ctl } from './analyze.js';

// The drawing as plain data: { pos: {name: [x, y]}, flip: {name: mirrored}, wires, marks,
// hand: [nets shaped by hand], rail: {t, b: {y, x1, x2}} for rails placed by hand }.
export const snapshot = (sc, hand = []) => ({
  pos: Object.fromEntries([...sc.geo].map(([d, g]) => [d.name, [g.x, g.y]])),
  flip: Object.fromEntries([...sc.geo].map(([d, g]) => [d.name, !!g.flip])),
  wires: sc.wires.map(({ net, x1, y1, x2, y2 }) => ({ net, x1, y1, x2, y2 })),
  marks: sc.marks.map(({ net, type, d, box, named, x, y }) => ({ net, type, d, box, named, x, y })), hand, rail: sc.rail,
});
function build(base, st, free, opt, keep = {}) { // free: nets to wire again, null keeps them all; keep: other contents for a net
  const geo = new Map(), fixed = {};
  for (const [d, g] of base.geo) { const [x, y] = st.pos[d.name], flip = st.flip[d.name]; geo.set(d, x === g.x && y === g.y && flip === !!g.flip ? g : { ...g, x, y, flip, hang: undefined }); }
  for (const k in base.A.nets) if (!free || !free.has(k)) fixed[k] = keep[k] || { wires: st.wires.filter(w => w.net === k), marks: st.marks.filter(m => m.net === k) };
  const sc = route({ ...base, geo }, { passes: 3, ...opt, fixed, rail: st.rail });
  sc.check = verify(sc); sc.hand = st.hand; sc.rail = st.rail;
  return sc;
}
const pinList = (geo, net) => { const out = []; for (const [d, g] of geo) { const h = shape(d, g); for (const p in h.pins) if (d.pins[p] === net) { out.push({ x: h.pins[p].x, y: h.pins[p].y, d }); if (h.thru && p === ctl(d)) out.push({ x: h.thru.x, y: h.thru.y, d }); } } return out; };
// The pieces of a net as drawn: a supply is usually many short wires, each with its own symbol or place on the rail.
function islands(st, geo, net) {
  const all = [...st.wires.filter(w => w.net === net).map(w => ({ w })), ...st.marks.filter(m => m.net === net).map(m => ({ m })), ...pinList(geo, net).map(p => ({ p }))], up = all.map((_, i) => i);
  const find = i => { while (up[i] !== i) i = up[i]; return i; }, ends = ({ w, m, p }) => w ? [[w.x1, w.y1], [w.x2, w.y2]] : [[(m || p).x, (m || p).y]];
  const on = ({ w, m, p }, [x, y]) => w ? x >= Math.min(w.x1, w.x2) && x <= Math.max(w.x1, w.x2) && y >= Math.min(w.y1, w.y2) && y <= Math.max(w.y1, w.y2) : (m || p).x === x && (m || p).y === y;
  for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) if (ends(all[i]).some(q => on(all[j], q)) || ends(all[j]).some(q => on(all[i], q))) up[find(i)] = find(j);
  const out = {}; all.forEach((q, i) => { const o = (out[find(i)] ||= { wires: [], marks: [], pins: [] }); q.w ? o.wires.push(q.w) : q.m ? o.marks.push(q.m) : o.pins.push(q.p); });
  return Object.values(out);
}
const lone = ([a, b, c, e], [p, q, r, s]) => a > r || c < p || b > s || e < q;
const core = (d, g) => { const s = shape(d, g), b = s.body.slice(); for (const p of Object.values(s.pins)) { b[0] = Math.min(b[0], p.x); b[1] = Math.min(b[1], p.y); b[2] = Math.max(b[2], p.x); b[3] = Math.max(b[3], p.y); } return b; };

function movePart(base, st, { part, to, mirror }) {
  const geo = build(base, st, null).geo, me = [...geo.keys()].find(d => d.name === part);
  if (!me) return null;
  const was = geo.get(me), g = { ...was, x: to ? Math.round(to[0]) : was.x, y: to ? Math.round(to[1]) : was.y, flip: !!was.flip !== !!mirror, hang: undefined };
  const rest = [...geo].filter(([d]) => d !== me).map(([d, q]) => [core(d, q), extent(d, q)]);
  const clear = q => { const a = core(me, q), b = extent(me, q); return rest.every(([c, e]) => lone(a, c) && (b[0] >= e[2] || b[2] <= e[0] || b[1] >= e[3] || b[3] <= e[1])); };
  // A mirrored part stays in its column whenever its symbol fits there; only its name may come close to a neighbour.
  let best = !to && rest.every(([c]) => lone(core(me, g), c)) ? { k: 0, q: g } : null; // on top of something else: slide to the nearest free place
  for (let r = 0; r <= 40 && !(best && best.k <= r); r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
    const k = Math.hypot(dx, dy); if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || (best && best.k <= k)) continue;
    const q = { ...g, x: g.x + dx, y: g.y + dy }; if (clear(q)) best = { k, q };
  }
  if (!best) return null;
  // Wire again what is connected to the part, and whatever it now stands on. Of a supply only the pieces concerned:
  // symbols placed by hand elsewhere stay. A symbol or name that belongs to this part alone goes along with it.
  const bx = extent(me, best.q), mv = [best.q.x - was.x, best.q.y - was.y], hits = b => !lone(b, bx);
  const wb = w => [Math.min(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.x1, w.x2), Math.max(w.y1, w.y2)], mb = m => m.type === 'rail' ? [m.x, m.y, m.x, m.y] : [Math.min(m.box[0], m.x), Math.min(m.box[1], m.y), Math.max(m.box[2], m.x), Math.max(m.box[3], m.y)];
  const touched = new Set(Object.values(me.pins));
  for (const w of st.wires) if (hits(wb(w))) touched.add(w.net);
  for (const m of st.marks) if (hits(mb(m))) touched.add(m.net);
  const along = i => ({ wires: i.wires.map(w => ({ ...w, x1: w.x1 + mv[0], x2: w.x2 + mv[0], y1: w.y1 + mv[1], y2: w.y2 + mv[1] })), marks: i.marks.map(m => ({ ...m, x: m.x + mv[0], y: m.y + mv[1], box: [m.box[0] + mv[0], m.box[1] + mv[1], m.box[2] + mv[0], m.box[3] + mv[1]] })) });
  const parts = carry => {
    const free = new Set(), keep = {}, marks = [];
    for (const k of touched) {
      const kept = [], isl = islands(st, geo, k); let gone = 0;
      for (const i of isl) {
        if (i.pins.some(p => p.d === me)) {
          if (carry && i.pins.every(p => p.d === me) && !i.marks.some(m => m.type === 'rail')) { const a = along(i); kept.push(a); marks.push(...a.marks.map(m => ({ ...m, net: k }))); } else gone++;
        } else if (i.wires.some(w => hits(wb(w))) || i.marks.some(m => hits(mb(m)))) gone++; else kept.push(i);
      }
      if (gone && !base.A.nets[k].rail) { free.add(k); continue; }
      keep[k] = { wires: kept.flatMap(i => i.wires), marks: kept.flatMap(i => i.marks), partial: gone > 0 };
    }
    return { free, keep, marks };
  };
  const next = f => ({ ...st, pos: { ...st.pos, [part]: [best.q.x, best.q.y] }, flip: { ...st.flip, [part]: best.q.flip }, hand: st.hand.filter(k => !f.has(k)) });
  const A = base.A, wide = new Set(Object.keys(A.nets).filter(k => touched.has(k) || !st.hand.includes(k))), all = new Set([...wide, A.power, A.ground]);
  // A symbol taken along must land on empty paper.
  const free = (sc, m) => ![...sc.shapes].some(([, s]) => over(s.body, m.box) || s.texts.some(t => over(textBox(t), m.box))) && !sc.wires.some(w => w.net !== m.net && over(wb(w), m.box)) && !sc.marks.some(q => q.type !== 'rail' && !(q.net === m.net && q.x === m.x && q.y === m.y) && over(q.box, m.box));
  for (const carry of mirror ? [false] : [true, false]) { const p = parts(carry), sc = build(base, next(p.free), p.free, {}, p.keep); if (sc.check.ok && p.marks.every(m => free(sc, m))) return sc; }
  for (const [f, opt] of [[wide, {}], [wide, { cut: 40 }], [all, {}]]) { const sc = build(base, next(f), f, opt); if (sc.check.ok) return sc; }
  return null;
}
const over = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

// A supply symbol, port or net name: its own bit of wire is taken away and drawn again to the new place.
function moveMark(base, st, { mark, by }) {
  const m = st.marks[mark]; if (!m || m.type === 'rail') return null;
  const { geo } = build(base, st, null), isl = islands(st, geo, m.net), me = isl.find(i => i.marks.includes(m)), pin = me.pins[0]; if (!pin) return null;
  const hold = new Set([...me.pins, ...me.marks.filter(q => q !== m)].map(p => key(p.x, p.y)));
  let es = me.wires.flatMap(w => { const h = w.y1 === w.y2, x = Math.min(w.x1, w.x2), y = Math.min(w.y1, w.y2), L = Math.abs(w.x2 - w.x1) + Math.abs(w.y2 - w.y1); return Array.from({ length: L }, (_, i) => h ? [x + i, y, x + i + 1, y] : [x, y + i, x, y + i + 1]); });
  for (let go = true; go;) { // from the symbol back to the first pin or branch
    const n = {}; for (const e of es) for (const k of [key(e[0], e[1]), key(e[2], e[3])]) n[k] = (n[k] || 0) + 1;
    const left = es.filter(e => [key(e[0], e[1]), key(e[2], e[3])].every(k => n[k] > 1 || hold.has(k))); go = left.length < es.length; es = left;
  }
  const rest = isl.filter(i => i !== me), want = { type: m.type, d: m.d, x: m.x + Math.round(by[0]), y: m.y + Math.round(by[1]), from: [pin.x, pin.y] };
  const keep = { [m.net]: { wires: [...rest.flatMap(i => i.wires), ...es.map(([x1, y1, x2, y2]) => ({ net: m.net, x1, y1, x2, y2 }))], marks: st.marks.filter(q => q.net === m.net && q !== m), want } };
  const sc = build(base, { ...st, hand: [...new Set([...st.hand, m.net])] }, null, {}, keep), at = sc.marks.filter(q => q.net === m.net);
  return sc.check.ok && !sc.failed && !at.some(q => q.type === m.type && q.x === m.x && q.y === m.y) ? sc : null;
}
// A supply rail moves up and down; pulled at one end it also gets longer or shorter.
function moveRail(base, st, { rail, by, end }) {
  const now = build(base, st, null), find = sc => sc.rails.find(r => (r.rail === 'p' ? 't' : 'b') === rail), r = find(now); if (!r) return null;
  const set = { ...st.rail?.[rail] };
  if (by[1]) set.y = r.y + Math.round(by[1]);
  if (end) set[end] = r[end] + Math.round(by[0]);
  const sc = build(base, { ...st, rail: { ...st.rail, [rail]: set } }, null), q = find(sc);
  if (set.y !== undefined) set.y = q.y; if (end) set[end] = q[end];
  return sc.check.ok && (q.y !== r.y || q.x1 !== r.x1 || q.x2 !== r.x2) ? sc : null;
}

const key = (x, y) => x + ',' + y;
// The straight run a piece belongs to: it carries on through branches, but stops at device pins.
function run(wires, w, pins) {
  const h = w.y1 === w.y2, c = h ? w.y1 : w.x1, on = wires.filter(q => q.net === w.net && (q.y1 === q.y2) === h && (h ? q.y1 : q.x1) === c).map(q => h ? [Math.min(q.x1, q.x2), Math.max(q.x1, q.x2)] : [Math.min(q.y1, q.y2), Math.max(q.y1, q.y2)]);
  let a = h ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2), b = h ? Math.max(w.x1, w.x2) : Math.max(w.y1, w.y2);
  const stop = t => pins.has(h ? key(t, c) : key(c, t));
  for (let go = true; go;) { go = false; for (const [p, q] of on) { if (q === a && !stop(a)) { a = p; go = true; } if (p === b && !stop(b)) { b = q; go = true; } } }
  return { h, c, a, b };
}
const pinsOf = (sc, net) => new Set(pinList(sc.geo, net).map(p => key(p.x, p.y)));
export function runs(sc) { // which pieces move together, for the page
  const pins = {}, ids = {};
  return sc.wires.map(w => { const r = run(sc.wires, w, pins[w.net] ||= pinsOf(sc, w.net)), k = [w.net, r.h, r.c, r.a, r.b].join('|'); return (ids[k] ??= Object.keys(ids).length); });
}

function moveWire(base, st, { wire, by }) {
  const now = build(base, st, null), net = wire.net, pins = pinsOf(now, net), mine = st.wires.filter(w => w.net === net), r = run(mine, wire, pins);
  const N = base.A.nets[net], railY = net === base.A.power && N.rail === 'p' ? now.railY[0] : net === base.A.ground ? now.railY[1] : null, marks = st.marks.filter(m => m.net === net && m.type !== 'rail');
  const P = (t, c) => r.h ? [t, c] : [c, t], edges = new Set(), inRun = (x, y, d) => (d === 0) === r.h && (r.h ? y : x) === r.c && (r.h ? x : y) >= r.a && (r.h ? x : y) < r.b;
  for (const w of mine) { const d = w.y1 === w.y2 ? 0 : 1, x = Math.min(w.x1, w.x2), y = Math.min(w.y1, w.y2), L = Math.abs(w.x2 - w.x1) + Math.abs(w.y2 - w.y1); for (let i = 0; i < L; i++) { const e = d ? [x, y + i, 1] : [x + i, y, 0]; if (!inRun(...e)) edges.add(e.join()); } }
  if (r.b <= r.a) return null;
  const touched = (x, y) => [[x, y, 0], [x, y, 1], [x - 1, y, 0], [x, y - 1, 1]].some(e => edges.has(e.join()));
  const attempt = (c, jog) => { // jog: steps kept at a pin before the wire turns off, so it can pass the part's body
    const add = [], line = (p, q, u, d) => { for (let i = Math.min(p, q); i < Math.max(p, q); i++) add.push(d ? [u, i, 1] : [i, u, 0]); };
    const ts = [], moved = new Set();
    for (let t = r.a; t <= r.b; t++) {
      const [x, y] = P(t, r.c), pin = pins.has(key(x, y)), other = touched(x, y), mk = marks.filter(m => m.x === x && m.y === y);
      if (!r.h && y === railY) { ts.push(t); continue; } // slides along the rail
      if (mk.length && !pin && !other) { mk.forEach(m => moved.add(m)); ts.push(t); continue; } // a label or supply symbol at the end goes along
      if (pin || other || mk.length) ts.push(t);
    }
    const lo = Math.min(...ts), hi = Math.max(...ts);
    line(lo, hi, c, r.h ? 0 : 1);
    for (const t of ts) { const [x, y] = P(t, r.c); if ((!r.h && y === railY) || marks.some(m => moved.has(m) && m.x === x && m.y === y)) continue; const u = !jog || !pins.has(key(x, y)) ? t : t === lo ? t + jog : t === hi ? t - jog : t; if (u < lo || u > hi) return null; line(t, u, r.c, r.h ? 0 : 1); line(r.c, c, u, r.h ? 1 : 0); }
    const ms = marks.map(m => { if (!moved.has(m)) return m; const [dx, dy] = r.h ? [0, c - r.c] : [c - r.c, 0]; return { ...m, x: m.x + dx, y: m.y + dy, box: [m.box[0] + dx, m.box[1] + dy, m.box[2] + dx, m.box[3] + dy] }; });
    // Keep a tree (the moved run first), then drop ends that lead nowhere.
    const up = {}, find = k => { while (up[k] !== undefined) k = up[k]; return k; }, ends = ([x, y, d]) => [[x, y], d ? [x, y + 1] : [x + 1, y]], node = ([x, y]) => y === railY ? 'rail' : key(x, y);
    let tree = [], seen = new Set();
    for (const e of [...add, ...[...edges].map(k => k.split(',').map(Number))]) { if (seen.has(e.join())) continue; seen.add(e.join()); const [a, b] = ends(e).map(node).map(find); if (a === b) continue; up[a] = b; tree.push(e); }
    const hold = new Set([...pins, ...ms.map(m => key(m.x, m.y)), 'rail']);
    for (let go = true; go;) {
      const deg = {}; for (const e of tree) for (const q of ends(e)) deg[node(q)] = (deg[node(q)] || 0) + 1;
      const keep = tree.filter(e => ends(e).every(q => deg[node(q)] > 1 || hold.has(node(q)))); go = keep.length < tree.length; tree = keep;
    }
    const wires = tree.map(([x, y, d]) => ({ net, x1: x, y1: y, x2: d ? x : x + 1, y2: d ? y + 1 : y }));
    if (railY !== null) for (const x of new Set(tree.flatMap(ends).filter(q => q[1] === railY).map(q => q[0]))) ms.push({ net, type: 'rail', d: railY === now.railY[0] ? 3 : 1, box: [0, 0, -1, -1], x, y: railY });
    const sc = build(base, { ...st, wires: st.wires.filter(w => w.net !== net).concat(wires), marks: st.marks.filter(m => m.net !== net).concat(ms), hand: [...new Set([...st.hand, net])] }, null);
    return sc.check.ok ? sc : null;
  };
  const want = r.c + Math.round(by), [top, bot] = now.railY;
  for (const k of [0, 1, -1, 2, -2, 3, -3]) { // the exact place, or the nearest one that works
    const c = want + k; if (c === r.c || (r.h && ((top !== null && c <= top) || (bot !== null && c >= bot)))) continue;
    for (let jog = 0; jog <= 5; jog++) { const sc = attempt(c, jog); if (sc) return sc; }
  }
  return null;
}
export function edit(base, st, op) { return !op ? build(base, st, null) : op.part ? movePart(base, st, op) : op.rail ? moveRail(base, st, op) : op.mark !== undefined ? moveMark(base, st, op) : moveWire(base, st, op); }
