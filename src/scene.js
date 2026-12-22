// verify(): rebuild connectivity from drawn geometry only. render(): SVG output.
import { shape, textW, textBox, blockSize } from './geom.js';
import { isMos, isBjt, isTran, isP, ctl } from './analyze.js';

export function verify(sc) {
  const { A, geo, wires, dots, marks, rails } = sc, parent = [];
  const mk = () => parent.push(parent.length) - 1;
  const find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const join = (a, b) => { parent[find(a)] = find(b); };
  const segs = wires.map(w => ({ ...w, id: mk() })).concat(rails.map(r => ({ x1: r.x1, y1: r.y, x2: r.x2, y2: r.y, id: mk(), name: r.name })));
  const on = (s, x, y) => x >= Math.min(s.x1, s.x2) && x <= Math.max(s.x1, s.x2) && y >= Math.min(s.y1, s.y2) && y <= Math.max(s.y1, s.y2);
  const end = (s, x, y) => (s.x1 === x && s.y1 === y) || (s.x2 === x && s.y2 === y);
  const dot = new Set(dots.map(d => d.x + ',' + d.y));
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const a = segs[i], b = segs[j];
    let hit = false;
    for (const [s, t] of [[a, b], [b, a]]) for (const [x, y] of [[s.x1, s.y1], [s.x2, s.y2]]) if (on(t, x, y)) hit = true;
    if (!hit) { // plain crossing joins only with a dot
      const h = a.y1 === a.y2 ? a : b, v = h === a ? b : a;
      if (h.y1 === h.y2 && v.x1 === v.x2 && on(h, v.x1, h.y1) && on(v, v.x1, h.y1) && dot.has(v.x1 + ',' + h.y1)) hit = true;
    }
    if (hit) join(a.id, b.id);
  }
  const names = {}, tie = (id, name) => { const k = name.toLowerCase(); names[k] === undefined ? (names[k] = id) : join(names[k], id); };
  segs.forEach(s => s.name && tie(s.id, s.name));
  const pts = {};
  const at = (x, y) => { const k = x + ',' + y; if (pts[k] === undefined) { pts[k] = mk(); for (const s of segs) if (on(s, x, y)) join(pts[k], s.id); } return pts[k]; };
  for (const m of marks) if (m.type !== 'rail') tie(at(m.x, m.y), m.name);
  const problems = [], bodies = [];
  const pinNode = [];
  for (const d of A.devs) {
    const g = geo.get(d);
    if (!g) { problems.push(`${d.name} 沒有畫出來`); continue; }
    const s = shape(d, g);
    bodies.push([d, s.body]);
    for (const p in d.pins) {
      let id;
      if (s.pins[p]) { id = at(s.pins[p].x, s.pins[p].y); if (s.thru && p === ctl(d)) join(at(s.thru.x, s.thru.y), id); }
      else if (d.bulk === 'tie') id = at(s.pins.s.x, s.pins.s.y);
      else if (d.bulk === 'hidden') { id = mk(); tie(id, A.nets[A.hiddenBulk[isP(d) ? 'p' : 'n']].name); }
      else { problems.push(`${d.name}.${p} 沒有畫出來`); continue; }
      pinNode.push({ d, p, id, net: d.pins[p] });
    }
  }
  const byNet = {}, byRoot = {};
  for (const q of pinNode) {
    const r = find(q.id), a = (byNet[q.net] ??= r), b = (byRoot[r] ??= q.net);
    if (a !== r) problems.push(`${q.d.name}.${q.p} 應該接到 ${A.nets[q.net].name}，圖上斷開`);
    if (b !== q.net) problems.push(`${A.nets[q.net].name} 和 ${A.nets[b].name} 在圖上短路（${q.d.name}.${q.p}）`);
  }
  for (const n in names) { // a label must name the net it sits on
    const r = byRoot[find(names[n])];
    if (r !== undefined && A.nets[r].name.toLowerCase() !== n) problems.push(`標籤 ${n} 放到了 ${A.nets[r].name} 上`);
  }
  const through = [];
  for (const w of wires) for (const [d, b] of bodies) {
    const x = [Math.min(w.x1, w.x2), Math.max(w.x1, w.x2)], y = [Math.min(w.y1, w.y2), Math.max(w.y1, w.y2)];
    if (x[1] >= b[0] && x[0] <= b[2] && y[1] >= b[1] && y[0] <= b[3]) through.push(`${A.nets[w.net].name} 的線穿過 ${d.name}`);
  }
  return { ok: !problems.length && !through.length, problems: [...new Set(problems.concat(through))], devices: A.devs.length, nets: Object.keys(byNet).length };
}

