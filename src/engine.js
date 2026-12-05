// ENGINE-START
(function (root) {
'use strict';

/* ================= 設定（数値はここで調整） ================= */
const CFG = {
  HP: 30,              // 初期HP
  AURA: 10,            // 毎ターン振り分けるオーラ（初期上限）
  AURA_MIN: 3,         // オーラ上限の下限（上限ダウン効果でもここまで）
  BASE_POINTS: 3,      // 能力作成の基本ポイント
  COOLDOWN: 2,         // 発動後のクールダウン（ターン数）
  GUESS_PENALTY: 2,    // 看破を外した次ターンのオーラ減少
  MAX_TURNS: 20,       // このターン数を終えたらHPが多い方の勝ち
  LOWHP_RATIO: 0.5,    // 「HPが半分以下」の閾値
  BIGATK: 7,           // 「相手の攻撃が7以上」の閾値
  VOW_DEF_MAX: 3,      // 誓約「防御は最大3まで」
  NAME_MAX: 12,        // 能力名の最大文字数
  // 効果の大きさ（base=通常 / boost=説明が真実のときの強化値）
  TRIPLE:  { base: 3, boost: 5 },   // 次の攻撃ダメージ倍率
  CONTROL: { base: 1, boost: 2 },   // 相手の配分を決められるターン数
  CAP:     { base: 3, boost: 6 },   // 相手のオーラ上限ダウン量
  NULLDMG: { base: 1, boost: 2 },   // 受けるダメージ0のターン数
};

/* ================= カード定義 ================= */
// 発動条件：厳しいほどポイントをもらえる。test(ctx) はターン終了時（ダメージ適用後）に判定。
const CONDS = [
  { id: 'turn3',  label: '3ターン目以降',               pts: 0, desc: 'ターン3の終了時から条件成立（ほぼ常に満たす）。',
    test: c => c.turn >= 3 },
  { id: 'bigatk', label: '相手の攻撃が7以上',           pts: 1, desc: 'そのターン、相手の攻撃配分が7以上だった。',
    test: c => c.opp.last.attack >= CFG.BIGATK },
  { id: 'lowhp',  label: '自分のHPが半分以下',          pts: 1, desc: 'ターン終了時の自分のHPが15以下。',
    test: c => c.me.hp <= CFG.HP * CFG.LOWHP_RATIO },
  { id: 'same',   label: '相手が2ターン連続で同じ配分をした', pts: 2, desc: '相手の（攻撃/防御）配分が前のターンと全く同じだった。',
    test: c => { const h = c.opp.history; return h.length >= 2 && h[h.length - 1] === h[h.length - 2]; } },
  { id: 'miss',   label: '相手が看破を外した',          pts: 2, desc: 'そのターン、相手の看破が外れた。',
    test: c => c.opp.missedNow },
  { id: 'zero',   label: '自分が攻撃0のターンを過ごした', pts: 3, desc: 'そのターン、自分の攻撃配分が0（全振り防御）だった。',
    test: c => c.me.last.attack === 0 },
];

// 効果：ポイントを消費する。boostDesc は「能力の説明」が完全に真実だったときの強化内容。
const EFFECTS = [
  { id: 'peek',    label: '相手の発動条件を知る',          cost: 2, needVow: false,
    desc: '発動時、相手の発動条件を知る。', boostDesc: '強化：発動条件に加えて効果まで判明する。' },
  { id: 'nulldmg', label: '受けるダメージ0（1回）',        cost: 2, needVow: false,
    desc: '次の1ターン、自分が受けるダメージが0になる。', boostDesc: '強化：次の2ターン有効。' },
  { id: 'triple',  label: '次の攻撃ダメージ3倍',           cost: 3, needVow: false,
    desc: '次のターン、自分が与えるダメージが3倍になる。', boostDesc: '強化：5倍になる。' },
  { id: 'cap',     label: '相手のオーラ上限−3（永続）',    cost: 5, needVow: false,
    desc: '相手のオーラ上限が永続的に3下がる（下限3）。', boostDesc: '強化：6下がる。' },
  { id: 'control', label: '相手の次ターンの配分を自分が決める', cost: 3, needVow: false,
    desc: '次のターン、相手の攻撃/防御の配分を自分が決める。', boostDesc: '強化：次の2ターン決められる。' },
  { id: 'kill',    label: '即死（誓約必須）',               cost: 9, needVow: true,
    desc: '発動した瞬間、相手のHPが0になる。誓約が必須。', boostDesc: '強化なし（すでに最大）。' },
];

// 誓約：大量のポイント。破る＝即敗北。
const VOWS = [
  { id: 'kaijo', label: '能力を看破されたら敗北',  pts: 4, desc: '相手に看破（条件と効果の両方）を当てられた瞬間、即敗北する。' },
  { id: 'def3',  label: '防御に振れるのは最大3まで', pts: 3, desc: '防御配分が4以上になる配分をした瞬間、即敗北する（UIは自動で制限）。' },
  { id: 'once',  label: '能力発動は1回限り',        pts: 2, desc: '能力はゲーム中1回しか発動できない。' },
];

const byId = (arr, id) => arr.find(x => x.id === id) || null;

/* ================= ユーティリティ ================= */
const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(v)));
const isInt = v => typeof v === 'number' && Number.isInteger(v);
const cleanName = s => String(s == null ? '' : s).replace(/[\r\n\t]/g, ' ').trim().slice(0, CFG.NAME_MAX);

