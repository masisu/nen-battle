// CPU同士の大量対戦：例外がないこと・決着すること・系統別勝率
const E = require('../src/engine.js');
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const N = +process.argv[2] || 3000;
const lvA = +(process.argv[3] || 0), lvB = +(process.argv[4] || 0);
const S = { n: 0, w0: 0, w1: 0, draw: 0, turns: 0, reasons: {}, sys: {}, eff: {}, vow: {} };
const add = (o, k, win, draw) => { o[k] = o[k] || { n: 0, w: 0, d: 0 }; o[k].n++; if (win) o[k].w++; if (draw) o[k].d++; };
for (let g = 0; g < N; g++) {
  const rng = mulberry(g * 7919 + 1);
  const st = E.newGame(['A', 'B'], g + 1);
  const lv = [lvA, lvB];
  for (const i of [0, 1]) {
    const ab = E.cpuBuild(rng, { level: lv[i] }); const r = E.setBuild(st, i, { ability: ab, deck: E.cpuDeck(rng, { level: lv[i], pure: ab.vow === 'sys' }) });
    if (!r.ok) throw new Error('build ' + r.error);
  }
  let guard = 0;
  while (st.phase === 'battle') {
    if (++guard > 200) throw new Error('loop');
    for (const i of [0, 1]) {
      const a = E.cpuAct(st, i, rng, lv[i]);
      const r = E.submit(st, i, a);
      if (!r.ok) throw new Error('submit ' + r.error + ' ' + JSON.stringify(a));
    }
    st.players.forEach(p => { if (p.hand.length > 12) throw new Error('hand overflow'); if (p.aura < E.CFG.AURA_MIN) throw new Error('aura'); });
    // 枚数保存則
    st.players.forEach(p => { const tot = p.hand.length + p.draw.length + p.discard.length; if (tot !== 20) throw new Error('card count ' + tot); });
  }
  // ビューに秘密が漏れていないか
  const v = JSON.stringify(E.viewFor(st, 0).opp);
  if (st.phase !== 'over') throw new Error('not over');
  const w = st.result.winner;
  S.n++; S.turns += st.turn; if (w === 0) S.w0++; else if (w === 1) S.w1++; else S.draw++;
  S.reasons[st.result.reason] = (S.reasons[st.result.reason] || 0) + 1;
  st.players.forEach((p, i) => { add(S.sys, p.deckSys, w === i, w === -1); add(S.eff, p.ability.eff, w === i, w === -1); add(S.vow, p.ability.vow || 'none', w === i, w === -1); });
}
const pct = x => (100 * x).toFixed(1) + '%';
const tbl = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, `勝${pct(v.w / v.n)} 分${pct(v.d / v.n)} (n=${v.n})`]));
console.log(`games=${S.n} level A=${lvA} B=${lvB}  A勝ち=${pct(S.w0 / S.n)} B勝ち=${pct(S.w1 / S.n)} 引き分け=${pct(S.draw / S.n)}  平均ターン=${(S.turns / S.n).toFixed(1)}`);
console.log('決着理由', S.reasons);
console.log('系統別', tbl(S.sys));
console.log('効果別', tbl(S.eff));
console.log('誓約別', tbl(S.vow));
