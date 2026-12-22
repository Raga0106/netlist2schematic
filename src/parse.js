// SPICE / CDL netlist parser.
const GROUND = /^(0|a?d?p?gnd[a-z0-9]*!?|v?gnd!?|[ad]?vss[a-z0-9_]*!?|vgnd|vee!?|vneg)$/i;
const POWER = /^([adp]?vdd[a-z0-9_]*!?|[ad]?vcc[a-z0-9_]*!?|vpwr|vbat|vpos|vsup(ply)?|vddio)$/i;
export const isGroundName = n => GROUND.test(n);
export const isPowerName = n => POWER.test(n);

// Spectre (Virtuoso ADE) syntax: "name (nodes) master params", backslash continuation, // comments.
const SPECTRE = /^[ \t]*(simulator\s+lang\s*=\s*spectre|(inline\s+)?subckt\s|[^\s*.+(;$]+[ \t]*\([^()=]*\)[ \t]*[a-z_]\w*)/im;
const ANALYSIS = /^(options|tran|dc|ac|noise|info|alter|altergroup|sweep|montecarlo|pss|pac|pnoise|pxf|pstb|psp|qpss|hb|hbac|hbnoise|envlp|xf|sp|stb|pz|check|checklimit|set|shell|dcmatch|sens|assert)$/i;
const NOT_INST = /^(parameters|include|ahdl_include|save|ic|nodeset|real|library|endlibrary|section|endsection|statistics|if|else|export|protect|unprotect|paramset|[{}])/i;

function spectreLines(text) {
  const raw = text.replace(/\r\n?/g, '\n').split('\n'), out = [];
  let lang = 'spectre', brace = 0;
  for (let i = 0; i < raw.length; i++) {
    const line = i + 1, sw = /^\s*simulator\s+lang\s*=\s*(\w+)/i.exec(raw[i]);
    if (sw) { lang = sw[1].toLowerCase(); continue; }
    if (lang !== 'spectre') {
      const chunk = [];
      while (i < raw.length && !/^\s*simulator\s+lang/i.test(raw[i])) chunk.push(raw[i++]);
      i--;
      logicalLines(chunk.join('\n')).forEach(l => out.push({ ...l, line: l.line + line - 1 }));
      continue;
    }
    const clean = t => t.replace(/(^|\s)\/\/.*$/, '').trim();
    let s = clean(raw[i]);
    if (s[0] === '*') continue;
    for (;;) {
      if (/\\$/.test(s)) s = s.slice(0, -1) + ' ' + clean(raw[++i] || '');
      else if (/^\s*\+/.test(raw[i + 1] || '')) s += ' ' + clean(raw[++i]).slice(1);
      else break;
    }
    s = s.trim();
    const depth = (s.match(/{/g) || []).length - (s.match(/}/g) || []).length;
    if (brace > 0) { brace += depth; continue; } // body of a model or statistics block
    if (!s) continue;
    const m = /^model\s+(\S+)\s+(\S+)(.*)$/i.exec(s);
    if (depth > 0 && (m || NOT_INST.test(s))) brace += depth;
    if (m) {
      const t = (/\btype\s*=\s*(\w+)/i.exec(m[3]) || [, ''])[1].toLowerCase(), base = m[2].toLowerCase();
      out.push({ s: `.model ${m[1]} ${{ n: 'nmos', p: 'pmos' }[t] || t || base}`, line });
    } else if (/^(inline\s+)?subckt\s/i.test(s)) out.push({ s: '.' + s.replace(/^inline\s+/i, '').replace(/[()]/g, ' ').replace(/\\(\S)/g, '$1'), line });
    else if (/^ends\b/i.test(s)) out.push({ s: '.ends', line });
    else if (/^global\s/i.test(s)) out.push({ s: '.' + s, line });
    else if (!NOT_INST.test(s)) out.push({ s, line, spectre: true });
  }
  return out;
}

function logicalLines(text) {
  const out = [];
  text.replace(/\r\n?/g, '\n').split('\n').forEach((raw, i) => {
    let s = raw.trim();
    if (!s) return;
    const info = /^\*\.pininfo\b/i.test(s);
    if (s[0] === '*' && !info) {
      // CDL continues a comment-directive with "*.+" ; every other * line is a comment
      if (/^\*\.\+/.test(s) && out.length && out[out.length - 1].info) out[out.length - 1].s += ' ' + s.slice(3);
      return;
    }
    if (!info) s = s.replace(/\s*;.*$/, '').replace(/\s+\$(?!PINS\b)(?=[\s.\[]|$).*$/i, '').trim();
    if (!s) return;
    if (s[0] === '+') {
      if (out.length) out[out.length - 1].s += ' ' + s.slice(1);
      return;
    }
    out.push({ s, line: i + 1, info });
  });
  return out;
}

// Split on blanks, keeping (...), '...' and {...} together and "a = b" as a=b.
function tokens(s) {
  s = s.replace(/\s*=\s*/g, '=');
  const out = [];
  let cur = '', depth = 0, q = '';
  for (const ch of s) {
    if (q) { cur += ch; if (ch === q) q = ''; continue; }
    if (ch === "'" || ch === '"') { q = ch; cur += ch; continue; }
    if (ch === '(' || ch === '{') depth++;
    if (ch === ')' || ch === '}') depth = Math.max(0, depth - 1);
    if (/[\s,]/.test(ch) && !depth) { if (cur) out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

const split = toks => {
  const pos = [], par = {};
  for (const t of toks) {
    const k = t.indexOf('=');
    if (k > 0) par[t.slice(0, k).toLowerCase()] = t.slice(k + 1);
    else pos.push(t);
  }
  return { pos, par };
};

const SUF = { t: 1e12, g: 1e9, meg: 1e6, k: 1e3, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };
export function num(v) {
  const m = /^([-+]?[\d.]+(?:e[-+]?\d+)?)(meg|[tgkmunpf])?/i.exec(v || '');
  return m ? parseFloat(m[1]) * (m[2] ? SUF[m[2].toLowerCase()] : 1) : NaN;
}
function eng(v) {
  v = v.replace(/^\((.*)\)$/, '$1').replace(/^([-+]?\d+\.\d*?)0+(?=[a-z]*$)/i, '$1').replace(/^([-+]?\d+)\.(?=[a-z]*$)/i, '$1');
  if (!/^[-+]?[\d.]+e[-+]?\d+$/i.test(v) && !/^0?\.0*\d+$/.test(v)) return v.replace(/^'(.*)'$/, '$1');
  const x = parseFloat(v);
  for (const [s, f] of [['M', 1e6], ['k', 1e3], ['', 1], ['m', 1e-3], ['u', 1e-6], ['n', 1e-9], ['p', 1e-12], ['f', 1e-15]])
    if (Math.abs(x) >= f * 0.9999) return +(x / f).toPrecision(4) + s;
  return v;
}

function mosPolarity(model, models) {
  const t = models[model.toLowerCase()];
  if (/^(nmos|pmos)/.test(t || '')) return t[0];
  const m = model.toLowerCase();
  if (/pmos|pch|pfet|mosp/.test(m)) return 'p';
  if (/nmos|nch|nfet|mosn/.test(m)) return 'n';
  if (/^p/.test(m)) return 'p';
  if (/^n/.test(m)) return 'n';
  if (/p$/.test(m)) return 'p'; // names ending in dP
  if (/n$/.test(m)) return 'n';
  return null;
}
const FET_MODEL = /(^|_|\b)(nmos|pmos|nch|pch|nfet|pfet)/i;

export function parse(text) {
  const warnings = [], models = {}, subckts = {}, spectre = SPECTRE.test(text.replace(/^[ \t]*[.*].*$/gm, '')), lines = (spectre ? spectreLines : logicalLines)(text), globals = [];
  const warn = (l, m) => warnings.push(`第 ${l.line} 行：${m}`);
  for (const l of lines) {
    const m = /^\.model\s+(\S+)\s+([a-z]+)/i.exec(l.s);
    if (m) models[m[1].toLowerCase()] = m[2].toLowerCase();
    const s = /^\.subckt\s+(\S+)/i.exec(l.s);
    if (s) subckts[s[1].toLowerCase()] = null;
  }
  const mk = name => ({ name, ports: [], dirs: {}, devices: [], names: {}, used: new Set() });
  const top = mk('top'), clash = new Set();
  let cur = top;
  const net = n => {
    const k = n.toLowerCase();
    if (!(k in cur.names)) cur.names[k] = n;
    else if (spectre && cur.names[k] !== n && !clash.has(n)) { clash.add(n); warnings.push(`節點 ${cur.names[k]} 和 ${n} 只有大小寫不同，這裡當成同一個節點`); }
    return k;
  };
  const add = (l, d) => {
    let n = d.name, i = 2;
    while (cur.used.has(n.toLowerCase())) n = `${d.name}#${i++}`;
    if (n !== d.name) warn(l, `元件名稱 ${d.name} 重複，改稱 ${n}`);
    cur.used.add(n.toLowerCase());
    d.name = n; d.line = l.line;
    for (const p in d.pins) d.pins[p] = net(d.pins[p]);
    cur.devices.push(d);
  };

  const mosfet = (l, name, nodes, model, par) => {
    let pol = mosPolarity(model, models);
    if (!pol) { pol = isPowerName(nodes[3]) ? 'p' : 'n'; warn(l, `看不出 ${model} 是 NMOS 或 PMOS，當作 ${pol.toUpperCase()}MOS`); }
    const w = par.w, L = par.l, mult = par.m || par.mult || par.nf;
    let value = w && L ? `${eng(w)}/${eng(L)}` : '';
    if (value && mult && num(mult) > 1) value += `×${mult}`;
    add(l, { name, kind: pol + 'mos', model, value, pins: { d: nodes[0], g: nodes[1], s: nodes[2], b: nodes[3] } });
  };
  // One Spectre instance: name (nodes) master key=value ...
  const spectreInst = l => {
    const s = l.s.replace(/\\(\S)/g, '$1'), paren = /^(\S+?)\s*\(([^()]*)\)\s*(\S+)\s*(.*)$/.exec(s);
    let name, nodes, master, rest;
    if (paren) { [, name, nodes, master, rest] = paren; nodes = nodes.trim().split(/\s+/).filter(Boolean); rest = tokens(rest); }
    else { const { pos } = split(tokens(s)); name = pos[0]; master = pos[pos.length - 1]; nodes = pos.slice(1, -1); rest = tokens(s); }
    const { par } = split(rest), k = master.toLowerCase(), n = nodes.length;
    if (!n && !paren && /=|^\S+\s+\S+$/.test(s)) return; // analyses and options carry no nodes
    if (ANALYSIS.test(k)) return;
    const need = c => { if (n < c) warn(l, `${name} 需要 ${c} 個節點，已略過`); return n >= c; };
    const pair = (kind, value) => need(2) && add(l, { name, kind, model: master, value: eng(value || ''), pins: { 1: nodes[0], 2: nodes[1] } });
    if (!(k in subckts)) {
      if (k === 'resistor') return pair('r', par.r);
      if (k === 'capacitor') return pair('c', par.c);
      if (k === 'inductor') return pair('l', par.l);
      if (k === 'diode' || models[k] === 'diode') return pair('d', '');
      if (/^(vsource|isource|iprobe|port|bsource|ccvs|cccs)$/.test(k)) {
        const wave = par.type && par.type !== 'dc' ? par.type : '';
        const v = k === 'iprobe' ? 'iprobe' : [par.dc ?? par.v ?? par.i, wave, par.mag && `AC ${par.mag}`].filter(Boolean).join(' ');
        return pair(/^(isource|cccs)$/.test(k) || (k === 'bsource' && 'i' in par) ? 'i' : 'v', v);
      }
      if (k === 'vcvs' || k === 'vccs') return need(4) && add(l, { name, kind: 'x', model: k.toUpperCase(), value: par.gain || par.gm ? `×${par.gain || par.gm}` : '',
        pins: { 'o+': nodes[0], 'o−': nodes[1], '+': nodes[2], '−': nodes[3] }, dirs: { '+': 'in', '−': 'in', 'o+': 'out', 'o−': 'out' } });
      const type = models[k] || '';
      if (n === 4 && (/^[np]mos/.test(type) || FET_MODEL.test(k) || ('w' in par && 'l' in par))) return mosfet(l, name, nodes, master, par);
      if ((n === 3 || n === 4) && /npn|pnp/.test(type + k)) return add(l, { name, kind: /pnp/.test(type || k) ? 'pnp' : 'npn', model: master, value: master, pins: { c: nodes[0], b: nodes[1], e: nodes[2] } });
      if (n === 2 && ('r' in par || /res|poly/.test(k))) return pair('r', par.r || master);
      if (n === 2 && ('c' in par || /cap|mim|mom/.test(k))) return pair('c', par.c || master);
      if (n === 2 && /dio/.test(k)) return pair('d', '');
    }
    if (!n) return warn(l, `看不懂「${s.slice(0, 40)}」，已略過`);
    add(l, { name, kind: 'x', model: master, value: '', nodes, pins: {}, undef: !(k in subckts) });
  };

  lines.forEach((l, idx) => {
    if (l.info) {
      for (const t of l.s.split(/\s+/).slice(1)) {
        const [n, d] = t.split(':');
        if (d) cur.dirs[n.toLowerCase()] = { I: 'in', O: 'out', B: 'io' }[d.toUpperCase()] || 'io';
      }
      return;
    }
    if (l.s[0] === '.') {
      const t = tokens(l.s), c = t[0].toLowerCase();
      if (c === '.subckt') {
        cur = mk(t[1] || '?');
        subckts[cur.name.toLowerCase()] = cur;
        cur.ports = split(t.slice(2).filter(x => x !== '/')).pos.map(net);
      } else if (c === '.ends') cur = top;
      else if (c === '.global') globals.push(...t.slice(1).map(x => x.toLowerCase()));
      return;
    }
    if (l.spectre) return spectreInst(l);
    const toks = tokens(l.s), name = toks[0], { pos, par } = split(toks.slice(1)), T = name[0].toUpperCase();
    const bad = m => {
      if (idx === 0) return; // SPICE treats the first line as a title
      warn(l, m);
    };
    const mos = (nodes, model) => mosfet(l, name, nodes, model, par);
    switch (T) {
      case 'M':
        if (pos.length < 5) return bad(`MOS ${name} 需要 4 個節點和模型名稱，已略過`);
        return mos(pos, pos[4]);
      case 'Q': {
        if (pos.length < 4) return bad(`BJT ${name} 需要 3 個節點和模型名稱，已略過`);
        const known = t => t && t.toLowerCase() in models;
        const k = known(pos[3]) ? 3 : known(pos[4]) || (pos.length > 4 && isNaN(num(pos[4]))) ? 4 : 3;
        const model = pos[k], t = models[model.toLowerCase()] || model.toLowerCase();
        return add(l, { name, kind: /pnp|^p/.test(t) ? 'pnp' : 'npn', model, value: model, pins: { c: pos[0], b: pos[1], e: pos[2] } });
      }
      case 'J': {
        if (pos.length < 4) return bad(`JFET ${name} 欄位不足，已略過`);
        const t = models[pos[3].toLowerCase()] || pos[3].toLowerCase();
        return add(l, { name, kind: /^p/.test(t) ? 'pjf' : 'njf', model: pos[3], value: pos[3], pins: { d: pos[0], g: pos[1], s: pos[2] } });
      }
      case 'R': case 'C': case 'L': {
        if (pos.length < 2) return bad(`${name} 需要 2 個節點，已略過`);
        const v = pos.slice(2).find(x => !isNaN(num(x))) || par[T.toLowerCase()] || pos[2] || '';
        return add(l, { name, kind: T.toLowerCase(), value: eng(v), pins: { 1: pos[0], 2: pos[1] } });
      }
      case 'D':
        if (pos.length < 2) return bad(`${name} 需要 2 個節點，已略過`);
        return add(l, { name, kind: 'd', model: pos[2], value: '', pins: { 1: pos[0], 2: pos[1] } });
      case 'V': case 'I': case 'B': case 'F': case 'H': {
        if (pos.length < 2) return bad(`${name} 需要 2 個節點，已略過`);
        const cur_ = T === 'I' || T === 'F' || (T === 'B' && 'i' in par);
        let v = pos.slice(2).join(' ').replace(/^dc\s+(?=\S)/i, '');
        if (T === 'B') v = par.v || par.i || '';
        if (v.length > 16) v = v.slice(0, 15) + '…';
        return add(l, { name, kind: cur_ ? 'i' : 'v', value: v, pins: { 1: pos[0], 2: pos[1] } });
      }
      case 'E': case 'G':
        if (pos.length < 4) return bad(`${name} 需要 4 個節點，已略過`);
        return add(l, { name, kind: 'x', model: T === 'E' ? 'VCVS' : 'VCCS', value: pos[4] ? `×${pos[4]}` : '',
          pins: { 'o+': pos[0], 'o−': pos[1], '+': pos[2], '−': pos[3] }, dirs: { '+': 'in', '−': 'in', 'o+': 'out', 'o−': 'out' } });
      case 'X': {
        const pi = toks.findIndex(t => /^\$pins$/i.test(t));
        if (pi > 0) {
          const pins = {};
          for (const t of toks.slice(pi + 1)) { const k = t.indexOf('='); if (k > 0) pins[t.slice(0, k)] = t.slice(k + 1); }
          return add(l, { name, kind: 'x', model: toks[pi - 1], value: '', pins });
        }
        const p = pos.filter(x => x !== '/'), model = p[p.length - 1], nodes = p.slice(0, -1);
        if (p.length < 2) return bad(`${name} 欄位不足，已略過`);
        const def = model.toLowerCase() in subckts;
        if (!def && nodes.length === 4 && FET_MODEL.test(model)) return mos(nodes, model);
        return add(l, { name, kind: 'x', model, value: '', nodes, pins: {} , undef: !def });
      }
      case 'K': return bad(`互感 ${name} 不會畫出來`);
      default: return bad(`看不懂「${l.s.slice(0, 40)}」，已略過`);
    }
  });

  // Bind positional X pins to port names now that every subckt is known.
  for (const c of [top, ...Object.values(subckts)]) {
    cur = c;
    for (const d of c.devices) {
      if (d.kind !== 'x' || !d.nodes) continue;
      const sub = subckts[d.model.toLowerCase()];
      if (sub && sub.ports.length !== d.nodes.length)
        warnings.push(`第 ${d.line} 行：${d.name} 接了 ${d.nodes.length} 個節點，但 ${d.model} 有 ${sub.ports.length} 個接腳`);
      if (d.undef) warnings.push(`第 ${d.line} 行：找不到子電路 ${d.model}，畫成未知方塊`);
      d.nodes.forEach((n, i) => { d.pins[sub && sub.ports[i] ? sub.names[sub.ports[i]] : `${i + 1}`] = net(n); });
      delete d.nodes;
    }
    delete c.used;
  }
  return { top, subckts, warnings, globals };
}