function newPlayer(name) {
  return {
    name, hp: CFG.HP, cap: CFG.AURA, pen: 0,
    ability: null, sealed: false, cd: 0, used: 0,
    mult: 1, nullT: 0, ctrl: 0,
    knows: { cond: false, eff: false },
    claim: null, explained: false,
    history: [], last: { attack: -1, defense: -1 }, missedNow: false,
    failed: [], nameRevealed: false, input: null,
    obs: [],            // 相手の発動を観測した記録（CPUの推理用。ビューには出さない）
  };
}

function newGame(names) {
  const n0 = cleanName(names[0]) || 'プレイヤー1';
  let n1 = cleanName(names[1]) || 'プレイヤー2';
  if (n1 === n0) n1 = (n1.slice(0, CFG.NAME_MAX - 3) + '(2)');
  return { phase: 'build', turn: 1, players: [newPlayer(n0), newPlayer(n1)], log: [], logSeq: 0,
           result: null, rematch: [false, false] };
}

function pushLog(st, text, o) {
  o = o || {};
  st.log.push({ id: ++st.logSeq, kind: o.kind || 'sys', vis: o.vis == null ? 'all' : o.vis,
                text, textSelf: o.textSelf, by: o.by, tag: o.tag, turn: st.turn });
}

const avail = p => Math.max(1, p.cap - p.pen);

/* ================= 能力作成 ================= */
function evalBuild(a) {
  const errors = [];
  const c = a && byId(CONDS, a.cond), e = a && byId(EFFECTS, a.eff), v = a && a.vow ? byId(VOWS, a.vow) : null;
  if (!c) errors.push('発動条件を選んでください');
  if (!e) errors.push('効果を選んでください');
  if (a && a.vow && !v) errors.push('誓約が不正です');
  const total = CFG.BASE_POINTS + (c ? c.pts : 0) + (v ? v.pts : 0);
  const cost = e ? e.cost : 0;
  if (e && e.needVow && !v) errors.push('「' + e.label + '」は誓約が必須です');
  if (e && total < cost) errors.push('ポイントが足りません（' + total + ' / 必要' + cost + '）');
  return { ok: errors.length === 0, errors, total, cost, remain: total - cost };
}

function setBuild(st, i, ab) {
  if (st.phase !== 'build') return { ok: false, error: '今は能力を作れません' };
  const p = st.players[i];
  if (p.ability) return { ok: false, error: 'すでに能力を確定しています' };
  const ev = evalBuild(ab);
  if (!ev.ok) return { ok: false, error: ev.errors[0] };
  p.ability = { name: cleanName(ab.name) || '名もなき能力', cond: ab.cond, eff: ab.eff, vow: ab.vow || null };
  if (st.players[0].ability && st.players[1].ability) {
    st.phase = 'battle'; st.turn = 1;
    pushLog(st, '両者の能力が完成した。念バトル開始！ （HP' + CFG.HP + ' / オーラ' + CFG.AURA + '）', { kind: 'turn', tag: 'start' });
  }
  return { ok: true };
}

