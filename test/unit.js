// ルールの単体テスト（デッキ構築型）
const assert = require('assert');
const E = require('../src/engine.js');
const plainAb = { name: 'n', cond: 'turn3', eff: 'peek', vow: null };
const deckOf = (sys, cards) => ({ name: 't', sys, cards });
// 指定カードだけで山札を作る（20枚に満たない分は纏で埋める）
function deck(sys, cards) { const c = Object.assign({}, cards); let n = Object.values(c).reduce((a, b) => a + b, 0); c.ten = (c.ten || 0); while (n < 20) { const ids = E.CARDS.filter(x => !x.rare && x.type !== 'spc').map(x => x.id); for (const id of ids) { if (n >= 20) break; if ((c[id] || 0) < E.cardMax(E.CARD[id])) { c[id] = (c[id] || 0) + 1; n++; } } } return deckOf(sys, c); }
function mk(a0, a1, d0, d1, seed) {
  const s = E.newGame(['A', 'B'], seed || 1);
  assert(E.setBuild(s, 0, { ability: a0 || plainAb, deck: d0 || E.PRESETS[0] }).ok);
  assert(E.setBuild(s, 1, { ability: a1 || plainAb, deck: d1 || E.PRESETS[1] }).ok);
  return s;
}
// 手札を強制的に指定（テスト用）
function setHand(s, i, ids) {
  const p = s.players[i];
  p.discard.push(...p.hand); p.hand = [];
  ids.forEach(id => { const u = ++s.uid; p.cardOf[u] = id; p.hand.push(u); });
  // 枚数保存のため、余分に作った分は山札から抜く
  for (let k = 0; k < ids.length && p.draw.length; k++) p.draw.pop();
  return p.hand.slice();
}
const play = (s, i, ids, extra) => { const p = s.players[i]; const us = []; ids.forEach(id => { const u = p.hand.find(x => p.cardOf[x] === id && !us.includes(x)); us.push(u); }); return E.submit(s, i, Object.assign({ play: us }, extra || {})); };

// --- 系統コスト ---
assert.strictEqual(E.sysDist('kyouka', 'henka'), 1); assert.strictEqual(E.sysDist('kyouka', 'tokushitsu'), 3);
assert.strictEqual(E.cardCost('kyouka', 'gouriki'), 3);   // 同系統 −1
assert.strictEqual(E.cardCost('housyutsu', 'gouriki'), 4); // 隣
assert.strictEqual(E.cardCost('tokushitsu', 'gouriki'), 5);// 遠い +1
assert.strictEqual(E.cardCost('housyutsu', 'nendan'), 1);  // 最低1
assert.strictEqual(E.cardCost('kyouka', 'ten'), 1);        // 無系統は補正なし
assert.strictEqual(E.cardCost('henka', 'gisou'), 0);

// --- デッキ検証 ---
E.PRESETS.forEach(p => assert(E.evalDeck(p).ok, p.name));
assert(!E.evalDeck(deckOf('kyouka', { ten: 19 })).ok);
assert(!E.evalDeck(deckOf('kyouka', { ten: 4, ken: 16 })).ok);
assert(!E.evalDeck(deckOf('kyouka', { kou: 2, ten: 3, ken: 3, ryu: 3, ren: 3, gyo: 3, in: 3 })).ok, 'rare max 1');
assert(!E.evalDeck(deckOf('xx', E.PRESETS[0].cards)).ok);
// --- 能力検証 ---
assert(!E.evalBuild({ cond: 'turn3', eff: 'kill', vow: null }).ok);
assert(E.evalBuild({ cond: 'miss', eff: 'kill', vow: 'kaijo' }).ok);
assert(E.evalBuild({ cond: 'turn3', eff: 'double', vow: null }).ok); assert(!E.evalBuild({ cond: 'lowhp', eff: 'kill', vow: 'once' }).ok);
assert(E.evalBuild({ cond: 'noatk', eff: 'double', vow: null }).ok);

