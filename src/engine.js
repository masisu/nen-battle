// ENGINE-START
(function (root) {
'use strict';

/* ================= 設定（数値はここで調整） ================= */
const CFG = {
  HP: 30, AURA: 10, AURA_MIN: 3, HAND: 5, MAX_PLAY: 4,
  DECK_SIZE: 20, MAX_COPIES: 3, RARE_MAX: 1,
  BASE_POINTS: 3, COOLDOWN: 2, MAX_TURNS: 20,
  GUESS_PENALTY: 2,          // 看破を外すと次ターンのオーラ−2
  LOWHP_RATIO: 0.5,
  ZETSU_AURA: 3, ZETSU_DMG: 2,
  SYS_SAME: -1, SYS_ADJ: 0, SYS_FAR: 1,   // 系統によるコスト補正
  // 念能力の効果量 base / boost（説明が真実のとき）
  HEAL: { base: 6, boost: 10 }, DOUBLE: { base: 2, boost: 3 }, DRAIN: { amount: 3, base: 1, boost: 2 },
  CONTROL: { base: 1, boost: 2 }, NULLDMG: { base: 1, boost: 2 }, CHARGE: { draw: 2, aura: 2, bdraw: 3, baura: 4 },
};

/* ================= 系統（六性図の順：隣同士が近い） ================= */
const SYSTEMS = [
  { id: 'kyouka', label: '強化系', short: '強化', color: '#ff6b3d' },
  { id: 'housyutsu', label: '放出系', short: '放出', color: '#ffc23d' },
  { id: 'sousa', label: '操作系', short: '操作', color: '#4fdc7a' },
  { id: 'tokushitsu', label: '特質系', short: '特質', color: '#b46bff' },
  { id: 'gugenka', label: '具現化系', short: '具現化', color: '#3da8ff' },
  { id: 'henka', label: '変化系', short: '変化', color: '#ff5fb8' },
];
const SYS_IDX = {}; SYSTEMS.forEach((s, i) => { SYS_IDX[s.id] = i; });
function sysDist(a, b) { const d = Math.abs(SYS_IDX[a] - SYS_IDX[b]); return Math.min(d, 6 - d); }
function sysMod(deckSys, cardSys) {
  if (!cardSys || !deckSys) return 0;
  const d = sysDist(deckSys, cardSys);
  return d === 0 ? CFG.SYS_SAME : (d === 1 ? CFG.SYS_ADJ : CFG.SYS_FAR);
}

/* ================= カード ================= */
// type: atk 攻撃 / def 防御 / sup 補助 / spc 特殊
const CARDS = [
  // 基本（無系統）
  { id: 'ten', name: '纏', sys: null, type: 'def', cost: 1, block: 2, desc: '防御2' },
  { id: 'ken', name: '堅', sys: null, type: 'def', cost: 3, block: 6, desc: '防御6' },
  { id: 'ryu', name: '流', sys: null, type: 'def', cost: 2, block: 3, counter: 3, desc: '防御3。相手の攻撃を受けてダメージ0なら反撃3' },
  { id: 'ren', name: '練', sys: null, type: 'sup', cost: 1, ren: 2, desc: '攻撃カードを出していれば攻撃合計+2' },
  { id: 'gyo', name: '凝', sys: null, type: 'sup', cost: 1, gyo: true, desc: '相手の隠・偽装を見破り、相手の手札を1枚見る' },
  { id: 'in', name: '隠', sys: null, type: 'sup', cost: 1, hide: true, desc: 'このターン出した他のカードを相手には伏せたまま解決' },
  { id: 'zetsu', name: '絶', sys: null, type: 'sup', cost: 0, zetsu: true, desc: '次ターンのオーラ+3。ただしこのターン攻撃されるとダメージ+2' },
  { id: 'kanpa', name: '看破', sys: null, type: 'spc', cost: 1, kanpa: true, desc: '相手の念能力の「条件」と「効果」を宣言。両方当たれば封印。外れると次ターンのオーラ−2' },
  { id: 'setsumei', name: '説明', sys: null, type: 'spc', cost: 0, max: 2, setsumei: true, desc: '自分の能力を相手に説明（嘘も可）。完全に本当なら能力が強化' },
  // 強化系
  { id: 'kyoukaken', name: '強化拳', sys: 'kyouka', type: 'atk', cost: 3, atk: 4, desc: '攻撃4' },
  { id: 'gouriki', name: '剛力', sys: 'kyouka', type: 'atk', cost: 4, atk: 6, pierce: 1, desc: '攻撃6・防御を1貫通' },
  { id: 'kou', name: '硬', sys: 'kyouka', type: 'atk', cost: 5, atk: 8, rare: true, desc: '攻撃8（レア）' },
  { id: 'teppeki', name: '鉄壁', sys: 'kyouka', type: 'def', cost: 3, block: 4, desc: '防御4' },
  { id: 'chiyu', name: '自己治癒', sys: 'kyouka', type: 'sup', cost: 2, heal: 3, desc: 'HP+3' },
  // 放出系
  { id: 'nendan', name: '念弾', sys: 'housyutsu', type: 'atk', cost: 2, atk: 2, pierce: 2, desc: '攻撃2・防御を2貫通' },
  { id: 'rensha', name: '連射', sys: 'housyutsu', type: 'atk', cost: 3, atk: 5, desc: '攻撃5' },
  { id: 'enkaku', name: '遠隔砲', sys: 'housyutsu', type: 'atk', cost: 5, atk: 6, pierce: 3, desc: '攻撃6・防御を3貫通' },
  { id: 'shunkan', name: '瞬間移動', sys: 'housyutsu', type: 'def', cost: 3, evade: true, desc: '相手の一番強い攻撃カード1枚を回避' },
  // 操作系
  { id: 'nenshin', name: '念針', sys: 'sousa', type: 'atk', cost: 2, atk: 3, pierceAll: true, discard: 1, desc: '攻撃3・防御無視。相手の手札をランダムに1枚捨てさせる' },
  { id: 'kugutsu', name: '傀儡', sys: 'sousa', type: 'sup', cost: 2, nullDef: true, oppAura: 1, desc: 'このターン相手の防御カードをすべて無効化。相手の次ターンのオーラ−1' },
  { id: 'enkakusousa', name: '遠隔操作', sys: 'sousa', type: 'sup', cost: 1, handDown: 1, oppAura: 1, desc: '相手の次ターンの手札上限−1・オーラ−1' },
  { id: 'ningyou', name: '念人形', sys: 'sousa', type: 'atk', cost: 3, atk: 5, pierce: 2, desc: '攻撃5・防御を2貫通' },
  { id: 'ayatsuri', name: '操り糸', sys: 'sousa', type: 'atk', cost: 3, atk: 6, discardHit: 1, desc: '攻撃6。命中すると相手の手札を1枚捨てさせる' },
  // 特質系
  { id: 'tenkei', name: '天啓', sys: 'tokushitsu', type: 'atk', cost: 3, atkHi: 9, atkLo: 6, desc: '攻撃6。相手のHPが自分より多ければ攻撃9' },
  { id: 'inga', name: '因果応報', sys: 'tokushitsu', type: 'atk', cost: 2, atk: 3, revenge: 6, desc: '攻撃3＋前のターンに受けたダメージ（最大+6）' },
  { id: 'yochi', name: '未来予知', sys: 'tokushitsu', type: 'sup', cost: 1, peekAll: true, auraUp: 1, desc: '相手の手札をすべて見る。次ターンのオーラ+1' },
  { id: 'seiiki', name: '聖域', sys: 'tokushitsu', type: 'def', cost: 3, block: 4, heal: 2, desc: '防御4・HP+2' },
  { id: 'unmei', name: '運命の糸', sys: 'tokushitsu', type: 'sup', cost: 3, rare: true, force: true, desc: 'このターンの終わりに自分の念能力を条件・クールダウン無視で発動（レア）' },
  // 具現化系
  { id: 'kusari', name: '具現化の鎖', sys: 'gugenka', type: 'atk', cost: 3, atk: 6, auraHit: 2, desc: '攻撃6。命中すると相手の次ターンのオーラ−2' },
  { id: 'tate', name: '念の盾', sys: 'gugenka', type: 'def', cost: 3, block: 4, persist: 2, desc: '防御4。次のターンも防御2が残る' },
  { id: 'dougu', name: '道具箱', sys: 'gugenka', type: 'sup', cost: 1, draw: 2, desc: 'カードを2枚引く' },
  { id: 'sokubaku', name: '束縛の鎖', sys: 'gugenka', type: 'atk', cost: 3, atk: 3, bind: 2, rare: true, desc: '攻撃3。相手の念能力を2ターン発動不能にする（レア）' },
  // 変化系
  { id: 'shinshuku', name: '伸縮自在の愛', sys: 'henka', type: 'atk', cost: 3, atk: 4, pierceAll: true, desc: '攻撃4・防御を無視' },
  { id: 'dengeki', name: '電撃', sys: 'henka', type: 'atk', cost: 3, atk: 5, auraHit: 2, desc: '攻撃5。命中すると相手の次ターンのオーラ−2' },
  { id: 'gisou', name: '偽装', sys: 'henka', type: 'sup', cost: 0, disguise: true, desc: '自分の一番強いカード1枚を、相手には別のカードに見せかける' },
];
const CARD = {}; CARDS.forEach(c => { CARD[c.id] = c; });
const TYPE_LABEL = { atk: '攻撃', def: '防御', sup: '補助', spc: '特殊' };
const cardMax = c => c.rare ? CFG.RARE_MAX : (c.max || CFG.MAX_COPIES);
// 同系統で−1されても、元が1以上のカードは最低1オーラ
const cardCost = (deckSys, id) => { const c = CARD[id]; return c.cost === 0 ? 0 : Math.max(1, c.cost + sysMod(deckSys, c.sys)); };

/* ================= プリセットデッキ ================= */
const PRESETS = [
  { id: 'p_kyouka', name: '剛拳（強化系）', sys: 'kyouka', cards: { kyoukaken: 3, gouriki: 2, kou: 1, teppeki: 2, chiyu: 1, ten: 2, ken: 2, ren: 2, gyo: 1, kanpa: 2, setsumei: 1, nendan: 1 } },
  { id: 'p_housyutsu', name: '念弾乱射（放出系）', sys: 'housyutsu', cards: { nendan: 3, rensha: 3, enkaku: 1, shunkan: 2, ten: 2, ken: 1, ren: 2, gyo: 1, in: 1, kanpa: 2, setsumei: 1, kyoukaken: 1 } },
  { id: 'p_sousa', name: '傀儡師（操作系）', sys: 'sousa', cards: { nenshin: 2, kugutsu: 2, enkakusousa: 1, ayatsuri: 3, nendan: 2, ten: 2, ken: 2, ryu: 2, gyo: 1, kanpa: 2, setsumei: 1 } },
  { id: 'p_tokushitsu', name: '天啓（特質系）', sys: 'tokushitsu', cards: { tenkei: 3, yochi: 1, seiiki: 2, unmei: 1, ayatsuri: 2, tate: 2, ten: 2, ken: 1, ren: 1, gyo: 1, kanpa: 3, setsumei: 1 } },
  { id: 'p_gugenka', name: '鎖の守り（具現化系）', sys: 'gugenka', cards: { kusari: 3, tate: 3, dougu: 1, sokubaku: 1, ten: 2, ken: 1, ren: 2, gyo: 1, kanpa: 2, setsumei: 1, shinshuku: 1, dengeki: 2 } },
  { id: 'p_henka', name: '気まぐれな雷（変化系）', sys: 'henka', cards: { shinshuku: 3, dengeki: 3, gisou: 2, ten: 2, ken: 2, ren: 1, gyo: 1, in: 1, kanpa: 2, setsumei: 1, kyoukaken: 1, kusari: 1 } },
];

/* ================= 念能力 ================= */
// test(c): ターン終了時に判定。c = { turn, me, opp, h (自分の今ターン記録), hp, ho (相手の今ターン記録), hprev }
const CONDS = [
  { id: 'turn3', label: '3ターン目以降', pts: 0, desc: 'ターン3の終了時から成立（ほぼ常に満たす）', test: c => c.turn >= 3 },
  { id: 'noatk', label: '攻撃カードを出さなかった', pts: 1, desc: 'そのターン、自分が攻撃カードを1枚も出さなかった', test: c => c.h.atk === 0 },
  { id: 'lowhp', label: '自分のHPが半分以下', pts: 1, desc: 'ターン終了時の自分のHPが15以下', test: c => c.me.hp <= CFG.HP * CFG.LOWHP_RATIO },
  { id: 'ken2', label: '堅を2ターン続けて出した', pts: 2, desc: '前のターンと今のターン、両方で「堅」を出した', test: c => c.h.ken && !!c.hprev && c.hprev.ken },
  { id: 'samesys3', label: '同じ系統のカードを3枚同時に出した', pts: 2, desc: '1ターンに同じ系統（無系統以外）のカードを3枚以上出した', test: c => c.h.maxSys >= 3 },
  { id: 'allin', label: 'オーラを全部使い切った', pts: 2, desc: 'そのターンのオーラをちょうど0まで使った', test: c => c.h.auraLeft === 0 },
  { id: 'nodmg', label: '相手の攻撃をダメージ0で受けきった', pts: 2, desc: '相手が攻撃カードを出したのに、自分の受けたダメージが0', test: c => c.ho.atk > 0 && c.h.taken === 0 },
  { id: 'miss', label: '相手が看破を外した', pts: 3, desc: 'そのターン、相手の看破が外れた', test: c => c.opp.missedNow },
];
const EFFECTS = [
  { id: 'peek', label: '相手の発動条件を知る', cost: 1, desc: '相手の念能力の発動条件がわかる', boostDesc: '強化：効果と系統もわかる' },
  { id: 'heal', label: 'HP回復', cost: 2, desc: 'HP+6', boostDesc: '強化：HP+10' },
  { id: 'nulldmg', label: '受けるダメージ0', cost: 2, desc: '次の1ターン、受けるダメージが0', boostDesc: '強化：2ターン' },
  { id: 'drain', label: '相手のオーラ−3', cost: 2, desc: '相手の次の1ターンのオーラ−3', boostDesc: '強化：2ターン続く' },
  { id: 'charge', label: '念の充填', cost: 2, desc: 'すぐカードを2枚引き、次ターンのオーラ+2', boostDesc: '強化：3枚引き、オーラ+4' },
  { id: 'double', label: '次の攻撃ダメージ2倍', cost: 3, desc: '次のターン、与えるダメージ2倍', boostDesc: '強化：3倍' },
  { id: 'control', label: '支配：相手は攻撃カードを出せない', cost: 3, desc: '次の1ターン、相手は攻撃カードを出せない', boostDesc: '強化：2ターン' },
  { id: 'kill', label: '即死（誓約必須）', cost: 9, needVow: true, desc: '発動した瞬間、相手のHPが0になる', boostDesc: '強化なし' },
];
const VOWS = [
  { id: 'kaijo', label: '能力を看破されたら敗北', pts: 4, desc: '看破を当てられた瞬間に敗北' },
  { id: 'sys', label: '自分の系統と無系統のカードしか出さない', pts: 3, desc: '他系統のカードを出すと敗北（出せないよう自動で制限）' },
  { id: 'onedef', label: '防御カードは1ターン1枚まで', pts: 2, desc: '防御カードを2枚以上出すと敗北（自動で制限）' },
  { id: 'once', label: '能力発動は1回限り', pts: 2, desc: '能力はゲーム中1回しか発動しない' },
];
const byId = (arr, id) => arr.find(x => x.id === id) || null;

/* ================= 乱数（状態に保存＝再現可能） ================= */
function rnd(st) {
  st.seed = (st.seed + 0x6D2B79F5) | 0;
  let t = st.seed;
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(st, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(st) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

const cleanName = (s, n) => String(s == null ? '' : s).replace(/[\r\n\t]/g, ' ').trim().slice(0, n || 12);

/* ================= デッキ検証 ================= */
function evalDeck(d) {
  const errors = [];
  if (!d || typeof d !== 'object') return { ok: false, errors: ['デッキがありません'], total: 0 };
  if (!SYS_IDX.hasOwnProperty(d.sys)) errors.push('系統を選んでください');
  let total = 0;
  const cards = d.cards && typeof d.cards === 'object' ? d.cards : {};
  for (const id of Object.keys(cards)) {
    const n = cards[id];
    if (!CARD[id]) { errors.push('不明なカード'); continue; }
    if (!Number.isInteger(n) || n < 0) { errors.push('枚数が不正'); continue; }
    if (n > cardMax(CARD[id])) errors.push('「' + CARD[id].name + '」は' + cardMax(CARD[id]) + '枚まで');
    total += n;
  }
  if (total !== CFG.DECK_SIZE) errors.push('デッキは' + CFG.DECK_SIZE + '枚ちょうど（今' + total + '枚）');
  return { ok: errors.length === 0, errors, total };
}
function evalBuild(a) {
  const errors = [];
  const c = a && byId(CONDS, a.cond), e = a && byId(EFFECTS, a.eff), v = a && a.vow ? byId(VOWS, a.vow) : null;
  if (!c) errors.push('発動条件を選んでください');
  if (!e) errors.push('効果を選んでください');
  if (a && a.vow && !v) errors.push('誓約が不正です');
  const total = CFG.BASE_POINTS + (c ? c.pts : 0) + (v ? v.pts : 0);
  const cost = e ? e.cost : 0;
  if (e && e.needVow && !v) errors.push('「' + e.label + '」は誓約が必須です');
  if (e && total < cost) errors.push('ポイント不足（' + total + ' / 必要' + cost + '）');
  return { ok: errors.length === 0, errors, total, cost, remain: total - cost };
}

/* ================= ゲーム生成 ================= */
function newPlayer(name) {
  return {
    name, hp: CFG.HP, aura: CFG.AURA, auraNext: 0, drainT: 0, handLimitNext: CFG.HAND,
    deckSys: null, deckName: '', cardOf: {}, draw: [], hand: [], discard: [], played: [],
    ability: null, sealed: false, bindT: 0, cd: 0, used: 0, mult: 1, nullT: 0, noAtkT: 0,
    persistBlock: 0, knows: { cond: false, eff: false, sys: false }, claim: null, failed: [], obs: [],
    missedNow: false, nameRevealed: false, input: null, hist: [], shown: [], dealt: 0, ready: false,
  };
}
function newGame(names, seed) {
  const n0 = cleanName(names[0]) || 'プレイヤー1';
  let n1 = cleanName(names[1]) || 'プレイヤー2';
  if (n1 === n0) n1 = n1.slice(0, 9) + '(2)';
  return { phase: 'build', turn: 1, seed: (seed == null ? Math.floor(Math.random() * 2147483647) : seed) | 0,
           players: [newPlayer(n0), newPlayer(n1)], log: [], logSeq: 0, result: null, rematch: [false, false], uid: 0, lastReveal: null };
}
function pushLog(st, text, o) {
  o = o || {};
  st.log.push({ id: ++st.logSeq, kind: o.kind || 'sys', vis: o.vis == null ? 'all' : o.vis, text,
                textSelf: o.textSelf, by: o.by, tag: o.tag, turn: st.turn });
}

function setBuild(st, i, m) {
  if (st.phase !== 'build') return { ok: false, error: '今は準備できません' };
  const p = st.players[i];
  if (p.ready) return { ok: false, error: 'すでに準備完了です' };
  m = m || {};
  const ev = evalBuild(m.ability); if (!ev.ok) return { ok: false, error: ev.errors[0] };
  const dv = evalDeck(m.deck); if (!dv.ok) return { ok: false, error: dv.errors[0] };
  p.ability = { name: cleanName(m.ability.name) || '名もなき能力', cond: m.ability.cond, eff: m.ability.eff, vow: m.ability.vow || null };
  p.deckSys = m.deck.sys; p.deckName = cleanName(m.deck.name, 20) || 'デッキ';
  p.draw = []; p.cardOf = {};
  Object.keys(m.deck.cards).forEach(id => { for (let k = 0; k < m.deck.cards[id]; k++) { const u = ++st.uid; p.cardOf[u] = id; p.draw.push(u); } });
  p.ready = true;
  if (st.players[0].ready && st.players[1].ready) {
    st.players.forEach(pp => shuffle(st, pp.draw));
    st.phase = 'battle'; st.turn = 1;
    pushLog(st, '両者の準備が完了。念バトル開始！（HP' + CFG.HP + '・毎ターン手札' + CFG.HAND + '枚・オーラ' + CFG.AURA + '）', { kind: 'turn', tag: 'start' });
    beginTurn(st);
  }
  return { ok: true };
}

function drawCards(st, p, n) {
  let got = 0;
  for (let k = 0; k < n; k++) {
    if (!p.draw.length) { if (!p.discard.length) break; p.draw = shuffle(st, p.discard); p.discard = []; }
    p.hand.push(p.draw.pop()); got++;
  }
  return got;
}
function beginTurn(st) {
  st.players.forEach(p => {
    let a = CFG.AURA + p.auraNext; p.auraNext = 0;
    if (p.drainT > 0) { a -= CFG.DRAIN.amount; p.drainT--; }
    p.aura = Math.max(CFG.AURA_MIN, a);
    const lim = p.handLimitNext; p.handLimitNext = CFG.HAND;
    if (p.hand.length < lim) drawCards(st, p, lim - p.hand.length);
    p.input = null; p.missedNow = false;
  });
}

/* ================= 入力 ================= */
function canPlay(p, ids) {
  // ids: カードIDの配列 → { ok, error, cost }
  if (ids.length > CFG.MAX_PLAY) return { ok: false, error: '1ターンに出せるのは' + CFG.MAX_PLAY + '枚まで' };
  let cost = 0, def = 0, kan = 0, set = 0;
  for (const id of ids) {
    const c = CARD[id]; cost += cardCost(p.deckSys, id);
    if (c.type === 'def') def++;
    if (c.kanpa) kan++; if (c.setsumei) set++;
    if (c.type === 'atk' && p.noAtkT > 0) return { ok: false, error: '支配されていて攻撃カードを出せません' };
  }
  if (kan > 1 || set > 1) return { ok: false, error: '看破・説明は1ターン1枚まで' };
  if (cost > p.aura) return { ok: false, error: 'オーラが足りません（' + cost + ' / ' + p.aura + '）' };
  return { ok: true, cost, def };
}
function vowBlocks(p, id) {
  const v = p.ability && p.ability.vow, c = CARD[id];
  if (v === 'sys' && c.sys && c.sys !== p.deckSys) return true;
  return false;
}
function submit(st, i, m) {
  if (st.phase !== 'battle') return { ok: false, error: '今はバトル中ではありません' };
  const p = st.players[i];
  if (p.input) return { ok: false, error: 'すでに確定しています' };
  m = m || {};
  const play = Array.isArray(m.play) ? m.play : [];
  const seen = new Set();
  for (const u of play) {
    if (!p.hand.includes(u) || seen.has(u)) return { ok: false, error: '手札にないカードです' };
    seen.add(u);
  }
  const ids = play.map(u => p.cardOf[u]);
  const cp = canPlay(p, ids); if (!cp.ok) return cp;
  let guess = null, claim = null;
  if (ids.includes('kanpa')) {
    if (!m.guess || !byId(CONDS, m.guess.cond) || !byId(EFFECTS, m.guess.eff)) return { ok: false, error: '看破の内容を選んでください' };
    guess = { cond: m.guess.cond, eff: m.guess.eff };
  }
  if (ids.includes('setsumei')) {
    if (!m.claim || !byId(CONDS, m.claim.cond) || !byId(EFFECTS, m.claim.eff)) return { ok: false, error: '説明の内容を選んでください' };
    claim = { cond: m.claim.cond, eff: m.claim.eff };
  }
  p.input = { play: play.slice(), ids, guess, claim, cost: cp.cost };
  if (st.players[0].input && st.players[1].input) resolveTurn(st);
  return { ok: true };
}

/* ================= ターン解決 ================= */
function koResult(st, reasonKO) {
  const P = st.players;
  if (P[0].hp > 0 && P[1].hp > 0) return false;
  let w;
  if (P[0].hp <= 0 && P[1].hp <= 0) {
    // 相打ちはHPの残り（マイナスの小さい方）で判定
    w = P[0].hp === P[1].hp ? -1 : (P[0].hp > P[1].hp ? 0 : 1);
    setResult(st, w, w === -1 ? '完全な相打ち。' : '相打ちだが、踏みとどまった方の勝ち。');
  } else setResult(st, P[0].hp <= 0 ? 1 : 0, reasonKO);
  return true;
}
function setResult(st, winner, reason) {
  st.phase = 'over'; st.result = { winner, reason };
  const P = st.players;
  pushLog(st, winner === -1 ? '【引き分け】' + reason : '【決着】' + P[winner].name + 'の勝利！ ' + reason, { kind: 'result', tag: 'result' });
  P.forEach(p => {
    const a = p.ability; if (!a) return;
    pushLog(st, '【能力公開】' + p.name + '「' + a.name + '」 条件＝' + byId(CONDS, a.cond).label + ' / 効果＝' + byId(EFFECTS, a.eff).label +
      ' / 誓約＝' + (a.vow ? byId(VOWS, a.vow).label : 'なし') + ' / 系統＝' + SYSTEMS[SYS_IDX[p.deckSys]].label, { kind: 'reveal' });
  });
}
const cname = id => CARD[id].name;
function atkValue(c, me, op) {
  if (c.atkHi) return op.hp > me.hp ? c.atkHi : c.atkLo;
  if (c.revenge) { const h = me.hist[me.hist.length - 1]; return c.atk + Math.min(c.revenge, h ? h.taken : 0); }
  return c.atk || 0;
}

function resolveTurn(st) {
  const P = st.players, t = st.turn;
  const L = (text, kind, o) => pushLog(st, text, Object.assign({ kind: kind || 'sys' }, o || {}));
  const N = i => P[i].name;
  L('━━━━ ターン' + t + ' ━━━━', 'turn');
  const C = [0, 1].map(i => P[i].input.ids.map(id => CARD[id]));
  const has = (i, f) => C[i].some(c => c[f]);
  const gyo = [has(0, 'gyo'), has(1, 'gyo')];

  // 誓約チェック（UIでは制限しているので、改造された入力のみ）
  const broke = [0, 1].map(i => {
    const v = P[i].ability.vow;
    if (v === 'onedef' && C[i].filter(c => c.type === 'def').length > 1) return true;
    if (v === 'sys' && C[i].some(c => c.sys && c.sys !== P[i].deckSys)) return true;
    return false;
  });
  if (broke[0] || broke[1]) {
    [0, 1].forEach(i => { if (broke[i]) L('⚠ ' + N(i) + 'は誓約を破った！', 'vow'); });
    return setResult(st, broke[0] && broke[1] ? -1 : (broke[0] ? 1 : 0), '誓約違反。');
  }

  // 1) 公開（隠・偽装は相手の凝で見破られる）
  const reveal = [0, 1].map(i => {
    const ids = P[i].input.ids, j = 1 - i;
    let shown = ids.slice();
    const masked = [];
    if (!gyo[j]) {
      if (ids.includes('in')) shown = shown.map(id => (id === 'in' || id === 'setsumei' || id === 'kanpa') ? id : '?');
      if (ids.includes('gisou')) {
        let best = -1, bc = -1;
        ids.forEach((id, k) => { if (id !== 'gisou' && shown[k] !== '?' && CARD[id].cost > bc) { bc = CARD[id].cost; best = k; } });
        if (best >= 0) {
          const pool = CARDS.filter(c => c.id !== ids[best] && c.type !== 'spc');
          shown[best] = pool[Math.floor(rnd(st) * pool.length)].id;
          masked.push(best);
        }
      }
    }
    return { ids, shown, masked };
  });
  [0, 1].forEach(i => {
    const r = reveal[i];
    const ownTxt = r.ids.length ? r.ids.map(cname).join('・') : '（カードなし）';
    const oppTxt = r.shown.length ? r.shown.map(id => id === '?' ? '？（伏せ）' : cname(id)).join('・') : '（カードなし）';
    L('🂠 ' + N(i) + 'のカード：' + oppTxt, 'reveal', { by: i, textSelf: '🂠 あなたのカード：' + ownTxt + (oppTxt !== ownTxt ? '（相手には「' + oppTxt + '」と見えた）' : '') });
    if (gyo[1 - i] && (r.ids.includes('in') || r.ids.includes('gisou'))) L('👁 ' + N(1 - i) + 'の凝が' + N(i) + 'の隠・偽装を見破った！', 'peek');
    P[i].shown.push({ turn: t, cards: r.shown.slice() });
  });
  st.lastReveal = reveal.map(r => ({ ids: r.ids.slice(), shown: r.shown.slice() }));

  // 2) 補助フェーズ
  const missed = [false, false], seal = [false, false];
  for (let i = 0; i < 2; i++) {
    const cl = P[i].input.claim;
    if (cl) {
      P[i].claim = cl;
      L('【能力説明】' + N(i) + '：「発動条件は『' + byId(CONDS, cl.cond).label + '』、効果は『' + byId(EFFECTS, cl.eff).label + '』だ」', 'explain', {
        by: i, textSelf: '【能力説明】あなたは説明した：「条件『' + byId(CONDS, cl.cond).label + '』／効果『' + byId(EFFECTS, cl.eff).label + '』」（真偽は相手にわからない）' });
    }
  }
  for (let i = 0; i < 2; i++) {
    const g = P[i].input.guess, o = P[1 - i];
    if (!g) continue;
    const gl = '「条件『' + byId(CONDS, g.cond).label + '』×効果『' + byId(EFFECTS, g.eff).label + '』」';
    if (o.sealed) { L('🔍 ' + N(i) + 'の看破：相手の能力はすでに封印済み', 'guess'); continue; }
    if (g.cond === o.ability.cond && g.eff === o.ability.eff) { seal[1 - i] = true; L('🔍【看破・的中】' + N(i) + '：' + gl + ' → 見破った！', 'guess', { by: i, tag: 'guessHit' }); }
    else { missed[i] = true; P[i].auraNext -= CFG.GUESS_PENALTY; P[i].failed.push(g.cond + '|' + g.eff); L('🔍【看破・外れ】' + N(i) + '：' + gl + ' → ハズレ（次ターンのオーラ−' + CFG.GUESS_PENALTY + '）', 'guess', { by: i, tag: 'guessMiss' }); }
  }
  P[0].missedNow = missed[0]; P[1].missedNow = missed[1];
  const lost = [false, false];
  for (let i = 0; i < 2; i++) {
    if (!seal[i]) continue;
    const p = P[i]; p.sealed = true; p.mult = 1; p.nullT = 0; p.nameRevealed = true;
    L('🔒 ' + N(i) + 'の能力「' + p.ability.name + '」は封印された！（発動待ちの効果も消滅）', 'seal', { by: i, tag: 'sealed' });
    if (p.ability.vow === 'kaijo') { lost[i] = true; L('⚠ ' + N(i) + 'は誓約「看破されたら敗北」を破った！', 'vow'); }
  }
  if (lost[0] || lost[1]) return setResult(st, lost[0] && lost[1] ? -1 : (lost[0] ? 1 : 0), '誓約違反（看破された）。');

  const sup = [0, 1].map(() => ({ heal: 0, ren: 0, zetsu: false, force: false, nullDef: false }));
  // 手札から抜く（以降の「手札」は出さなかったカード）
  [0, 1].forEach(i => { const pl = P[i].input.play; P[i].hand = P[i].hand.filter(u => !pl.includes(u)); P[i].played = pl.slice(); });
  for (let i = 0; i < 2; i++) {
    const p = P[i], o = P[1 - i], s = sup[i];
    C[i].forEach(c => {
      if (c.ren) s.ren += c.ren;
      if (c.zetsu) { s.zetsu = true; p.auraNext += CFG.ZETSU_AURA; }
      if (c.heal) s.heal += c.heal;
      if (c.force) s.force = true;
      if (c.nullDef) s.nullDef = true;
      if (c.handDown) o.handLimitNext = Math.max(2, o.handLimitNext - c.handDown);
      if (c.auraUp) p.auraNext += c.auraUp;
      if (c.oppAura) o.auraNext -= c.oppAura;
      if (c.bind) { o.bindT = Math.max(o.bindT, c.bind); L('⛓ ' + N(1 - i) + 'の念能力は' + c.bind + 'ターン発動できない！', 'sys'); }
    });
  }
  // 情報系（凝・未来予知）と手札操作（念針・道具箱）
  for (let i = 0; i < 2; i++) {
    const p = P[i], o = P[1 - i];
    C[i].forEach(c => {
      if (c.gyo && o.hand.length) { const u = o.hand[Math.floor(rnd(st) * o.hand.length)]; L('👁 凝：相手の手札に「' + cname(o.cardOf[u]) + '」がある', 'peek', { vis: i }); }
      if (c.peekAll) L('👁 未来予知：相手の手札＝' + (o.hand.length ? o.hand.map(u => cname(o.cardOf[u])).join('・') : '（なし）'), 'peek', { vis: i });
    });
  }
  for (let i = 0; i < 2; i++) {
    const p = P[i], o = P[1 - i];
    C[i].forEach(c => {
      if (c.discard) for (let k = 0; k < c.discard && o.hand.length; k++) { const x = Math.floor(rnd(st) * o.hand.length); const u = o.hand.splice(x, 1)[0]; o.discard.push(u); L('📌 念針：' + N(1 - i) + 'の手札「' + cname(o.cardOf[u]) + '」が捨てられた', 'sys'); }
      if (c.draw) { const n = drawCards(st, p, c.draw); L(N(i) + 'は道具箱でカードを' + n + '枚引いた', 'sys'); }
    });
  }
  for (let i = 0; i < 2; i++) if (sup[i].heal) { const b = P[i].hp; P[i].hp = Math.min(CFG.HP, P[i].hp + sup[i].heal); if (P[i].hp > b) L('✚ ' + N(i) + 'のHP+' + (P[i].hp - b), 'heal'); }

  // 3) 防御フェーズ
  const block = [0, 0], evade = [false, false], counter = [0, 0], persistNext = [0, 0];
  for (let i = 0; i < 2; i++) {
    const defs = C[i].filter(c => c.type === 'def');
    if (sup[1 - i].nullDef && defs.length) { L('🎎 傀儡：' + N(i) + 'の防御カード（' + defs.map(c => c.name).join('・') + '）が無効化された', 'sys'); }
    defs.forEach(c => {
      if (sup[1 - i].nullDef) return;
      block[i] += c.block || 0; if (c.evade) evade[i] = true; if (c.counter) counter[i] += c.counter; if (c.persist) persistNext[i] += c.persist;
    });
    block[i] += P[i].persistBlock;
  }

  // 4) 攻撃フェーズ
  const dmg = [0, 0], hit = [false, false];
  for (let i = 0; i < 2; i++) {
    const j = 1 - i;
    let atks = C[i].filter(c => c.type === 'atk').map(c => ({ c, v: atkValue(c, P[i], P[j]) }));
    if (!atks.length) continue;
    if (evade[j]) {
      const big = atks.reduce((a, b) => (b.v > a.v ? b : a));
      atks = atks.filter(x => x !== big);
      L('💨 ' + N(j) + 'は瞬間移動で「' + big.c.name + '」を回避', 'sys');
    }
    let unb = 0, blk = 0, pierce = 0;
    atks.forEach(x => { if (x.c.pierceAll) unb += x.v; else { blk += x.v; pierce += x.c.pierce || 0; } });
    if (atks.length) blk += sup[i].ren;
    const effBlock = Math.max(0, block[j] - pierce);
    let raw = unb + Math.max(0, blk - effBlock);
    if (sup[j].zetsu && atks.length) raw += CFG.ZETSU_DMG;
    const m = P[i].mult; raw *= m;
    const nul = P[j].nullT > 0;
    const d = nul ? 0 : raw;
    dmg[j] += d; if (d > 0) hit[i] = true;
    L('⚔ ' + N(i) + 'の攻撃' + (unb + blk) + (pierce ? '（貫通' + pierce + '）' : '') + ' vs ' + N(j) + 'の防御' + block[j] +
      (sup[j].zetsu ? '（絶で+' + CFG.ZETSU_DMG + '）' : '') + (m > 1 ? ' ×' + m : '') + (nul && raw > 0 ? '（ダメージ無効！）' : '') + ' → ' + d + 'ダメージ', 'dmg');
    if (d > 0) C[i].forEach(c => {
      if (c.auraHit) { P[j].auraNext -= c.auraHit; L(N(j) + 'の次ターンのオーラ−' + c.auraHit + '（' + c.name + '）', 'sys'); }
      if (c.discardHit && P[j].hand.length) { const x = Math.floor(rnd(st) * P[j].hand.length); const u = P[j].hand.splice(x, 1)[0]; P[j].discard.push(u); L('🧵 操り糸：' + N(j) + 'の手札「' + cname(P[j].cardOf[u]) + '」が捨てられた', 'sys'); }
    });
  }
  // 流の反撃
  for (let j = 0; j < 2; j++) {
    const i = 1 - j;
    if (counter[j] && C[i].some(c => c.type === 'atk') && dmg[j] === 0) {
      const d = P[i].nullT > 0 ? 0 : counter[j];
      dmg[i] += d; L('🌀 ' + N(j) + 'の流：受け流して反撃' + d, 'dmg');
    }
  }
  for (let i = 0; i < 2; i++) {
    P[i].hp -= dmg[i]; P[1 - i].dealt += dmg[i];
    P[i].mult = 1; if (P[i].nullT > 0) P[i].nullT--;
    if (P[i].noAtkT > 0) P[i].noAtkT--;
    P[i].persistBlock = persistNext[i];
  }
  L('HP：' + N(0) + ' ' + Math.max(0, P[0].hp) + ' ／ ' + N(1) + ' ' + Math.max(0, P[1].hp), 'hp');

  // 記録
  for (let i = 0; i < 2; i++) {
    const cnt = {}; C[i].forEach(c => { if (c.sys) cnt[c.sys] = (cnt[c.sys] || 0) + 1; });
    P[i].hist.push({
      turn: t, atk: C[i].filter(c => c.type === 'atk').length, def: C[i].filter(c => c.type === 'def').length,
      ken: P[i].input.ids.includes('ken'), maxSys: Math.max(0, ...Object.values(cnt)), auraLeft: P[i].aura - P[i].input.cost,
      taken: dmg[i], atkSum: C[i].reduce((s, c) => s + (c.atk || c.atkLo || 0), 0), blockSum: block[i],
    });
  }
  // 手札から出したカードを捨て札へ
  [0, 1].forEach(i => { P[i].discard.push(...P[i].played); P[i].played = []; });

  if (koResult(st, 'HPが0になった。')) return;

  // 5) 念能力の発動判定
  const trig = [];
  for (let i = 0; i < 2; i++) {
    const p = P[i], o = P[1 - i];
    if (!p.ability || p.sealed) continue;
    const hcur = p.hist[p.hist.length - 1], hprev = p.hist[p.hist.length - 2], ho = o.hist[o.hist.length - 1];
    const ctx = { turn: t, me: p, opp: o, h: hcur, hprev, ho };
    const cdWas = p.cd; if (p.cd > 0) p.cd--;
    if (p.bindT > 0) { p.bindT--; continue; }
    if (p.ability.vow === 'once' && p.used >= 1) continue;
    const condOk = byId(CONDS, p.ability.cond).test(ctx);
    if (sup[i].force || (cdWas === 0 && condOk)) {
      trig.push({ i, forced: !!sup[i].force && !(cdWas === 0 && condOk),
                  cands: CONDS.filter(c => c.test(ctx)).map(c => c.id) });
    }
  }
  trig.forEach(({ i, forced, cands }) => {
    const p = P[i], o = P[1 - i], a = p.ability, e = byId(EFFECTS, a.eff);
    const boost = !!(p.claim && p.claim.cond === a.cond && p.claim.eff === a.eff);
    o.obs.push({ turn: t, eff: a.eff, cands: forced ? CONDS.map(c => c.id) : cands });
    p.cd = CFG.COOLDOWN; p.used++; p.nameRevealed = true;
    L('⚡【能力発動】' + p.name + 'の「' + a.name + '」！ 効果：' + e.label + (forced ? '（運命の糸）' : ''), 'trigger', {
      by: i, tag: 'trigger', textSelf: '⚡【能力発動】あなたの「' + a.name + '」が発動！ 効果：' + e.label + (forced ? '（運命の糸）' : '') });
    if (boost) L('✨ 説明どおりの能力だった！効果が強化された。', 'boost', { vis: i });
    switch (a.eff) {
      case 'peek':
        p.knows.cond = true; if (boost) { p.knows.eff = true; p.knows.sys = true; }
        L('👁 相手の発動条件は『' + byId(CONDS, o.ability.cond).label + '』' + (boost ? '、効果は『' + byId(EFFECTS, o.ability.eff).label + '』、系統は' + SYSTEMS[SYS_IDX[o.deckSys]].label : ''), 'peek', { vis: i });
        break;
      case 'heal': { const b = p.hp; p.hp = Math.min(CFG.HP, p.hp + (boost ? CFG.HEAL.boost : CFG.HEAL.base)); L('✚ ' + p.name + 'のHP+' + (p.hp - b), 'heal'); break; }
      case 'nulldmg': p.nullT = boost ? CFG.NULLDMG.boost : CFG.NULLDMG.base; break;
      case 'drain': o.drainT = boost ? CFG.DRAIN.boost : CFG.DRAIN.base; break;
      case 'charge': { const n = drawCards(st, p, boost ? CFG.CHARGE.bdraw : CFG.CHARGE.draw); p.auraNext += boost ? CFG.CHARGE.baura : CFG.CHARGE.aura; L(p.name + 'はカードを' + n + '枚引いた', 'sys'); break; }
      case 'double': p.mult = boost ? CFG.DOUBLE.boost : CFG.DOUBLE.base; break;
      case 'control': o.noAtkT = boost ? CFG.CONTROL.boost : CFG.CONTROL.base; break;
      case 'kill': o.hp = 0; break;
    }
  });
  if (trig.length && koResult(st, '即死の能力が決まった。')) return;

  // 6) ターン上限
  if (t >= CFG.MAX_TURNS) {
    let w = P[0].hp === P[1].hp ? (P[0].dealt === P[1].dealt ? -1 : (P[0].dealt > P[1].dealt ? 0 : 1)) : (P[0].hp > P[1].hp ? 0 : 1);
    return setResult(st, w, 'ターン上限（' + CFG.MAX_TURNS + '）。HPが多い方（同じなら与えたダメージが多い方）の勝ち。');
  }
  st.turn = t + 1;
  beginTurn(st);
}

/* ================= 再戦 ================= */
function requestRematch(st, i) {
  if (st.phase !== 'over') return false;
  st.rematch[i] = true;
  if (st.rematch[0] && st.rematch[1]) {
    const ng = newGame([st.players[0].name, st.players[1].name], (st.seed * 7 + 13) | 0);
    Object.keys(st).forEach(k => delete st[k]);
    Object.assign(st, ng);
    pushLog(st, '再戦！ デッキと能力を選び直そう。', { kind: 'turn' });
    return true;
  }
  return false;
}

/* ================= プレイヤー別ビュー（相手の秘密は含めない） ================= */
function viewFor(st, i) {
  const me = st.players[i], op = st.players[1 - i];
  const rel = w => (w === -1 ? 'draw' : (w === i ? 'you' : 'opp'));
  const cardsOf = (p, us) => us.map(u => ({ uid: u, id: p.cardOf[u] }));
  const lr = st.lastReveal;
  return {
    phase: st.phase, turn: st.turn, maxTurns: CFG.MAX_TURNS,
    result: st.result ? { who: rel(st.result.winner), reason: st.result.reason } : null,
    you: {
      name: me.name, hp: me.hp, aura: me.aura, ready: me.ready, locked: !!me.input,
      deckSys: me.deckSys, deckName: me.deckName, hand: cardsOf(me, me.hand), drawCount: me.draw.length, discardCount: me.discard.length,
      ability: me.ability, sealed: me.sealed, bindT: me.bindT, cd: me.cd, used: me.used, mult: me.mult, nullT: me.nullT, noAtkT: me.noAtkT,
      drainT: me.drainT, persistBlock: me.persistBlock, knows: me.knows, claim: me.claim, failed: me.failed.slice(),
      lastPlay: lr ? lr[i].ids : [],
    },
    opp: {
      name: op.name, hp: op.hp, ready: op.ready, locked: !!op.input, handCount: op.hand.length, drawCount: op.draw.length, discardCount: op.discard.length,
      sealed: op.sealed, bindT: op.bindT, noAtkT: op.noAtkT, nullT: op.nullT, claim: op.claim, persistBlock: op.persistBlock,
      abilityName: op.nameRevealed && op.ability ? op.ability.name : null,
      knownCond: me.knows.cond && op.ability ? op.ability.cond : null,
      knownEff: me.knows.eff && op.ability ? op.ability.eff : null,
      knownSys: me.knows.sys ? op.deckSys : null,
      lastPlay: lr ? lr[1 - i].shown : [],
      shown: op.shown.map(s => ({ turn: s.turn, cards: s.cards.slice() })),
      /* 系統・能力の全体公開は終了後のみ。途中で送ると画像URLからも漏れる */
      deckSys: st.phase === 'over' ? op.deckSys : null,
      ability: st.phase === 'over' ? op.ability : null,
    },
    rematch: { you: st.rematch[i], opp: st.rematch[1 - i] },
    log: st.log.filter(e => e.vis === 'all' || e.vis === i)
      .map(e => ({ id: e.id, kind: e.kind, turn: e.turn, text: (e.by === i && e.textSelf) ? e.textSelf : e.text })),
  };
}

/* ================= CPU ================= */
const CPU_PRE = ['影', '黒', '無', '紅', '虚', '偽', '双', '朧', '幻', '終', '白', '蒼'];
const CPU_SUF = ['縫い', 'の鎖', '明', '蓮', 'の手', '写し', '月', '夜叉', 'の刃', 'の檻', '心眼', 'の鏡'];
const CPU_TAUNTS = {
  start: ['……始めようか。', 'デッキは組んだ。読めるかな？', 'お前の念、見せてもらおう。'],
  cpuHit: ['見破った。終わりだな。', '読み通りだ。', 'その能力、もう使えんぞ。'],
  cpuMiss: ['……外したか。', 'ちっ、まだ読み切れんな。', '今のは挨拶だ。'],
  cpuSealed: ['なっ……見破られた、だと！？', 'やるな。だが勝負はこれからだ。', '……念を封じられたか。'],
  humanMiss: ['ハズレだ。焦っているな？', '的外れもいいところだ。', 'そんな推理で届くと？'],
  cpuTrig: ['能力、発動だ。', '条件は満たされた。なんだと思う？', '今の発動、考えてみるといい。'],
  humanTrig: ['今のが能力か……覚えておこう。', 'ほう、条件を探らせてもらう。', '手の内が一つ見えたな。'],
  win: ['俺の勝ちだ。', '念の深さが違ったな。'],
  lose: ['……見事だ。', '次は負けん。もう一度だ。'],
  idle: ['……ふん。', '嘘をつくのは得意か？', '本当のことを言うとは限らんがな。', 'そろそろ決めようか。', 'そのカード、読めているぞ。'],
};
const ri = (rng, n) => Math.floor(rng() * n);
const pick = (rng, arr) => arr[ri(rng, arr.length)];
const cpuName = rng => pick(rng, CPU_PRE) + pick(rng, CPU_SUF);

function cpuDeck(rng, opt) {
  rng = rng || Math.random; opt = opt || {};
  const lv = opt.level || 0;
  let sys = opt.sys || pick(rng, SYSTEMS).id;
  if (!opt.sys && opt.avoidSys && sys === opt.avoidSys) sys = pick(rng, SYSTEMS.filter(s => s.id !== opt.avoidSys)).id;
  const pure = !!opt.pure;   // 誓約「自系統のみ」用
  if (!pure && rng() < (lv ? 0.35 : 0.25)) { const p = PRESETS.find(x => x.sys === sys); return { name: p.name, sys, cards: Object.assign({}, p.cards) }; }
  const cards = { kanpa: 2, setsumei: 1, ten: 2, ken: 1 + ri(rng, 2) };
  let total = Object.values(cards).reduce((a, b) => a + b, 0);
  const w = c => {
    if (c.type === 'spc') return 0.15;
    if (pure && c.sys && c.sys !== sys) return 0;
    const base = c.sys ? [3, 1.4, 0.25, 0.1][sysDist(sys, c.sys)] : 1.2;
    const eff = lv ? (c.type === 'atk' ? 1.3 : 1) : 1;
    return base * eff;
  };
  let guard = 0;
  while (total < CFG.DECK_SIZE && guard++ < 2000) {
    const tot = CARDS.reduce((s, c) => s + w(c), 0);
    let r = rng() * tot, c = CARDS[0];
    for (const x of CARDS) { r -= w(x); if (r <= 0) { c = x; break; } }
    if ((cards[c.id] || 0) >= cardMax(c)) continue;
    cards[c.id] = (cards[c.id] || 0) + 1; total++;
  }
  // 攻撃カードが少なすぎるデッキを避ける
  const atkN = Object.keys(cards).filter(id => CARD[id].type === 'atk').reduce((s, id) => s + cards[id], 0);
  if (atkN < 6 && (opt._try || 0) < 20) return cpuDeck(rng, Object.assign({}, opt, { sys, _try: (opt._try || 0) + 1 }));
  return { name: SYSTEMS[SYS_IDX[sys]].short + 'デッキ', sys, cards };
}

function cpuBuild(rng, opt) {
  rng = rng || Math.random; opt = opt || {};
  const lv = opt.level || 0, av = opt.avoid;
  for (let k = 0; k < 2000; k++) {
    const ab = { name: cpuName(rng), cond: pick(rng, CONDS).id, eff: pick(rng, EFFECTS).id, vow: rng() < 0.5 ? pick(rng, VOWS).id : null };
    if (ab.eff === 'kill' && rng() < 0.6) continue;
    if (lv && ab.vow === 'kaijo' && rng() < 0.6) continue;
    if (ab.cond === 'ken2' && rng() < 0.5) continue;
    if (av && ab.eff === av.eff && ab.cond === av.cond) continue;
    if (av && ab.eff === av.eff && rng() < 0.7) continue;
    if (evalBuild(ab).ok) return ab;
  }
  return { name: '名もなき能力', cond: 'turn3', eff: 'heal', vow: null };
}

function cpuInfer(me) {
  if (!me.obs.length) return null;
  let set = null;
  me.obs.forEach(o => { set = set ? set.filter(c => o.cands.includes(c)) : o.cands.slice(); });
  if (!set || !set.length) set = Array.from(new Set(me.obs.flatMap(o => o.cands)));
  return { conds: set, eff: me.obs[me.obs.length - 1].eff };
}
const condWeight = id => 1 + 1.5 * byId(CONDS, id).pts;
function cpuGuess(st, i, rng, lv) {
  const me = st.players[i], op = st.players[1 - i];
  if (op.sealed) return null;
  const failed = new Set(me.failed); const ok = (c, e) => !failed.has(c + '|' + e);
  if (me.knows.cond && me.knows.eff && rng() < 0.95) return { g: { cond: op.ability.cond, eff: op.ability.eff }, p: 1 };
  const inf = cpuInfer(me);
  if (inf) {
    let conds = me.knows.cond ? [op.ability.cond] : inf.conds;
    conds = conds.filter(c => ok(c, inf.eff));
    if (conds.length) {
      if (rng() < (lv ? 0.9 : (conds.length <= 3 ? 0.65 : 0.3))) {
        let c;
        if (lv) { const mx = Math.max(...conds.map(condWeight)); c = pick(rng, conds.filter(x => condWeight(x) === mx)); }
        else { const tot = conds.reduce((s, x) => s + condWeight(x), 0); let r = rng() * tot; c = conds[0]; for (const x of conds) { r -= condWeight(x); if (r <= 0) { c = x; break; } } }
        return { g: { cond: c, eff: inf.eff }, p: 1 / conds.length };
      }
      return null;
    }
  }
  if (op.claim && ok(op.claim.cond, op.claim.eff) && (!inf || (inf.eff === op.claim.eff && inf.conds.includes(op.claim.cond))) && rng() < (lv ? 0.45 : 0.35))
    return { g: { cond: op.claim.cond, eff: op.claim.eff }, p: 0.4 };
  if (rng() < (lv ? 0.08 : 0.06)) {
    for (let k = 0; k < 40; k++) { const c = me.knows.cond ? op.ability.cond : pick(rng, CONDS).id, e = pick(rng, EFFECTS).id; if (ok(c, e)) return { g: { cond: c, eff: e }, p: 0.05 }; }
  }
  return null;
}
function cpuBluff(me, rng, avoid) {
  const ab = me.ability;
  for (let k = 0; k < 40; k++) {
    const r = rng();
    const c = r < 0.5 ? pick(rng, CONDS).id : (r < 0.75 ? ab.cond : pick(rng, CONDS).id);
    const e = r < 0.5 ? ab.eff : pick(rng, EFFECTS).id;
    if (c === ab.cond && e === ab.eff) continue;
    if (avoid && avoid.cond === c && avoid.eff === e) continue;
    return { cond: c, eff: e };
  }
  return { cond: pick(rng, CONDS).id, eff: pick(rng, EFFECTS).id };
}
function cpuClaim(st, me, rng, lv) {
  const claim = me.claim, truthful = claim && claim.cond === me.ability.cond && claim.eff === me.ability.eff;
  const ready = me.cd === 0 && !me.sealed;
  let p, wantTrue;
  if (me.sealed) return null;
  if (!claim) { p = 0.7; wantTrue = rng() < 0.45; }
  else if (!truthful) { p = ready ? (lv ? 0.5 : 0.35) : 0.15; wantTrue = rng() < (ready ? 0.6 : 0.4); }
  else { p = 0.15; wantTrue = false; }
  if (rng() >= p) return null;
  return wantTrue ? { cond: me.ability.cond, eff: me.ability.eff } : cpuBluff(me, rng, claim);
}

function cpuAct(st, i, rng, level) {
  rng = rng || Math.random; const lv = level || 0;
  const me = st.players[i], op = st.players[1 - i];
  const hand = me.hand.map(u => ({ u, c: CARD[me.cardOf[u]] }));
  const gq = hand.some(x => x.c.kanpa) ? cpuGuess(st, i, rng, lv) : null;
  const cl = hand.some(x => x.c.setsumei) ? cpuClaim(st, me, rng, lv) : null;
  const avg = (arr, k, d) => arr.length ? arr.slice(-3).reduce((s, h) => s + h[k], 0) / Math.min(3, arr.length) : d;
  const predAtk = avg(op.hist, 'atkSum', 5), predBlk = avg(op.hist, 'blockSum', 3);
  const ab = me.ability, prevKen = me.hist.length && me.hist[me.hist.length - 1].ken;
  const ready = ab && !me.sealed && me.cd === 0 && me.bindT === 0 && !(ab.vow === 'once' && me.used);
  let best = null, bestScore = -1e9;
  const n = hand.length, lim = 1 << n;
  for (let mask = 0; mask < lim; mask++) {
    const sel = []; for (let k = 0; k < n; k++) if (mask & (1 << k)) sel.push(hand[k]);
    if (sel.length > CFG.MAX_PLAY) continue;
    const ids = sel.map(x => x.c.id);
    const cp = canPlay(me, ids); if (!cp.ok) continue;
    if (ids.some(id => vowBlocks(me, id))) continue;
    if (ab.vow === 'onedef' && cp.def > 1) continue;
    if (ids.includes('kanpa') && !gq) continue;
    if (ids.includes('setsumei') && !cl) continue;
    // 評価
    const cs = sel.map(x => x.c);
    const atks = cs.filter(c => c.type === 'atk');
    let unb = 0, blk = 0, pierce = 0;
    atks.forEach(c => { const v = atkValue(c, me, op); if (c.pierceAll) unb += v; else { blk += v; pierce += c.pierce || 0; } });
    if (atks.length) blk += cs.reduce((s, c) => s + (c.ren || 0), 0);
    let dmgEst = (unb + Math.max(0, blk - Math.max(0, predBlk - pierce)) + 0.25 * blk) * me.mult;
    if (op.nullT > 0) dmgEst = 0;
    if (op.hp <= dmgEst) dmgEst += 6;   // とどめを狙う
    const blockSum = cs.reduce((s, c) => s + (c.block || 0), 0) + me.persistBlock;
    let val = dmgEst * 1.1 + Math.min(blockSum, predAtk) * (me.hp < 12 ? 1.1 : 0.8);
    cs.forEach(c => {
      if (c.evade) val += predAtk * 0.45;
      if (c.heal) val += Math.min(c.heal, CFG.HP - me.hp) * 0.7;
      if (c.draw) val += c.draw * 1.0;
      if (c.gyo) val += 0.6; if (c.peekAll) val += 0.8; if (c.hide) val += 0.4; if (c.disguise) val += 0.4;
      if (c.discard) val += 1.3; if (c.handDown) val += 1.6; if (c.auraUp) val += 0.6; if (c.nullDef) val += Math.min(predBlk, 8) * 0.6;
      if (c.zetsu) val += 1.6 - (predAtk > 2 ? 2.2 : 0);
      if (c.force) val += ready || (ab && !me.sealed && me.bindT === 0) ? 3.5 : -2;
      if (c.bind) val += op.sealed ? 0 : 2.5;
      if (c.auraHit || c.discardHit) val += 0.8;
      if (c.counter) val += predAtk > 0 ? 0.8 : 0;
      if (c.kanpa) val += gq.p * 9 - 0.8;
      if (c.setsumei) val += 0.6;
    });
    // 自分の条件を満たす出し方にボーナス
    if (ready) {
      const cnt = {}; cs.forEach(c => { if (c.sys) cnt[c.sys] = (cnt[c.sys] || 0) + 1; });
      const okc = { noatk: atks.length === 0, ken2: prevKen && ids.includes('ken'), samesys3: Math.max(0, ...Object.values(cnt)) >= 3, allin: cp.cost === me.aura }[ab.cond];
      if (okc) val += lv ? 3.5 : 2.2;
    }
    val -= (me.aura - cp.cost) * 0.05;
    val += (rng() - 0.5) * (lv ? 1.2 : 4);
    if (val > bestScore) { bestScore = val; best = sel; }
  }
  const play = (best || []).map(x => x.u);
  const ids = (best || []).map(x => x.c.id);
  return { play, guess: ids.includes('kanpa') ? gq.g : null, claim: ids.includes('setsumei') ? cl : null };
}

const api = { CFG, SYSTEMS, SYS_IDX, CARDS, CARD, TYPE_LABEL, PRESETS, CONDS, EFFECTS, VOWS, byId, sysDist, sysMod, cardCost, cardMax,
  evalDeck, evalBuild, newGame, setBuild, submit, canPlay, vowBlocks, viewFor, requestRematch,
  cpuDeck, cpuBuild, cpuAct, cpuName, CPU_TAUNTS };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NenEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
// ENGINE-END