/* ================= バトル入力 ================= */
function explain(st, i, cond, eff) {
  if (st.phase !== 'battle') return { ok: false, error: '今は説明できません' };
  const p = st.players[i];
  if (p.input) return { ok: false, error: '配分確定後は説明できません' };
  if (p.explained) return { ok: false, error: '能力の説明は1ターンに1回です' };
  const c = byId(CONDS, cond), e = byId(EFFECTS, eff);
  if (!c || !e) return { ok: false, error: '説明の内容が不正です' };
  p.claim = { cond, eff }; p.explained = true;
  pushLog(st, '【能力説明】' + p.name + '：「発動条件は『' + c.label + '』、効果は『' + e.label + '』だ」', {
    kind: 'explain', by: i,
    textSelf: '【能力説明】あなたは相手に説明した：「発動条件は『' + c.label + '』、効果は『' + e.label + '』」（真偽は相手に伝わらない）' });
  return { ok: true };
}

function submit(st, i, m) {
  if (st.phase !== 'battle') return { ok: false, error: '今はバトル中ではありません' };
  const me = st.players[i], op = st.players[1 - i];
  if (me.input) return { ok: false, error: 'すでに確定しています' };
  m = m || {};
  const controlled = op.ctrl > 0, controlling = me.ctrl > 0;
  let attack = null, forced = null, guess = null;
  if (!controlled) {
    if (!isInt(m.attack) || m.attack < 0 || m.attack > avail(me)) return { ok: false, error: '攻撃配分が不正です' };
    attack = m.attack;
  }
  if (controlling) {
    if (!isInt(m.forced) || m.forced < 0 || m.forced > avail(op)) return { ok: false, error: '相手の配分が不正です' };
    forced = m.forced;
  }
  if (m.guess) {
    if (!byId(CONDS, m.guess.cond) || !byId(EFFECTS, m.guess.eff)) return { ok: false, error: '看破の内容が不正です' };
    if (!op.sealed) guess = { cond: m.guess.cond, eff: m.guess.eff };
  }
  me.input = { attack, forced, guess };
  if (st.players[0].input && st.players[1].input) resolveTurn(st);
  return { ok: true };
}

/* ================= ターン解決 ================= */
function setResult(st, winner, reason) {
  st.phase = 'over'; st.result = { winner, reason };
  const P = st.players;
  pushLog(st, winner === -1 ? '【引き分け】' + reason : '【決着】' + P[winner].name + 'の勝利！ ' + reason, { kind: 'result' });
  P.forEach(p => {
    const a = p.ability; if (!a) return;
    const v = a.vow ? byId(VOWS, a.vow).label : 'なし';
    pushLog(st, '【能力公開】' + p.name + '「' + a.name + '」 条件＝' + byId(CONDS, a.cond).label + ' / 効果＝' + byId(EFFECTS, a.eff).label + ' / 誓約＝' + v, { kind: 'reveal' });
  });
}

