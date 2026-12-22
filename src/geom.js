// Symbol geometry in grid units. Pins, body and text boxes shared by placement, routing, drawing and checking.
import { isMos, isBjt, isTran, isP, ctl, src, drn } from './analyze.js';
export const textW = s => {
  let w = 0;
  for (const ch of String(s)) w += ch.charCodeAt(0) > 0x2e80 ? 1.25 : /[MWmw%]/.test(ch) ? 0.95 : /[iljI.,'|:\/]/.test(ch) ? 0.42 : 0.72;
  return w;
};
const DIRV = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export { DIRV };

export function blockSize(d) {
  const lw = Math.max(0, ...d.side.l.map(textW)), rw = Math.max(0, ...d.side.r.map(textW));
  const mid = Math.max(textW(d.model), textW(d.name), textW(d.value || ''), (d.side.t.length - 1) * 4, (d.side.b.length - 1) * 4);
  const hw = Math.max(4, Math.ceil((lw + rw + mid + 2.4) / 2));
  const n = Math.max(d.side.l.length, d.side.r.length, 1);
  return { hw, hh: Math.max(n + 1, 3), shift: (lw - rw) / 2 };
}

// g = {x, y, flip}; returns {pins:{p:{x,y,o}}, body:[x0,y0,x1,y1], texts:[{x,y,s,a,w,cls}]}
export function shape(d, g) {
  const pins = {}, texts = [], { x, y } = g, f = g.flip ? -1 : 1;
  const P = (p, dx, dy, o) => { pins[p] = { x: x + dx, y: y + dy, o }; };
  const T = (dx, dy, s, a, cls) => { if (s) texts.push({ x: x + dx, y: y + dy, s, a, w: textW(s), cls }); };
  let body;
  if (d.kind === 'x') {
    const { hw, hh, shift } = blockSize(d);
    const put = (list, fn) => list.forEach((p, i) => fn(p, 2 * i - (list.length - 1)));
    put(d.side.l, (p, k) => P(p, -(hw + 1) * f, k, f > 0 ? 2 : 0));
    put(d.side.r, (p, k) => P(p, (hw + 1) * f, k, f > 0 ? 0 : 2));
    put(d.side.t, (p, k) => P(p, 2 * k, -hh - 1, 3));
    put(d.side.b, (p, k) => P(p, 2 * k, hh + 1, 1));
    body = [x - hw, y - hh, x + hw, y + hh];
    return { pins, body, texts, hw, hh, shift: shift * f };
  }
  if (isTran(d) && !d.flat) {
    const top = d.path[0], bot = d.path[1];
    P(top, 0, -3, 3); P(bot, 0, 3, 1);
    P(ctl(d), -3 * f, 0, f > 0 ? 2 : 0);
    let tx = 1;
    if (isMos(d) && d.bulk === 'pin') { P('b', 2 * f, 0, f > 0 ? 0 : 2); }
    if (isMos(d) && d.bulk === 'tie') tx = 1.6;
    const thru = d.thru ? { x: x + (d.bulk === 'tie' ? 2 : 1) * f, y, o: f > 0 ? 0 : 2 } : null; // gate line carried on past the channel
    body = f > 0 ? [x - 2, y - 2, x + (tx > 1 || d.bulk === 'pin' ? 1 : 0), y + 2] : [x - (tx > 1 || d.bulk === 'pin' ? 1 : 0), y - 2, x + 2, y + 2];
    const a = f > 0 ? 'start' : 'end', dy = d.bulk === 'pin' ? -2.1 : 0;
    if (d.level) { const b = f > 0 ? 'end' : 'start'; T(-2.5 * f, -1.4, d.name, b, 'name'); T(-2.5 * f, 1.4, d.value, b, 'val'); } // above and below the level input line
    else if (d.value || thru) { const k = thru ? 1.05 : 0.75; T(tx * f, dy - k, d.name, a, 'name'); T(tx * f, dy + k, d.value, a, 'val'); } else T(tx * f, dy, d.name, a, 'name');
    if (isBjt(d)) texts.forEach(t => { t.x += 0.6 * f; });
    return { pins, body, texts, thru };
  }
  if (isTran(d)) { // lying flat, gate up unless g.down
    const v = g.down ? -1 : 1;
    P(f > 0 ? drn(d) : src(d), -3, 0, 2); P(f > 0 ? src(d) : drn(d), 3, 0, 0);
    P(ctl(d), 0, -3 * v, v > 0 ? 3 : 1);
    if (d.bulk === 'pin') P('b', 0, 2 * v, v > 0 ? 1 : 3);
    body = v > 0 ? [x - 2, y - 2, x + 2, y + (d.bulk === 'pin' ? 1 : 0)] : [x - 2, y - (d.bulk === 'pin' ? 1 : 0), x + 2, y + 2];
    const s = d.name + (d.value ? '  ' + d.value : '');
    if (d.bulk === 'pin') T(0.8, 1.6 * v, s, 'start', 'name'); else T(0, 1.3 * v, s, 'middle', 'name');
    return { pins, body, texts };
  }
  if (!d.flat) {
    P(d.path[0], 0, -3, 3); P(d.path[1], 0, 3, 1);
    body = d.moscap ? [x - 2, y - 2, x + 2, y + 2] : [x - 1, y - 2, x + 1, y + 2];
    const tx = d.moscap ? 2.6 : d.kind === 'v' || d.kind === 'i' ? 2 : 1.6, a = f > 0 ? 'start' : 'end';
    if (d.value) { T(tx * f, -0.75, d.name, a, 'name'); T(tx * f, 0.75, d.value, a, 'val'); } else T(tx * f, 0, d.name, a, 'name');
    return { pins, body, texts };
  }
  P(d.path[0], -3 * f, 0, f > 0 ? 2 : 0); P(d.path[1], 3 * f, 0, f > 0 ? 0 : 2);
  body = d.moscap ? [x - 2, y - 1.8, x + 2, y + 1.8] : [x - 2, y - 1, x + 2, y + 1];
  const lbl = d.name + (d.value ? '  ' + d.value : '');
  if (g.hang) { // beside the gate tap, leaving the space under the capacitor to the feedback wire
    const k = g.hang.s, a = k > 0 ? 'end' : 'start';
    if (d.value) { T(-3.6 * k, -0.75, d.name, a, 'name'); T(-3.6 * k, 0.75, d.value, a, 'val'); } else T(-3.6 * k, 0, d.name, a, 'name');
  }
  else T(0, d.moscap ? -2.8 : -2, d.name + (d.value ? '  ' + d.value : ''), 'middle', 'name');
  return { pins, body, texts };
}
export const textBox = t => {
  const x0 = t.a === 'start' ? t.x : t.a === 'end' ? t.x - t.w : t.x - t.w / 2;
  return [x0, t.y - 0.6, x0 + t.w, t.y + 0.6];
};
export function extent(d, g) {
  const s = shape(d, g);
  let [a, b, c, e] = s.body;
  for (const p of Object.values(s.pins)) { a = Math.min(a, p.x); c = Math.max(c, p.x); b = Math.min(b, p.y); e = Math.max(e, p.y); }
  for (const t of s.texts) { const q = textBox(t); a = Math.min(a, q[0]); c = Math.max(c, q[2]); b = Math.min(b, q[1]); e = Math.max(e, q[3]); }
  return [Math.floor(a), Math.floor(b), Math.ceil(c), Math.ceil(e)];
}