// --- 開始時：手札5・オーラ10 ---
let s = mk();
assert.strictEqual(s.phase, 'battle'); assert.strictEqual(s.players[0].hand.length, 5); assert.strictEqual(s.players[0].aura, 10);

// --- ダメージ：攻撃 − 防御、貫通 ---
s = mk(null, null, E.PRESETS[0], E.PRESETS[1]);
setHand(s, 0, ['gouriki', 'ten', 'ten', 'ten', 'ten']); setHand(s, 1, ['ken', 'ten', 'ten', 'ten', 'ten']);
assert(play(s, 0, ['gouriki']).ok); assert(play(s, 1, ['ken']).ok);
assert.strictEqual(s.players[1].hp, 30 - 1);     // 6+貫通1 vs 防御6 → 6-(6-1)=1
// --- 防御無視 ---
s = mk(null, null, E.PRESETS[5], E.PRESETS[0]);
setHand(s, 0, ['shinshuku', 'ten', 'ten', 'ten', 'ten']); setHand(s, 1, ['ken', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['shinshuku']); play(s, 1, ['ken']); assert.strictEqual(s.players[1].hp, 26);
// --- 傀儡：防御全無効＋次ターンのオーラ−1 ---
s = mk(null, null, E.PRESETS[2], E.PRESETS[0]);
setHand(s, 0, ['kugutsu', 'ningyou', 'ten', 'ten', 'ten']); setHand(s, 1, ['ken', 'ten', 'ten', 'ten', 'ten']);
assert(play(s, 0, ['kugutsu', 'ningyou']).ok); play(s, 1, ['ken', 'ten']);
assert.strictEqual(s.players[1].hp, 25); assert.strictEqual(s.players[1].aura, 9);
// --- 瞬間移動：一番強い攻撃を回避 ---
s = mk(null, null, E.PRESETS[0], E.PRESETS[1]);
setHand(s, 0, ['gouriki', 'kyoukaken', 'ten', 'ten', 'ten']); setHand(s, 1, ['shunkan', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['gouriki', 'kyoukaken']); play(s, 1, ['shunkan']); assert.strictEqual(s.players[1].hp, 26);
// --- 流：ダメージ0なら反撃 ---
s = mk(null, null, E.PRESETS[0], E.PRESETS[2]);
setHand(s, 0, ['kyoukaken', 'ten', 'ten', 'ten', 'ten']); setHand(s, 1, ['ryu', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['kyoukaken']); play(s, 1, ['ryu', 'ten']); assert.strictEqual(s.players[1].hp, 30); assert.strictEqual(s.players[0].hp, 27);
// --- 絶：被ダメ+2、次ターンのオーラ+3 ---
s = mk(null, null, E.PRESETS[0], E.PRESETS[1]);
setHand(s, 0, ['kyoukaken', 'ten', 'ten', 'ten', 'ten']); setHand(s, 1, ['zetsu', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['kyoukaken']); play(s, 1, ['zetsu']); assert.strictEqual(s.players[1].hp, 24); assert.strictEqual(s.players[1].aura, 13);
// --- オーラ超過・枚数超過・手札外は拒否 ---
s = mk();
setHand(s, 0, ['ken', 'ken', 'ken', 'gouriki', 'ten']);
assert(!play(s, 0, ['ken', 'ken', 'ken', 'gouriki']).ok, 'aura over');
assert(!play(s, 0, ['ken', 'ken', 'ken', 'gouriki', 'ten']).ok, 'too many');
assert(!E.submit(s, 0, { play: [999999] }).ok);
// --- 隠：相手には伏せて見える／凝で見破る ---
s = mk(null, null, E.PRESETS[1], E.PRESETS[0]);
setHand(s, 0, ['in', 'rensha', 'ten', 'ten', 'ten']); setHand(s, 1, ['ten', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['in', 'rensha']); play(s, 1, ['ten']);
let v1 = E.viewFor(s, 1); assert.deepStrictEqual(v1.opp.lastPlay, ['in', '?']); assert.deepStrictEqual(E.viewFor(s, 0).you.lastPlay, ['in', 'rensha']);
s = mk(null, null, E.PRESETS[1], E.PRESETS[0]);
setHand(s, 0, ['in', 'rensha', 'ten', 'ten', 'ten']); setHand(s, 1, ['gyo', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['in', 'rensha']); play(s, 1, ['gyo']);
assert.deepStrictEqual(E.viewFor(s, 1).opp.lastPlay, ['in', 'rensha']);
// --- 看破：的中で封印、「看破されたら敗北」で即敗北、外れでオーラ−2 ---
s = mk({ name: 'x', cond: 'turn3', eff: 'heal', vow: 'kaijo' }, null);
setHand(s, 1, ['kanpa', 'ten', 'ten', 'ten', 'ten']); setHand(s, 0, ['ten', 'ten', 'ten', 'ten', 'ten']);
assert(!play(s, 1, ['kanpa']).ok, 'guess required');
play(s, 0, ['ten']); play(s, 1, ['kanpa'], { guess: { cond: 'turn3', eff: 'heal' } });
assert.strictEqual(s.result.winner, 1);
s = mk(null, null);
setHand(s, 1, ['kanpa', 'ten', 'ten', 'ten', 'ten']); setHand(s, 0, ['ten', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['ten']); play(s, 1, ['kanpa'], { guess: { cond: 'miss', eff: 'kill' } });
assert.strictEqual(s.players[1].aura, 8);
// --- 説明（真）→ 強化：回復+10 ---
s = mk({ name: 'h', cond: 'noatk', eff: 'heal', vow: null }, null, E.PRESETS[0], E.PRESETS[0]);
s.players[0].hp = 10;
setHand(s, 0, ['setsumei', 'ten', 'ten', 'ten', 'ten']); setHand(s, 1, ['ten', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['setsumei', 'ten'], { claim: { cond: 'noatk', eff: 'heal' } }); play(s, 1, ['ten']);
assert.strictEqual(s.players[0].hp, 20, 'boosted heal');
// 嘘の説明 → 通常の回復+6、クールダウン
s = mk({ name: 'h', cond: 'noatk', eff: 'heal', vow: null }, null, E.PRESETS[0], E.PRESETS[0]);
s.players[0].hp = 10;
setHand(s, 0, ['setsumei', 'ten', 'ten', 'ten', 'ten']); setHand(s, 1, ['ten', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['setsumei', 'ten'], { claim: { cond: 'lowhp', eff: 'heal' } }); play(s, 1, ['ten']);
assert.strictEqual(s.players[0].hp, 16); assert.strictEqual(s.players[0].cd, 2);
// --- 条件：堅を2ターン続けて ---
s = mk({ name: 'k', cond: 'ken2', eff: 'double', vow: null }, null, E.PRESETS[0], E.PRESETS[0]);
setHand(s, 0, ['ken', 'ten', 'ten', 'ten', 'ten']); setHand(s, 1, ['ten', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['ken']); play(s, 1, ['ten']); assert.strictEqual(s.players[0].mult, 1);
setHand(s, 0, ['ken', 'ten', 'ten', 'ten', 'ten']); setHand(s, 1, ['ten', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['ken']); play(s, 1, ['ten']); assert.strictEqual(s.players[0].mult, 2);
// --- 支配：相手は攻撃カードを出せない ---
s = mk({ name: 'c', cond: 'noatk', eff: 'control', vow: null }, null, E.PRESETS[0], E.PRESETS[0]);
setHand(s, 0, ['ten', 'ten', 'ten', 'ten', 'ten']); setHand(s, 1, ['ten', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['ten']); play(s, 1, ['ten']);
setHand(s, 1, ['kyoukaken', 'ten', 'ten', 'ten', 'ten']);
assert(!play(s, 1, ['kyoukaken']).ok, 'control blocks attack');
// --- 束縛の鎖：能力を2ターン止める ---
s = mk({ name: 'h', cond: 'noatk', eff: 'heal', vow: null }, null, E.PRESETS[0], E.PRESETS[4]);
s.players[0].hp = 10;
setHand(s, 0, ['ten', 'ten', 'ten', 'ten', 'ten']); setHand(s, 1, ['sokubaku', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['ten']); play(s, 1, ['sokubaku']);
assert.strictEqual(s.players[0].hp, 10 - 1, 'heal blocked');   // 攻撃3 − 纏2 = 1
// --- 運命の糸：条件無視で発動 ---
s = mk(null, { name: 'h', cond: 'miss', eff: 'heal', vow: null }, E.PRESETS[0], E.PRESETS[3]);
s.players[1].hp = 10;
setHand(s, 1, ['unmei', 'ten', 'ten', 'ten', 'ten']); setHand(s, 0, ['ten', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['ten']); play(s, 1, ['unmei']); assert.strictEqual(s.players[1].hp, 16);
// --- 即死 ---
assert(!E.evalBuild({ cond: 'noatk', eff: 'kill', vow: 'kaijo' }).ok);
s = mk({ name: 'k', cond: 'ken2', eff: 'kill', vow: 'kaijo' }, null, E.PRESETS[0], E.PRESETS[0]);
for (let k = 0; k < 2; k++) { setHand(s, 0, ['ken', 'ten', 'ten', 'ten', 'ten']); setHand(s, 1, ['ten', 'ten', 'ten', 'ten', 'ten']); play(s, 0, ['ken']); play(s, 1, ['ten']); }
assert.strictEqual(s.result.winner, 0, 'kill');
// 誓約「自系統のみ」：他系統カードは拒否されず、出すと敗北（UIは制限）
s = mk({ name: 'v', cond: 'turn3', eff: 'peek', vow: 'sys' }, null, E.PRESETS[0], E.PRESETS[0]);
setHand(s, 0, ['nendan', 'ten', 'ten', 'ten', 'ten']); setHand(s, 1, ['ten', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['nendan']); play(s, 1, ['ten']); assert.strictEqual(s.result.winner, 1);
// --- 相打ち：残りHPで判定 ---
s = mk(null, null, E.PRESETS[0], E.PRESETS[0]);
s.players[0].hp = 3; s.players[1].hp = 5;
setHand(s, 0, ['gouriki', 'ten', 'ten', 'ten', 'ten']); setHand(s, 1, ['gouriki', 'ten', 'ten', 'ten', 'ten']);
play(s, 0, ['gouriki']); play(s, 1, ['gouriki']); assert.strictEqual(s.result.winner, 1);
// --- ビューに相手の秘密がない ---
s = mk({ name: 'SECRETNAME', cond: 'miss', eff: 'kill', vow: 'kaijo' }, null, E.PRESETS[0], E.PRESETS[1]);
const vMid = E.viewFor(s, 1);
const vj = JSON.stringify(vMid.opp);
assert(!vj.includes('SECRETNAME') && !vj.includes('kaijo') && !vj.includes('"miss"') && !vj.includes('kyouka') && !vj.includes('"hand"'));
assert.strictEqual(vMid.opp.handCount, 5);
assert.strictEqual(vMid.opp.deckSys, null);
assert.strictEqual(vMid.opp.ability, null);
assert(!JSON.stringify(vMid).includes('assets/'), 'no art path leak mid-game');
// 終了後だけ相手の系統・能力が届く
s.phase = 'over'; s.result = { winner: 0, reason: 'test' };
const vEnd = E.viewFor(s, 1);
assert.strictEqual(vEnd.opp.deckSys, 'kyouka');
assert.strictEqual(vEnd.opp.ability.name, 'SECRETNAME');
assert.strictEqual(vEnd.you.deckSys, 'housyutsu');
// --- 再戦 ---
s.phase = 'over'; E.requestRematch(s, 0); assert.strictEqual(s.phase, 'over'); E.requestRematch(s, 1); assert.strictEqual(s.phase, 'build');
console.log('unit tests passed');