function resolveTurn(st) {
  const P = st.players, t = st.turn;
  const L = (text, kind, o) => pushLog(st, text, Object.assign({ kind: kind || 'sys' }, o || {}));
  const N = i => P[i].name;
  L('━━━━ ターン' + t + ' ━━━━', 'turn');

  const usedCtrl = [P[0].ctrl > 0, P[1].ctrl > 0];

  // 1. 配分の確定（支配されている場合は相手が決めた値）
  const sp = [0, 1].map(i => {
    const av = avail(P[i]);
    const controlled = usedCtrl[1 - i];
    let a = controlled ? P[1 - i].input.forced : P[i].input.attack;
    a = clampInt(a, 0, av);
    let broke = false;
    if (P[i].ability && P[i].ability.vow === 'def3' && av - a > CFG.VOW_DEF_MAX) {
      if (controlled) a = av - CFG.VOW_DEF_MAX; else broke = true;
    }
    return { attack: a, defense: av - a, avail: av, controlled, broke };
  });
  P[0].pen = 0; P[1].pen = 0;
  [0, 1].forEach(i => L(N(i) + '：攻撃 ' + sp[i].attack + ' / 防御 ' + sp[i].defense + '（オーラ' + sp[i].avail + '）' + (sp[i].controlled ? '　※相手に配分を決められた' : ''), 'split'));

  // 誓約違反
  if (sp[0].broke || sp[1].broke) {
    [0, 1].forEach(i => { if (sp[i].broke) L('⚠ ' + N(i) + 'は誓約「' + byId(VOWS, 'def3').label + '」を破った！', 'vow'); });
    const w = sp[0].broke && sp[1].broke ? -1 : (sp[0].broke ? 1 : 0);
    return setResult(st, w, '誓約違反。');
  }

  // 2. 看破（同時判定）
  const missed = [false, false], seal = [false, false];
  for (let i = 0; i < 2; i++) {
    const g = P[i].input.guess, o = P[1 - i];
    if (!g || o.sealed || !o.ability) continue;
    const gc = byId(CONDS, g.cond).label, ge = byId(EFFECTS, g.eff).label;
    if (g.cond === o.ability.cond && g.eff === o.ability.eff) {
      seal[1 - i] = true;
      L('🔍【看破・的中】' + N(i) + '：「条件『' + gc + '』×効果『' + ge + '』」 → 見破られた！', 'guess', { by: i, tag: 'guessHit' });
    } else {
      missed[i] = true; P[i].pen = CFG.GUESS_PENALTY; P[i].failed.push(g.cond + '|' + g.eff);
      L('🔍【看破・外れ】' + N(i) + '：「条件『' + gc + '』×効果『' + ge + '』」 → ハズレ。次ターンのオーラ−' + CFG.GUESS_PENALTY, 'guess', { by: i, tag: 'guessMiss' });
    }
  }
  P[0].missedNow = missed[0]; P[1].missedNow = missed[1];
  const lost = [false, false];
  for (let i = 0; i < 2; i++) {
    if (!seal[i]) continue;
    P[i].sealed = true; P[i].mult = 1; P[i].nullT = 0; P[i].ctrl = 0; P[i].nameRevealed = true;
    L('🔒 ' + N(i) + 'の能力「' + P[i].ability.name + '」は封印された！（発動待ちの効果も消滅）', 'seal', { by: i, tag: 'sealed' });
    if (P[i].ability.vow === 'kaijo') {
      lost[i] = true;
      L('⚠ ' + N(i) + 'は誓約「' + byId(VOWS, 'kaijo').label + '」を破った！', 'vow');
    }
  }
  if (lost[0] || lost[1]) return setResult(st, lost[0] && lost[1] ? -1 : (lost[0] ? 1 : 0), '誓約違反（看破された）。');

  // 3. ダメージ（同時）
  const dmg = [0, 0];
  for (let i = 0; i < 2; i++) {
    const j = 1 - i;
    const raw = Math.max(0, sp[i].attack - sp[j].defense);
    const m = P[i].mult, nul = P[j].nullT > 0;
    let d = raw * m; if (nul) d = 0;
    dmg[j] = d;
    L(N(i) + 'の攻撃' + sp[i].attack + ' − ' + N(j) + 'の防御' + sp[j].defense + ' ＝ ' + raw + (m > 1 ? ' ×' + m : '') +
      (nul && raw * m > 0 ? '（ダメージ無効！）' : '') + ' → ' + N(j) + 'に ' + d + ' ダメージ', 'dmg');
  }
  for (let i = 0; i < 2; i++) {
    P[i].hp -= dmg[i];
    P[i].mult = 1;                       // 倍率は次の攻撃ターンで消費
    if (P[i].nullT > 0) P[i].nullT--;
  }
  L('HP：' + N(0) + ' ' + Math.max(0, P[0].hp) + ' ／ ' + N(1) + ' ' + Math.max(0, P[1].hp), 'hp');
  [0, 1].forEach(i => { if (usedCtrl[i] && P[i].ctrl > 0) P[i].ctrl--; });

  // 履歴更新
  for (let i = 0; i < 2; i++) {
    P[i].last = { attack: sp[i].attack, defense: sp[i].defense };
    P[i].history.push(sp[i].attack + '/' + sp[i].defense);
    P[i].input = null; P[i].explained = false;
  }

  if (P[0].hp <= 0 || P[1].hp <= 0) {
    const w = P[0].hp <= 0 && P[1].hp <= 0 ? -1 : (P[0].hp <= 0 ? 1 : 0);
    return setResult(st, w, w === -1 ? '相打ち（同時KO）。' : 'HPが0になった。');
  }

  // 4. 発動判定（ターン終了時）
  const trig = [];
  for (let i = 0; i < 2; i++) {
    const p = P[i];
    if (!p.ability || p.sealed) continue;
    if (p.cd > 0) { p.cd--; continue; }
    if (p.ability.vow === 'once' && p.used >= 1) continue;
    if (byId(CONDS, p.ability.cond).test({ turn: t, me: p, opp: P[1 - i] })) trig.push(i);
  }
  trig.forEach(i => {
    const p = P[i], o = P[1 - i], a = p.ability, e = byId(EFFECTS, a.eff);
    const boost = !!(p.claim && p.claim.cond === a.cond && p.claim.eff === a.eff);
    // 観測者(相手)が公開情報だけから推理できる「その瞬間に成立していた条件」の候補を記録
    o.obs.push({ turn: t, eff: a.eff, cands: CONDS.filter(c => c.test({ turn: t, me: p, opp: o })).map(c => c.id) });
    p.cd = CFG.COOLDOWN; p.used++; p.nameRevealed = true;
    L('⚡【能力発動】' + p.name + 'の「' + a.name + '」！ 効果：' + e.label, 'trigger', {
      by: i, tag: 'trigger', textSelf: '⚡【能力発動】あなたの「' + a.name + '」が発動！ 効果：' + e.label + '（条件：' + byId(CONDS, a.cond).label + '）' });
    if (boost) L('✨ 説明どおりの能力だった！効果が強化された。', 'boost', { vis: i });
    switch (a.eff) {
      case 'peek':
        p.knows.cond = true; if (boost) p.knows.eff = true;
        L('👁 相手の発動条件は『' + byId(CONDS, o.ability.cond).label + '』' + (boost ? '、効果は『' + byId(EFFECTS, o.ability.eff).label + '』' : '') + ' だと判明した。', 'peek', { vis: i });
        break;
      case 'nulldmg': p.nullT = boost ? CFG.NULLDMG.boost : CFG.NULLDMG.base; break;
      case 'triple':  p.mult = boost ? CFG.TRIPLE.boost : CFG.TRIPLE.base; break;
      case 'cap':
        o.cap = Math.max(CFG.AURA_MIN, o.cap - (boost ? CFG.CAP.boost : CFG.CAP.base));
        L(N(1 - i) + 'のオーラ上限が ' + o.cap + ' になった。', 'sys');
        break;
      case 'control': p.ctrl = boost ? CFG.CONTROL.boost : CFG.CONTROL.base; break;
      case 'kill': o.hp = 0; break;
    }
  });
  if (trig.length && (P[0].hp <= 0 || P[1].hp <= 0)) {
    const w = P[0].hp <= 0 && P[1].hp <= 0 ? -1 : (P[0].hp <= 0 ? 1 : 0);
    return setResult(st, w, w === -1 ? '相打ち（即死の応酬）。' : '即死の能力が決まった。');
  }

  // 5. 次ターンへ／ターン上限
  if (t >= CFG.MAX_TURNS) {
    const w = P[0].hp === P[1].hp ? -1 : (P[0].hp > P[1].hp ? 0 : 1);
    return setResult(st, w, 'ターン上限（' + CFG.MAX_TURNS + '）に到達。HPの多い方が勝ち。');
  }
  st.turn = t + 1;
}