const U = 10, esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r1 = v => Math.round(v * 100) / 100;

function symbol(d, g, s) {
  const x = g.x * U, y = g.y * U, f = g.flip ? -1 : 1, out = [];
  const L = (...p) => out.push(`<path d="M${p.map(([a, b]) => `${r1(x + a * U)} ${r1(y + b * U)}`).join('L')}"/>`);
  const tri = (a, b, c) => out.push(`<path class="fill" d="M${[a, b, c].map(([p, q]) => `${r1(x + p * U)} ${r1(y + q * U)}`).join('L')}Z"/>`);
  const arrow = (from, to, k = 0.75) => { // filled head with its tip at `to`
    const dx = to[0] - from[0], dy = to[1] - from[1], n = Math.hypot(dx, dy), ux = dx / n, uy = dy / n, bx = to[0] - ux * k, by = to[1] - uy * k, w = k * 0.42;
    tri(to, [bx - uy * w, by + ux * w], [bx + uy * w, by - ux * w]);
  };
  if (d.kind === 'x') {
    const { hw, hh, shift } = s;
    out.push(`<rect class="body" x="${x - hw * U}" y="${y - hh * U}" width="${2 * hw * U}" height="${2 * hh * U}" rx="3"/>`);
    const txt = (a, b, t, an, c) => out.push(`<text class="${c}" x="${r1(x + a * U)}" y="${r1(y + b * U + 4)}" text-anchor="${an}">${esc(t)}</text>`);
    for (const p of d.side.l) { const k = s.pins[p].y - g.y; L([(-hw - 1) * f, k], [-hw * f, k]); txt((-hw + 0.5) * f, k, p, f > 0 ? 'start' : 'end', 'pin'); }
    for (const p of d.side.r) { const k = s.pins[p].y - g.y; L([hw * f, k], [(hw + 1) * f, k]); txt((hw - 0.5) * f, k, p, f > 0 ? 'end' : 'start', 'pin'); }
    for (const p of d.side.t) { const k = s.pins[p].x - g.x; L([k, -hh - 1], [k, -hh]); }
    for (const p of d.side.b) { const k = s.pins[p].x - g.x; L([k, hh], [k, hh + 1]); }
    const off = d.value ? -1.5 : -0.75;
    txt(shift, off, d.name, 'middle', 'name'); txt(shift, off + 1.5, d.model, 'middle', 'model'); if (d.value) txt(shift, off + 3, d.value, 'middle', 'val');
    return out.join('');
  }
  if (isTran(d)) {
    // Local frame: channel vertical at 0, gate at -3, first path terminal up. Flat parts are rotated.
    const rot = d.flat, v = g.down ? -1 : 1;
    const topIsSrc = rot ? false : d.path[0] === 's' || d.path[0] === 'e';
    const q = rot ? ([a, b]) => [b * f, a * v] : ([a, b]) => [a * f, b];
    const l = (...p) => L(...p.map(q)), ar = (a, b) => arrow(q(a), q(b));
    const sy = topIsSrc ? -1 : 1;
    if (isBjt(d)) {
      l([-3, 0], [-1.3, 0]); out.push(`<path class="thick" d="M${[[-1.3, -1.5], [-1.3, 1.5]].map(q).map(([a, b]) => `${r1(x + a * U)} ${r1(y + b * U)}`).join('L')}"/>`);
      l([-1.3, -0.6], [0, -2], [0, -3]); l([-1.3, 0.6], [0, 2], [0, 3]);
      const a = [-1.3, 0.6 * sy], b = [0, 2 * sy];
      isP(d) ? ar(b, [-1.0, 0.92 * sy]) : ar(a, [-0.15, 1.84 * sy]);
    } else if (/jf$/.test(d.kind)) {
      l([-1.2, -1.7], [-1.2, 1.7]); l([0, -3], [0, -1.2], [-1.2, -1.2]); l([0, 3], [0, 1.2], [-1.2, 1.2]); l([-3, 0], [-1.2, 0]);
      isP(d) ? ar([-1.2, 0], [-2.3, 0]) : ar([-3, 0], [-1.3, 0]);
    } else {
      l([-3, 0], [-1.7, 0]); l([-1.7, -1.3], [-1.7, 1.3]);
      out.push(`<path class="thick" d="M${[[-1.2, -1.7], [-1.2, 1.7]].map(q).map(([a, b]) => `${r1(x + a * U)} ${r1(y + b * U)}`).join('L')}"/>`);
      l([-1.2, -1.2], [0, -1.2], [0, -3]); l([-1.2, 1.2], [0, 1.2], [0, 3]);
      isP(d) ? ar([0, 1.2 * sy], [-1.12, 1.2 * sy]) : ar([-1.2, 1.2 * sy], [0, 1.2 * sy]);
      if (d.bulk === 'pin') l([-1.2, 0], [2, 0]);
      if (d.bulk === 'tie') { const k = d.thru ? 0.6 * sy : 0; l([-1.2, k], [0.9, k], [0.9, 2.2 * sy], [0, 2.2 * sy]); }
    }
    if (d.thru) l([-1.7, 0], [d.bulk === 'tie' ? 2 : 1, 0]);
    return out.join('');
  }
  const q = d.flat ? ([a, b]) => [b * f, -a] : ([a, b]) => [a, b], l = (...p) => L(...p.map(q));
  switch (d.kind) {
    case 'r': { const p = [[0, -3], [0, -1.8]]; for (let i = 0; i < 6; i++) p.push([i % 2 ? -0.7 : 0.7, -1.5 + i * 0.6]); p.push([0, 1.8], [0, 3]); l(...p); break; }
    case 'c': if (d.moscap) { // a MOS turned on its side with both channel ends joined
      const s = d.path[0] === '1' ? 1 : -1, m = ([a, b]) => q([a, b * s]), k = (...p) => L(...p.map(m));
      k([0, -3], [0, -0.7]); k([-1.3, -0.7], [1.3, -0.7]);
      out.push(`<path class="thick" d="M${[[-1.7, -0.2], [1.7, -0.2]].map(m).map(([a, b]) => `${r1(x + a * U)} ${r1(y + b * U)}`).join('L')}"/>`);
      k([-1.2, -0.2], [-1.2, 1.3], [1.2, 1.3], [1.2, -0.2]); k([0, 1.3], [0, 3]);
      if (d.tiedBulk) k([0, -0.2], [0, 1.3]);
      isP(d) ? arrow(m([-1.2, 0.9]), m([-1.2, -0.12])) : arrow(m([-1.2, -0.12]), m([-1.2, 1.0]));
      break;
    } l([0, -3], [0, -0.35]); l([-1.2, -0.35], [1.2, -0.35]); l([-1.2, 0.35], [1.2, 0.35]); l([0, 0.35], [0, 3]); break;
    case 'l': {
      l([0, -3], [0, -2]); l([0, 2], [0, 3]);
      const P = ([a, b]) => { const [m, n] = q([a, b]); return `${r1(x + m * U)} ${r1(y + n * U)}`; };
      let p = `M${P([0, -2])}`; const sw = d.flat && f < 0 ? 0 : 1;
      for (let i = 0; i < 4; i++) p += `A${U * 0.5} ${U * 0.55} 0 0 ${sw} ${P([0, -1 + i])}`;
      out.push(`<path d="${p}"/>`); break;
    }
    case 'd': {
      const dn = d.path[0] === '1' ? 1 : -1;
      l([0, -3], [0, 3]); tri(q([-0.95, -0.85 * dn]), q([0.95, -0.85 * dn]), q([0, 0.75 * dn])); l([-0.95, 0.8 * dn], [0.95, 0.8 * dn]); break;
    }
    default: {
      l([0, -3], [0, -1.5]); l([0, 1.5], [0, 3]); out.push(`<circle class="body" cx="${x}" cy="${y}" r="${1.5 * U}"/>`);
      const dn = d.path[0] === '1' ? 1 : -1;
      if (d.kind === 'v') { l([-0.4, -0.75 * dn], [0.4, -0.75 * dn]); l([0, -0.75 * dn - 0.4], [0, -0.75 * dn + 0.4]); l([-0.4, 0.75 * dn], [0.4, 0.75 * dn]); if (d.flat) { out.splice(-3); L([-0.75 * dn * f - 0.4, 0], [-0.75 * dn * f + 0.4, 0]); L([-0.75 * dn * f, -0.4], [-0.75 * dn * f, 0.4]); L([0.75 * dn * f, -0.4], [0.75 * dn * f, 0.4]); } }
      else { l([0, -0.95 * dn], [0, 0.95 * dn]); arrow(q([0, -0.95 * dn]), q([0, 1.0 * dn]), 0.9); }
    }
  }
  return out.join('');
}

