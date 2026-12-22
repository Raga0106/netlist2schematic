// One request from the page: text + chosen cell in, SVG + check result out.
import { parse } from './parse.js';
import { draw } from './layout.js';
import { edit, snapshot, runs } from './edit.js';
import { render } from './scene.js';

const memo = { text: null, cells: new Map() }; // finished automatic drawings of the current text
export function handle(m) {
  const base = { id: m.id, keep: m.keep, cells: [], warnings: [], cell: null };
  try {
    const ast = parse(m.text), subs = Object.entries(ast.subckts).filter(([, c]) => c && c.devices.length);
    const cells = subs.map(([key, c]) => ({ key: 's:' + key, label: c.name, c }));
    if (ast.top.devices.length) cells.unshift({ key: 'top', label: '最上層', c: ast.top });
    const out = { ...base, warnings: ast.warnings, cells: cells.map(({ key, label }) => ({ key, label })) };
    if (!cells.length) return { ...out, message: m.text.trim() ? '找不到可以畫的元件。請確認內容是 SPICE、CDL 或 Spectre 格式。' : '在左邊貼上 netlist，這裡就會畫出電路圖。' };
    const want = m.cell && (cells.find(c => c.key === m.cell) || cells.find(c => c.key === 's:' + m.cell));
    const used = new Set([ast.top, ...subs.map(s => s[1])].flatMap(c => c.devices.map(d => (d.model || '').toLowerCase())));
    const pick = want || cells.find(c => c.key === 'top') || cells.filter(c => !used.has(c.key.slice(2))).pop() || cells[cells.length - 1];
    if (memo.text !== m.text) { memo.text = m.text; memo.cells.clear(); }
    if (!memo.cells.has(pick.key)) memo.cells.set(pick.key, draw(pick.c, ast));
    let sc = memo.cells.get(pick.key);
    if (m.from) { sc = edit(sc, m.from, m.op); if (!sc) return { ...base, refused: true }; }
    const state = snapshot(sc, sc.hand);
    runs(sc).forEach((k, i) => { sc.wires[i].run = k; });
    const r = render(sc, { netNames: m.names });
    const A = sc.A, idle = pick.c.ports.filter(p => !A.nets[p].pins.length).map(p => A.nets[p].name), gs = [...A.gnd].filter(k => A.nets[k].pins.length).map(k => A.nets[k].name);
    if (idle.length) out.warnings = [...out.warnings, `接腳 ${idle.join('、')} 沒有接到任何元件，圖上不會出現`];
    if (gs.length > 1) out.warnings = [...out.warnings, `${gs.join(' 和 ')} 在檔案裡是不同的地節點，圖上也分開處理`];
    const label = pick.key === 'top' ? 'top' : pick.label;
    return { ...out, cell: pick.key, label, svg: r.svg, box: r.box, state, check: sc.check, structures: sc.A.structures.map(s => [s.type, s.devs.map(d => d.name).join('、')]) };
  } catch (e) { return { ...base, message: '這份 netlist 畫不出來：' + e.message }; }
}