/* ================= 再戦 ================= */
function requestRematch(st, i) {
  if (st.phase !== 'over') return false;
  st.rematch[i] = true;
  if (st.rematch[0] && st.rematch[1]) {
    const ng = newGame([st.players[0].name, st.players[1].name]);
    Object.keys(st).forEach(k => delete st[k]);
    Object.assign(st, ng);
    pushLog(st, '再戦！ 新しい能力を作ろう。', { kind: 'turn' });
    return true;
  }
  return false;
}

/* ================= プレイヤー別ビュー（相手の秘密は含めない） ================= */
function viewFor(st, i) {
  const me = st.players[i], op = st.players[1 - i];
  const rel = w => (w === -1 ? 'draw' : (w === i ? 'you' : 'opp'));
  return {
    phase: st.phase, turn: st.turn, maxTurns: CFG.MAX_TURNS,
    result: st.result ? { who: rel(st.result.winner), reason: st.result.reason } : null,
    you: {
      name: me.name, hp: me.hp, cap: me.cap, pen: me.pen, avail: avail(me), ability: me.ability,
      sealed: me.sealed, cd: me.cd, used: me.used, mult: me.mult, nullT: me.nullT, ctrl: me.ctrl,
      knows: me.knows, claim: me.claim, explained: me.explained, locked: !!me.input, built: !!me.ability,
      failed: me.failed.slice(),
    },
    opp: {
      name: op.name, hp: op.hp, cap: op.cap, pen: op.pen, avail: avail(op), sealed: op.sealed,
      locked: !!op.input, built: !!op.ability, claim: op.claim,
      abilityName: op.nameRevealed && op.ability ? op.ability.name : null,
      knownCond: me.knows.cond && op.ability ? op.ability.cond : null,
      knownEff: me.knows.eff && op.ability ? op.ability.eff : null,
    },
    youControlled: op.ctrl > 0,       // 相手に自分の配分を決められている
    youControlling: me.ctrl > 0,      // 自分が相手の配分を決める
    rematch: { you: st.rematch[i], opp: st.rematch[1 - i] },
    log: st.log.filter(e => e.vis === 'all' || e.vis === i)
      .map(e => ({ id: e.id, kind: e.kind, turn: e.turn, text: (e.by === i && e.textSelf) ? e.textSelf : e.text })),
  };
}

