// node test/fuzz.mjs <from> <to>: seeded random circuits must draw exactly what the netlist says
import { parse } from '../src/parse.js'; import { draw } from '../src/layout.js'; import { render } from '../src/scene.js';
const [, , a, b] = process.argv.map(Number); let bad = 0, slow = 0, n = 0, lab = 0;
for (let seed = a; seed < b; seed++) {
  let s = seed * 7919 + 1; const R = k => { s = (s * 48271) % 2147483647; return s % k; };
  const nd = 3 + R(seed % 5 === 0 ? 40 : 14), nn = 3 + R(nd), nets = ['vdd', 'gnd', ...Array.from({ length: nn }, (_, i) => 'n' + i)], N = () => nets[R(nets.length)], L = [];
  for (let i = 0; i < nd; i++) { const k = R(10);
    L.push(k < 3 ? `M${i} ${N()} ${N()} ${N()} ${R(4) ? 'gnd' : N()} nmos W=1u L=1u` : k < 6 ? `M${i} ${N()} ${N()} ${N()} ${R(4) ? 'vdd' : N()} pmos W=1u L=1u` : k === 6 ? `Q${i} ${N()} ${N()} ${N()} npn` : k === 7 ? `R${i} ${N()} ${N()} 1k` : k === 8 ? `C${i} ${N()} ${N()} 1p` : R(2) ? `X${i} ${N()} ${N()} ${N()} vdd gnd blk` : `${'VID'[R(3)]}${i} ${N()} ${N()} 1`); }
  const t = `.subckt blk a b y vdd gnd\nM1 y a b gnd nmos\n.ends\n.subckt c n0 n1 n2 vdd gnd\n${L.join('\n')}\n.ends`, ast = parse(t), T = Date.now();
  try { const sc = draw(ast.subckts.c, ast); render(sc, { netNames: true }); n++; if (process.env.V) console.log(sc.evals, sc.work, sc.spent); lab += sc.stats.labels; if (!sc.check.ok) { bad++; if (bad < 4) console.log('BAD', seed, sc.check.problems.slice(0, 3), sc.stats.failed); } }
  catch (e) { bad++; if (bad < 4) console.log('ERR', seed, e.stack.split('\n').slice(0, 4).join('|')); }
  if (process.env.V) console.log(seed, nd, Date.now() - T + 'ms');
  slow = Math.max(slow, Date.now() - T);
}
console.log(`seeds ${a}-${b}: ${n} drawn, ${bad} bad, slowest ${slow}ms, labels ${lab}`); process.exit(bad ? 1 : 0);