export const STYLE = `
.sch{font-family:"Helvetica Neue",Helvetica,Arial,"PingFang TC","Microsoft JhengHei",sans-serif}
.sch path,.sch line,.sch circle,.sch rect{fill:none;stroke:#1d2733;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.sch .thick{stroke-width:2.6;stroke-linecap:butt}
.sch .fill{fill:#1d2733;stroke-width:.6}
.sch .body{fill:#fff}
.sch .wire line{stroke:#1f6f5c;stroke-width:1.5}
.sch .rail line{stroke:#1f6f5c;stroke-width:2.6}
.sch .sup path,.sch .port circle{stroke:#1f6f5c}
.sch circle.dot{fill:#1f6f5c;stroke:none}
.sch .port circle{fill:#fff}
.sch text{font-size:12px;fill:#1d2733}
.sch .name{font-weight:600}.sch .val{fill:#66717d;font-size:11px}.sch .model{fill:#66717d;font-size:11px}.sch .pin{font-size:11px;fill:#66717d}
.sch .net{fill:#165546;font-weight:600}.sch .nn{fill:#1f6f5c;font-size:10px;font-style:italic}
.sch .note{fill:#66717d;font-size:11px}`;

export function render(sc, opt = {}) {
  const { A, geo, shapes, wires, dots, marks, rails } = sc, o = [];
  let b = [1e9, 1e9, -1e9, -1e9];
  const grow = (a, c, e, h) => { b = [Math.min(b[0], a), Math.min(b[1], c), Math.max(b[2], e), Math.max(b[3], h)]; };
  const nid = k => ` data-net="${esc(k)}"`;
  for (const r of rails) {
    const tw = textW(r.name) + 0.8;
    o.push(`<g class="rail"${nid(r.net)} data-rail="${r.rail === 'p' ? 't' : 'b'}"><line x1="${r.x1 * U}" y1="${r.y * U}" x2="${r.x2 * U}" y2="${r.y * U}"/><text class="net" x="${(r.x1 - 0.7) * U}" y="${r.y * U + 4}" text-anchor="end">${esc(r.name)}</text></g>`);
    grow(r.x1 - tw - 1, r.y - 1, r.x2, r.y + 1);
  }
  o.push('<g class="wire">');
  for (const w of wires) { o.push(`<line${nid(w.net)}${w.run === undefined ? '' : ` data-run="${w.run}"`} x1="${w.x1 * U}" y1="${w.y1 * U}" x2="${w.x2 * U}" y2="${w.y2 * U}"/>`); grow(Math.min(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.x1, w.x2), Math.max(w.y1, w.y2)); }
  o.push('</g>');
  for (const d of dots) o.push(`<circle class="dot"${nid(d.net)} cx="${d.x * U}" cy="${d.y * U}" r="3.2"/>`);
  for (const [d, g] of geo) {
    const s = shapes.get(d);
    o.push(`<g class="dev${d.sub ? ' sub' : ''}" data-dev="${esc(d.name)}"${d.sub ? ` data-sub="${esc(d.model.toLowerCase())}"` : ''}>${symbol(d, g, s)}`);
    for (const t of s.texts) { o.push(`<text class="${t.cls}" x="${r1(t.x * U)}" y="${r1(t.y * U + 4)}" text-anchor="${t.a}">${esc(t.s)}</text>`); grow(...textBox(t)); }
    o.push('</g>');
    grow(...s.body); for (const p of Object.values(s.pins)) grow(p.x, p.y, p.x, p.y);
  }
  for (const [i, m] of marks.entries()) {
    const x = m.x * U, y = m.y * U;
    if (m.type === 'supply') {
      o.push(`<g class="sup"${nid(m.net)} data-mark="${i}">`);
      if (m.rail === 'p') o.push(`<path d="M${x - 9} ${y}H${x + 9}"/><text class="net" x="${x}" y="${y - 6}" text-anchor="middle">${esc(m.name)}</text>`);
      else o.push(`<path d="M${x - 9} ${y}H${x + 9}M${x - 5.5} ${y + 4.5}H${x + 5.5}M${x - 2} ${y + 9}H${x + 2}"/>${m.named ? `<text class="net" x="${x}" y="${y + 22}" text-anchor="middle">${esc(m.name)}</text>` : ''}`);
      o.push('</g>'); grow(...m.box);
    } else if (m.type === 'label') {
      const port = !!m.dir, g0 = port ? 9 : 5;
      const [tx, ty, an] = m.d === 0 ? [x + g0, y + 4, 'start'] : m.d === 2 ? [x - g0, y + 4, 'end'] : m.d === 3 ? [x, y - g0, 'middle'] : [x, y + g0 + 9, 'middle'];
      o.push(`<g class="port"${nid(m.net)} data-mark="${i}">${port ? `<circle cx="${x + [3, 0, -3, 0][m.d]}" cy="${y + [0, 3, 0, -3][m.d]}" r="3"/>` : ''}<text class="net" x="${tx}" y="${ty}" text-anchor="${an}">${esc(m.name)}</text></g>`);
      grow(...m.box);
    }
  }
  if (opt.netNames) {
    const best = {}, marked = new Set(marks.map(m => m.net));
    const boxes = [...shapes.values()].flatMap(s => [s.body, ...s.texts.map(textBox)]).concat(marks.map(m => m.box));
    const clear = q => !boxes.some(p => q[0] < p[2] && p[0] < q[2] && q[1] < p[3] && p[1] < q[3]) &&
      !wires.some(w => q[0] < Math.max(w.x1, w.x2) + 0.2 && Math.min(w.x1, w.x2) - 0.2 < q[2] && q[1] < Math.max(w.y1, w.y2) && Math.min(w.y1, w.y2) < q[3]);
    const runs = {};
    for (const w of wires) if (!marked.has(w.net)) (runs[w.net] ||= []).push({ x: Math.min(w.x1, w.x2), y: Math.min(w.y1, w.y2), h: w.y1 === w.y2, L: Math.abs(w.x2 - w.x1) + Math.abs(w.y2 - w.y1) });
    // Each name takes the first free gap: above a horizontal run, below one, then beside a vertical run; longest runs first.
    for (const k in runs) {
      const tw = textW(A.nets[k].name) * 0.85, rs = runs[k].sort((p, q) => q.L - p.L);
      const spot = {
        up: (r, t) => r.h && t > tw / 2 && t < r.L - tw / 2 && [r.x + t, r.y, 'up', [r.x + t - tw / 2, r.y - 1.3, r.x + t + tw / 2, r.y - 0.2]],
        dn: (r, t) => r.h && t > tw / 2 && t < r.L - tw / 2 && [r.x + t, r.y, 'dn', [r.x + t - tw / 2, r.y + 0.2, r.x + t + tw / 2, r.y + 1.4]],
        rt: (r, t) => !r.h && t >= 0.7 && t <= r.L - 0.7 && [r.x, r.y + t, 'rt', [r.x + 0.25, r.y + t - 0.6, r.x + tw + 0.5, r.y + t + 0.6]],
      };
      search: for (const at of ['up', 'dn', 'rt']) for (const r of rs) for (let i = 0; i <= 2 * r.L; i++) {
        const q = spot[at](r, r.L / 2 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.5);
        if (q && clear(q[3])) { best[k] = q; break search; }
      }
      if (!best[k]) { const r = rs.find(r => r.h) || rs[0]; best[k] = r.h ? [r.x + r.L / 2, r.y, 'up', [0, 0, -1, -1]] : [r.x, r.y + r.L / 2, 'rt', [0, 0, -1, -1]]; }
      boxes.push(best[k][3]);
    }
    for (const k in best) { const [x, y, at] = best[k]; o.push(`<text class="nn"${nid(k)} x="${r1(x * U + (at === 'rt' ? 4 : 0))}" y="${r1(y * U + { up: -4, dn: 12, rt: 3 }[at])}" text-anchor="${at === 'rt' ? 'start' : 'middle'}">${esc(A.nets[k].name)}</text>`); }
  }
  const h = A.hiddenBulk, note = [h.p && `PMOS 接 ${A.nets[h.p].name}`, h.n && `NMOS 接 ${A.nets[h.n].name}${A.ground && h.n !== A.ground ? `（和 ${A.nets[A.ground].name} 是不同節點）` : ''}`].filter(Boolean);
  if (note.length) { const s = `未畫出的 Bulk：${note.join('，')}`; o.push(`<text class="note" x="${b[0] * U}" y="${(b[3] + 3) * U}">${esc(s)}</text>`); grow(b[0], b[3], b[0] + textW(s), b[3] + 3.4); }
  if (b[0] > b[2]) b = [0, 0, 10, 10];
  const v = [b[0] * U - 20, b[1] * U - 20, (b[2] - b[0]) * U + 40, (b[3] - b[1]) * U + 40].map(r1);
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.join(' ')}" width="${v[2]}" height="${v[3]}"><style>${STYLE}</style><rect x="${v[0]}" y="${v[1]}" width="${v[2]}" height="${v[3]}" fill="#fff" class="paper"/><g class="sch">${o.join('')}</g></svg>`, box: v };
}