/* ================= CPU ================= */
// level: 0=ふつう / 1=つよい
const CPU_PRE = ['影', '黒', '無', '紅', '虚', '偽', '双', '朧', '幻', '終', '白', '蒼'];
const CPU_SUF = ['縫い', 'の鎖', '明', '蓮', 'の手', '写し', '月', '夜叉', 'の刃', 'の檻', '心眼', 'の鏡'];
const CPU_NAMES = ['影縫い', '黒き鎖', '無明', '百鬼', '偽りの鏡', '虚空の手', '紅蓮', '双子の月'];
const CPU_TAUNTS = {
  start:     ['……始めようか。', '能力は作った。見破れるかな？', 'お前の念、見せてもらおう。'],
  cpuHit:    ['見破った。終わりだな。', '読み通りだ。', 'その能力、もう使えんぞ。'],
  cpuMiss:   ['……外したか。', 'ちっ、まだ読み切れんな。', '今のは軽い挨拶だ。'],
  cpuSealed: ['なっ……見破られた、だと！？', 'やるな。だが勝負はこれからだ。', '……念を封じられたか。'],
  humanMiss: ['ハズレだ。焦っているな？', '的外れもいいところだ。', 'そんな推理で俺の能力に届くと？'],
  cpuTrig:   ['能力、発動だ。', '条件は満たされた。さて、なんだと思う？', '今の発動、考えてみるといい。'],
  humanTrig: ['今のが能力か……覚えておこう。', 'ほう、条件を探らせてもらうぞ。', '手の内が一つ見えたな。'],
  win:       ['俺の勝ちだ。', '念の深さが違ったな。'],
  lose:      ['……見事だ。', '次は負けん。もう一度やるぞ。'],
  idle:      ['……ふん。', '嘘をつくのは得意か？', '本当のことを言うとは限らんがな。', 'そろそろ決めようか。', '俺の能力、当ててみろ。', '念は誓約が命だ。'],
};
const CPU_LINES = CPU_TAUNTS.idle;
const ri = (rng, n) => Math.floor(rng() * n);
const pick = (rng, arr) => arr[ri(rng, arr.length)];
const cpuName = rng => pick(rng, CPU_PRE) + pick(rng, CPU_SUF);

// opt: { level, avoid:{cond,eff} } avoid＝前回のCPUビルド（毎回違う能力にするため）
function cpuBuild(rng, opt) {
  rng = rng || Math.random; opt = opt || {};
  const lv = opt.level || 0, av = opt.avoid;
  const effW = lv ? { peek: 0.7, nulldmg: 0.9, triple: 1.2, cap: 1.2, control: 1.1, kill: 1 } : {};
  for (let k = 0; k < 1500; k++) {
    const ab = { name: cpuName(rng), cond: pick(rng, CONDS).id, eff: pick(rng, EFFECTS).id,
                 vow: rng() < (lv ? 0.55 : 0.5) ? pick(rng, VOWS).id : null };
    if (ab.eff === 'kill' && rng() < (lv ? 0.5 : 0.6)) continue;   // 即死は出にくくする
    if (effW[ab.eff] && rng() > effW[ab.eff] / 1.2) continue;
    if (lv && ab.vow === 'kaijo' && rng() < 0.6) continue;          // つよいCPUは看破即死の誓約を避けがち
    if (av && ab.eff === av.eff && ab.cond === av.cond) continue;   // 前回と同じ組み合わせは出さない
    if (av && ab.eff === av.eff && rng() < 0.7) continue;           // 同じ効果もなるべく避ける
    if (evalBuild(ab).ok) return ab;
  }
  return { name: '名もなき能力', cond: 'turn3', eff: 'triple', vow: null };
}

// 観測した発動（効果は公開、条件は成立していた候補から推理）
function cpuInfer(me) {
  if (!me.obs.length) return null;
  let set = null;
  me.obs.forEach(o => { set = set ? set.filter(c => o.cands.includes(c)) : o.cands.slice(); });
  if (!set || !set.length) set = Array.from(new Set(me.obs.flatMap(o => o.cands)));
  return { conds: set, eff: me.obs[me.obs.length - 1].eff };
}
const condWeight = id => 1 + 1.5 * byId(CONDS, id).pts;     // 厳しい条件ほど「原因」の可能性が高い

function cpuGuess(st, i, rng, lv) {
  const me = st.players[i], op = st.players[1 - i];
  if (op.sealed) return null;
  const failed = new Set(me.failed);
  const ok = (c, e) => !failed.has(c + '|' + e);
  // 1) 判明している情報（相手の能力を知る効果）
  if (me.knows.cond && me.knows.eff && op.ability && rng() < 0.95) return { cond: op.ability.cond, eff: op.ability.eff };
  // 2) 観測した発動から推理
  const inf = cpuInfer(me);
  if (inf) {
    let conds = me.knows.cond && op.ability ? [op.ability.cond] : inf.conds;
    conds = conds.filter(c => ok(c, inf.eff));
    if (conds.length) {
      const p = lv ? 0.9 : (conds.length <= 3 ? 0.7 : 0.35);
      if (rng() < p) {
        let c;
        if (lv) { const mx = Math.max(...conds.map(condWeight)); c = pick(rng, conds.filter(x => condWeight(x) === mx)); }
        else { const tot = conds.reduce((s2, x) => s2 + condWeight(x), 0); let r = rng() * tot; c = conds[0]; for (const x of conds) { r -= condWeight(x); if (r <= 0) { c = x; break; } } }
        return { cond: c, eff: inf.eff };
      }
      return null;
    }
  }
  // 3) 相手の自称を（嘘かもしれないが）試す。観測と矛盾するなら無視
  if (op.claim && ok(op.claim.cond, op.claim.eff) && (!inf || (inf.eff === op.claim.eff && inf.conds.includes(op.claim.cond))) && rng() < (lv ? 0.45 : 0.35))
    return { cond: op.claim.cond, eff: op.claim.eff };
  // 4) あてずっぽう（たまに）
  if (rng() < (lv ? 0.12 : 0.08)) {
    for (let k = 0; k < 40; k++) {
      const c = me.knows.cond && op.ability ? op.ability.cond : pick(rng, CONDS).id, e = pick(rng, EFFECTS).id;
      if (ok(c, e)) return { cond: c, eff: e };
    }
  }
  return null;
}

function cpuSplit(st, i, rng, lv) {
  const me = st.players[i], op = st.players[1 - i];
  const av = avail(me), t = st.turn;
  let a;
  const recentObs = k => me.obs.some(o => o.turn === t - 1 && o.eff === k);
  const ab = me.ability;
  const hist = op.history.map(x => +x.split('/')[0]);
  const rec = hist.slice(-3);
  if (me.mult > 1 || me.nullT > 0) a = av - ri(rng, 2);                        // 攻め時：全力で殴る
  else if (recentObs('nulldmg') && rng() < 0.8) a = ri(rng, 2);                  // 相手はダメージ0 → 防御に回る
  else if (recentObs('triple') && rng() < (lv ? 0.9 : 0.6)) a = ri(rng, 3);      // 相手の次の攻撃は3倍 → 固める
  else if (ab && ab.cond === 'zero' && me.cd === 0 && !me.sealed && rng() < 0.3) a = 0;   // 自分の条件を狙う
  else if (rng() < (lv ? 0.75 : 0.45)) {
    // 相手の直近の配分から攻撃量を予測し、その分だけ防御する
    let pred = rec.length ? rec.reduce((x, y) => x + y, 0) / rec.length : av / 2;
    if (rec.length >= 2 && rec[rec.length - 1] === rec[rec.length - 2]) pred = rec[rec.length - 1];   // 繰り返し癖
    const noise = (rng() + rng() - 1) * (lv ? 1.5 : 3);
    let d = Math.round(pred + noise);
    if (me.hp > op.hp + 5) d -= 1; else if (me.hp < op.hp - 5) d += 1;       // 優勢なら攻め、劣勢なら守る
    d = clampInt(d, 0, av);
    a = av - d;
  } else if (rng() < 0.5) a = ri(rng, av + 1);
  else a = clampInt(Math.round(av / 2 + (rng() + rng() + rng() - 1.5) * 3), 0, av);
  a = clampInt(a, 0, av);
  if (ab && ab.vow === 'def3') a = Math.max(a, av - CFG.VOW_DEF_MAX);
  return a;
}

function cpuBluff(me, rng, avoidClaim) {
  const ab = me.ability;
  for (let k = 0; k < 40; k++) {
    const r = rng();
    const c = r < 0.5 ? pick(rng, CONDS).id : (r < 0.75 ? ab.cond : pick(rng, CONDS).id);
    const e = r < 0.5 ? ab.eff : (r < 0.75 ? pick(rng, EFFECTS).id : pick(rng, EFFECTS).id);
    if (c === ab.cond && e === ab.eff) continue;
    if (avoidClaim && avoidClaim.cond === c && avoidClaim.eff === e) continue;
    return { cond: c, eff: e };
  }
  return { cond: pick(rng, CONDS).id, eff: pick(rng, EFFECTS).id };
}

function cpuAct(st, i, rng, level) {
  rng = rng || Math.random; const lv = level || 0;
  const me = st.players[i], op = st.players[1 - i];
  const out = { explain: null, submit: {} };
  // 能力説明：本当のことも嘘も言う。引っ込めた真実を発動前に送って強化を狙うことも
  if (me.ability && !me.explained) {
    const claim = me.claim, truthful = claim && claim.cond === me.ability.cond && claim.eff === me.ability.eff;
    const ready = me.cd === 0 && !me.sealed;
    let p, wantTrue;
    if (!claim) { p = st.turn <= 3 ? 0.6 : 0.15; wantTrue = rng() < 0.45; }
    else if (!truthful) { p = ready ? (lv ? 0.35 : 0.25) : 0.12; wantTrue = rng() < (ready ? 0.6 : 0.4); }
    else { p = 0.1; wantTrue = false; }   // 本当の説明をあえて嘘にすり替えて撹乱
    if (rng() < p) out.explain = wantTrue ? { cond: me.ability.cond, eff: me.ability.eff } : cpuBluff(me, rng, claim);
  }
  out.submit.attack = op.ctrl > 0 ? null : cpuSplit(st, i, rng, lv);
  if (me.ctrl > 0) out.submit.forced = clampInt(avail(op) - ri(rng, 4), 0, avail(op));   // 相手の防御を薄くして殴り合う
  const g = cpuGuess(st, i, rng, lv);
  if (g) out.submit.guess = g;
  return out;
}

const api = { CFG, CONDS, EFFECTS, VOWS, byId, evalBuild, newGame, setBuild, explain, submit, resolveTurn,
              viewFor, requestRematch, cpuBuild, cpuAct, CPU_LINES, CPU_TAUNTS, CPU_NAMES, cpuName, avail };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NenEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
// ENGINE-END
