<script id="app">
(function () {
'use strict';
const E = window.NenEngine;
const { CFG, SYSTEMS, SYS_IDX, CARDS, CARD, TYPE_LABEL, PRESETS, CONDS, EFFECTS, VOWS, byId } = E;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PREFIX = 'nenbattle-hxh-';
const STAMPS = ['よろしく！', 'ふふふ…', 'まさか…！', '読めたぞ', 'ナイス！', 'GG'];
const App = { mode: null, me: 0, game: null, view: null, peer: null, conn: null, code: null,
  cpuTimer: null, cpuLevel: 0, lastCpu: null, tauntSeen: 0, ui: {}, ctlKey: '', logSig: '', myName: 'プレイヤー', screen: 'Title', deckReturn: 'Title' };
window.NenApp = App;

/* ================= 共通 ================= */
function showScreen(n) {
  App.screen = n;
  ['Title', 'Lobby', 'Game', 'Deck'].forEach(s => $('screen' + s).classList.toggle('hidden', s !== n));
  $('btnLeave').classList.toggle('hidden', n === 'Title' || n === 'Deck');
  $('actbar').classList.toggle('hidden', !(n === 'Game' || n === 'Deck'));
  window.scrollTo(0, 0);
}
let toastTimer = null;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2600); }
function setConn(text, ok) { const el = $('connState'); if (!text) { el.classList.add('hidden'); return; } el.classList.remove('hidden'); el.textContent = text; el.classList.toggle('ok', !!ok); el.classList.toggle('ng', !ok); }
function titleMsg(t, bad) { const el = $('titleMsg'); el.textContent = t || ''; el.style.color = bad ? 'var(--red)' : ''; }
function lsGet(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function getName() { const n = $('inName').value.trim().slice(0, 12) || 'プレイヤー'; lsSet('nen_name', n); return n; }
function pageUrl(params) { const u = new URL(location.href); u.search = ''; u.hash = ''; if (params) Object.keys(params).forEach(k => u.searchParams.set(k, params[k])); return u.toString(); }
function goHome() { location.href = pageUrl(); }
function copyText(t) {
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(() => toast('コピーしました'), () => toast('コピーできませんでした'));
  else { const i = document.createElement('input'); i.value = t; document.body.appendChild(i); i.select(); try { document.execCommand('copy'); toast('コピーしました'); } catch (e) {} i.remove(); }
}
const sysOf = id => (id ? SYSTEMS[SYS_IDX[id]] : null);
const sysColor = id => (id ? sysOf(id).color : '#9a96c0');
const condL = id => byId(CONDS, id).label, effL = id => byId(EFFECTS, id).label;
function artFile(sys, thumb) { return 'assets/' + sys + (thumb ? '-th' : '') + '.webp'; }
function portHTML(sys, o) {
  o = o || {};
  const cls = ('port ' + (o.cls || '') + (o.sm ? ' sm' : '')).trim();
  const style = (o.sysColor && sys) ? ` style="--c:${sysColor(sys)};border-color:${sysColor(sys)}"` : '';
  if (!sys) return `<div class="${cls} sil" role="img" aria-label="系統は秘密"><span class="qmark">?</span></div>`;
  const s = sysOf(sys);
  const th = artFile(sys, true), full = artFile(sys, false);
  const srcset = `${th} 160w, ${full} 480w`;
  const sizes = o.sizes || (o.full ? '140px' : '72px');
  return `<img class="${cls}" src="${o.full ? full : th}" srcset="${srcset}" sizes="${sizes}" alt="${esc(s.label)}" width="${o.w || (o.full ? 480 : 160)}" height="${o.h || (o.full ? 640 : 213)}" loading="${o.eager ? 'eager' : 'lazy'}" decoding="${o.eager ? 'sync' : 'async'}"${style}>`;
}
function deckPortHTML(sys) {
  return portHTML(sys, { sm: true, eager: true, sysColor: true, sizes: '36px', w: 160, h: 213 });
}
function updateDeckPort(elId, deckId) {
  const el = $(elId); if (!el) return;
  const d = Decks.get(deckId); el.innerHTML = d ? deckPortHTML(d.sys) : '';
}

/* ================= カード描画 ================= */
function statText(c) {
  const p = [];
  if (c.type === 'atk') p.push('⚔' + (c.atkHi ? c.atkLo + '/' + c.atkHi : (c.revenge ? c.atk + '+' : c.atk)));
  if (c.block) p.push('🛡' + c.block);
  if (c.evade) p.push('回避');
  if (c.pierceAll) p.push('貫∞'); else if (c.pierce) p.push('貫' + c.pierce);
  if (!p.length) p.push(c.type === 'spc' ? '★' : '✦');
  return p.join(' ');
}
function cardHTML(id, o) {
  o = o || {};
  if (id === '?') return `<div class="nc back ${o.mini ? 'mini' : ''}"><div class="q">？</div></div>`;
  const c = CARD[id]; const s = sysOf(c.sys);
  let costHtml = '';
  if (o.deckSys !== undefined) {
    const ec = E.cardCost(o.deckSys, id); const cls = ec < c.cost ? 'cheap' : (ec > c.cost ? 'pricey' : '');
    costHtml = `<div class="cost ${cls}">${ec}</div>`;
  } else costHtml = `<div class="cost">${c.cost}</div>`;
  return `<div class="nc t-${c.type} ${o.sel ? 'sel' : ''} ${o.dis ? 'dis' : ''} ${o.mini ? 'mini' : ''}" style="--c:${sysColor(c.sys)}" ${o.uid != null ? 'data-uid="' + o.uid + '"' : ''} ${o.id ? 'data-id="' + id + '"' : ''}>
    ${costHtml}<div class="ty">${TYPE_LABEL[c.type]}${c.rare ? '★' : ''}</div><div class="nm">${esc(c.name)}</div><div class="st">${statText(c)}</div>
    <div class="ds">${esc(c.desc)}</div><div class="sy">${s ? s.short : '無'}</div>${o.badge ? '<div class="badge">' + esc(o.badge) + '</div>' : ''}</div>`;
}

/* ================= デッキ保存 ================= */
const Decks = {
  saved() { const a = lsGet('nen_decks_v2', []); return Array.isArray(a) ? a.filter(d => d && d.id && d.cards && SYS_IDX.hasOwnProperty(d.sys)) : []; },
  all() { return PRESETS.map(p => Object.assign({ preset: true }, p)).concat(this.saved()); },
  get(id) { return this.all().find(d => d.id === id) || null; },
  put(d) { const a = this.saved().filter(x => x.id !== d.id); a.push({ id: d.id, name: d.name, sys: d.sys, cards: d.cards }); lsSet('nen_decks_v2', a); },
  remove(id) { lsSet('nen_decks_v2', this.saved().filter(x => x.id !== id)); },
  selId() { const id = lsGet('nen_deck_sel', null); return this.get(id) ? id : PRESETS[0].id; },
  setSel(id) { lsSet('nen_deck_sel', id); },
};
function deckOptions(sel) { return Decks.all().map(d => `<option value="${esc(d.id)}" ${d.id === sel ? 'selected' : ''}>${d.preset ? '【基本】' : ''}${esc(d.name)}（${sysOf(d.sys).short}）</option>`).join(''); }
function refreshTitleDeck() { $('titleDeck').innerHTML = deckOptions(Decks.selId()); updateDeckPort('titleDeckPort', Decks.selId()); }
function deckSummary(d) {
  const t = { atk: 0, def: 0, sup: 0, spc: 0 }; let off = 0;
  Object.keys(d.cards).forEach(id => { t[CARD[id].type] += d.cards[id]; if (CARD[id].sys && CARD[id].sys !== d.sys) off += d.cards[id]; });
  return { t, off };
}

/* ================= デッキビルダー ================= */
function openDeckBuilder(from) {
  App.deckReturn = from || App.screen;
  const cur = Decks.get(Decks.selId());
  App.db = { draft: cloneDeck(cur), filter: 'all', dirty: false };
  showScreen('Deck'); renderDeck();
}
function cloneDeck(d) { return { id: d.preset ? null : d.id, name: d.preset ? d.name.replace(/（.*?）$/, '') + 'の改造' : d.name, sys: d.sys, cards: Object.assign({}, d.cards), fromPreset: !!d.preset, baseId: d.id }; }
function renderDeck() {
  const db = App.db, d = db.draft;
  const ev = E.evalDeck(d), sm = deckSummary(d);
  const filt = [['all', 'すべて'], ['in', 'デッキ内'], ['own', '自系統'], ['atk', '攻撃'], ['def', '防御'], ['sup', '補助'], ['spc', '特殊']];
  const list = CARDS.filter(c => {
    switch (db.filter) { case 'in': return (d.cards[c.id] || 0) > 0; case 'own': return c.sys === d.sys || !c.sys; case 'all': return true; default: return c.type === db.filter; }
  }).sort((a, b) => E.cardCost(d.sys, a.id) - E.cardCost(d.sys, b.id) || (SYS_IDX[a.sys] ?? -1) - (SYS_IDX[b.sys] ?? -1));
  $('screenDeck').innerHTML = `
    <div class="panel">
      <div class="row"><button id="dbBack" class="small">← 戻る</button><h2 style="margin:0" class="grow">デッキ編成</h2></div>
      <div class="row"><select id="dbPick" class="grow">${deckOptions(db.draft.baseId)}</select><button id="dbNew" class="small">新規</button></div>
      <div class="row"><label class="small dim" for="dbName">名前</label><input id="dbName" type="text" maxlength="20" class="grow" value="${esc(d.name)}"></div>
      <div class="note" style="margin-bottom:4px">系統（六性図：強化→放出→操作→特質→具現化→変化→強化。同系統−1／隣は通常／遠い系統+1オーラ）</div>
      <div class="sysgrid">${SYSTEMS.map(s => `<button type="button" class="syscard ${d.sys === s.id ? 'on' : ''}" data-sys="${s.id}" style="--c:${s.color}" aria-pressed="${d.sys === s.id}">${portHTML(s.id, { full: true, eager: true, sizes: '30vw', w: 480, h: 640 })}<span>${s.label}</span></button>`).join('')}</div>
    </div>
    <div class="deckbar">
      <div class="row" style="margin:0"><b class="${ev.total === CFG.DECK_SIZE ? 'ok' : 'ng'}" style="font-size:18px">${ev.total} / ${CFG.DECK_SIZE}枚</b>
        <span class="small dim">攻${sm.t.atk} 防${sm.t.def} 補${sm.t.sup} 特${sm.t.spc}${sm.off ? '・他系統' + sm.off : ''}</span></div>
      <div class="small ${ev.ok ? 'ok' : 'ng'}">${ev.ok ? 'このデッキで遊べます' + (sm.t.atk < 5 ? '<span class="dim">（攻撃カードが少なめ：5枚以上がおすすめ）</span>' : '') : esc(ev.errors[0])}</div>
      <div class="filters">${filt.map(([k, l]) => `<button data-f="${k}" class="${db.filter === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    </div>
    <div class="pool">${list.map(c => {
      const n = d.cards[c.id] || 0, mx = E.cardMax(c);
      return `<div class="prow">${cardHTML(c.id, { deckSys: d.sys })}<div class="info"><b>${esc(c.name)}</b> <span class="chip" style="border-color:${sysColor(c.sys)}">${c.sys ? sysOf(c.sys).short : '無系統'}</span> <span class="chip">${TYPE_LABEL[c.type]}</span>${c.rare ? ' <span class="chip warn">レア</span>' : ''}<br>${esc(c.desc)}<br><span class="dim">最大${mx}枚</span></div>
        <div class="cnt"><button class="small" data-dec="${c.id}" ${n ? '' : 'disabled'}>−</button><b>${n}</b><button class="small" data-inc="${c.id}" ${n >= mx ? 'disabled' : ''}>＋</button></div></div>`;
    }).join('')}</div>`;
  $('actbar').innerHTML = `<div class="info">${db.dirty ? '<span class="ng">未保存</span>' : '<span class="dim">保存済み</span>'}・<b>${ev.total}</b>/${CFG.DECK_SIZE}</div>
    ${d.id ? '<button id="dbDel" class="small">削除</button>' : ''}<button id="dbSave" class="primary" ${ev.ok ? '' : 'disabled'}>保存して使う</button>`;
  // events
  $('dbBack').onclick = () => { if (db.dirty && !confirm('保存せずに戻りますか？')) return; closeDeckBuilder(); };
  $('dbPick').onchange = e => { const x = Decks.get(e.target.value); if (!x) return; if (db.dirty && !confirm('編集中の内容を破棄しますか？')) { e.target.value = db.draft.baseId; return; } db.draft = cloneDeck(x); db.dirty = false; renderDeck(); };
  $('dbNew').onclick = () => { db.draft = { id: null, name: '新しいデッキ', sys: d.sys, cards: {}, baseId: null }; db.dirty = true; db.filter = 'all'; renderDeck(); };
  $('dbName').oninput = e => { d.name = e.target.value; db.dirty = true; };
  document.querySelectorAll('[data-sys]').forEach(b => b.onclick = () => { d.sys = b.dataset.sys; db.dirty = true; renderDeck(); });
  document.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { db.filter = b.dataset.f; renderDeck(); });
  document.querySelectorAll('[data-inc]').forEach(b => b.onclick = () => { const id = b.dataset.inc; const tot = E.evalDeck(d).total; if (tot >= CFG.DECK_SIZE) { toast(CFG.DECK_SIZE + '枚までです'); return; } d.cards[id] = (d.cards[id] || 0) + 1; db.dirty = true; keepScroll(renderDeck); });
  document.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => { const id = b.dataset.dec; d.cards[id] = Math.max(0, (d.cards[id] || 0) - 1); if (!d.cards[id]) delete d.cards[id]; db.dirty = true; keepScroll(renderDeck); });
  $('dbSave').onclick = () => {
    if (!E.evalDeck(d).ok) return;
    if (!d.id) d.id = 'd_' + Date.now().toString(36);
    d.name = (d.name || '').trim().slice(0, 20) || '名もなきデッキ';
    Decks.put(d); Decks.setSel(d.id); d.baseId = d.id; db.dirty = false; toast('保存しました'); closeDeckBuilder();
  };
  if ($('dbDel')) $('dbDel').onclick = () => { if (!confirm('「' + d.name + '」を削除しますか？')) return; Decks.remove(d.id); Decks.setSel(PRESETS[0].id); toast('削除しました'); closeDeckBuilder(); };
}
function keepScroll(f) { const y = window.scrollY; f(); window.scrollTo(0, y); }
function closeDeckBuilder() {
  refreshTitleDeck();
  App.ui.deckId = Decks.selId();
  showScreen(App.deckReturn === 'Deck' ? 'Title' : App.deckReturn);
  App.ctlKey = ''; if (App.view && App.screen === 'Game') render();
}

/* ================= ヘルプ ================= */
function buildHelp() {
  const rows = (arr, f) => arr.map(f).join('');
  $('helpBody').innerHTML = `
  <h2 style="color:var(--aura2);margin-top:0">ルール</h2>
  <p><b>勝利：</b>相手のHPを0に／相手に誓約を破らせる。同時にHP0なら残りHP（マイナスが小さい方）で判定。${CFG.MAX_TURNS}ターン経過でHPが多い方の勝ち。</p>
  <h3>準備</h3>
  <p>① <b>デッキ</b>（${CFG.DECK_SIZE}枚・同名${CFG.MAX_COPIES}枚まで・レア1枚まで）と<b>系統</b>を選ぶ。系統は六性図（強化→放出→操作→特質→具現化→変化→強化）で、<b>同系統のカードはオーラ−1</b>（元が1以上なら最低1）、<b>隣は通常</b>、<b>それ以外は+1</b>。無系統カードは補正なし。<br>
  ② <b>念能力</b>＝発動条件＋効果＋誓約（任意）。基本${CFG.BASE_POINTS}点＋条件点＋誓約点 ≧ 効果コスト。デッキとは別で、相手には秘密。</p>
  <h3>毎ターン</h3>
  <p>手札を${CFG.HAND}枚まで引き、オーラ${CFG.AURA}の範囲でカードを最大${CFG.MAX_PLAY}枚、<b>伏せて同時に出す</b>。公開後 <b>補助 → 防御 → 攻撃 → 念能力の判定</b> の順に解決。ダメージ＝攻撃合計 −（防御合計 − 貫通）。出さなかった手札は持ち越し。</p>
  <p><b>看破カード</b>：相手の能力の条件と効果を宣言。両方当たれば封印（「看破されたら敗北」の誓約なら即敗北）、外れると次ターンのオーラ−${CFG.GUESS_PENALTY}。<br>
  <b>説明カード</b>：自分の能力を相手に説明（嘘も可）。最後の説明が完全に本当なら、能力の効果が強化。<br>
  能力は条件を満たしたターンの終わりに自動発動（その後${CFG.COOLDOWN}ターン休み）。相手には能力名と効果だけが見える。相手のデッキ・系統は秘密なので、ログと「公開カード履歴」から推理しよう。</p>
  <h3>カード一覧（数字は元のコスト）</h3><div class="tablewrap"><table><tr><th>名前</th><th>系統</th><th>種類</th><th>コスト</th><th>効果</th></tr>
  ${rows(CARDS, c => `<tr><td>${esc(c.name)}${c.rare ? '★' : ''}</td><td>${c.sys ? sysOf(c.sys).short : '無'}</td><td>${TYPE_LABEL[c.type]}</td><td>${c.cost}</td><td>${esc(c.desc)}</td></tr>`)}</table></div>
  <h3>念能力</h3><div class="tablewrap"><table><tr><th>発動条件</th><th>点</th></tr>${rows(CONDS, c => `<tr><td>${esc(c.label)}<br><span class="dim">${esc(c.desc)}</span></td><td>+${c.pts}</td></tr>`)}</table>
  <table><tr><th>効果</th><th>コスト</th></tr>${rows(EFFECTS, e => `<tr><td>${esc(e.label)}<br><span class="dim">${esc(e.desc)}／${esc(e.boostDesc)}</span></td><td>${e.cost}</td></tr>`)}</table>
  <table><tr><th>誓約</th><th>点</th></tr>${rows(VOWS, v => `<tr><td>${esc(v.label)}<br><span class="dim">${esc(v.desc)}</span></td><td>+${v.pts}</td></tr>`)}</table></div>`;
}

/* ================= ホスト側の進行 ================= */
function startGame(names) { App.game = E.newGame(names); App.tauntSeen = 0; App.ui = { deckId: Decks.selId() }; App.ctlKey = ''; pushViews(); }
function pushViews() {
  const g = App.game; if (!g) return;
  onView(E.viewFor(g, 0));
  if (App.mode === 'host' && App.conn && App.conn.open) { try { App.conn.send({ t: 'view', view: E.viewFor(g, 1) }); } catch (e) {} }
  scanTaunts(); scheduleCpu();
}
function sendErr(i, text) { if (i === 0) toast(text); else if (App.conn && App.conn.open) App.conn.send({ t: 'err', text }); }
function hostHandle(i, m) {
  const g = App.game; if (!g || !m || typeof m !== 'object') return;
  let r = { ok: true };
  switch (m.t) {
    case 'build': r = E.setBuild(g, i, m); break;
    case 'submit': r = E.submit(g, i, m); break;
    case 'rematch':
      E.requestRematch(g, i);
      if (App.mode === 'cpu' && g.phase === 'over') E.requestRematch(g, 1);
      if (g.phase === 'build') { App.ui = { deckId: App.ui.deckId || Decks.selId() }; App.tauntSeen = 0; App.ctlKey = ''; }
      break;
    case 'stamp': {
      const k = Number(m.k); if (!(k >= 0 && k < STAMPS.length)) return;
      showStamp(i, STAMPS[k]);
      if (App.mode === 'host' && App.conn && App.conn.open) try { App.conn.send({ t: 'stamp', from: i, k }); } catch (e) {}
      if (App.mode === 'cpu' && i === 0 && Math.random() < 0.6) setTimeout(() => cpuSay('idle', true), 900);
      return;
    }
    default: return;
  }
  if (!r.ok) sendErr(i, r.error);
  pushViews();
}
function showStamp(from, text) {
  const who = from === App.me ? 'you' : 'opp';
  App.bubble = App.bubble || {};
  App.bubble[who] = { text, until: Date.now() + 3200 };
  renderBubbles();
  setTimeout(renderBubbles, 3300);
}
function renderBubbles() {
  ['you', 'opp'].forEach(w => {
    const host = document.querySelector('.pbar.' + w); if (!host) return;
    let b = host.querySelector('.bubble');
    const s = App.bubble && App.bubble[w];
    if (s && s.until > Date.now()) { if (!b) { b = document.createElement('div'); b.className = 'bubble'; host.appendChild(b); } b.textContent = s.text; }
    else if (b) b.remove();
  });
}
function cpuSay(cat, force) {
  if (App.mode !== 'cpu' || !App.game) return;
  const now = Date.now(); if (!force && now - (App.tauntAt || 0) < 2500) return; App.tauntAt = now;
  const arr = E.CPU_TAUNTS[cat] || E.CPU_TAUNTS.idle;
  showStamp(1, arr[Math.floor(Math.random() * arr.length)]);
}
function scanTaunts() {
  const g = App.game; if (App.mode !== 'cpu' || !g) return;
  let cat = null, sure = false;
  g.log.forEach(e => {
    if (e.id <= App.tauntSeen) return;
    if (e.tag === 'start') { cat = 'start'; sure = true; }
    else if (e.tag === 'guessHit') { cat = e.by === 1 ? 'cpuHit' : 'cpuSealed'; sure = true; }
    else if (e.tag === 'guessMiss') { cat = e.by === 1 ? 'cpuMiss' : 'humanMiss'; }
    else if (e.tag === 'trigger') { cat = e.by === 1 ? 'cpuTrig' : 'humanTrig'; }
    else if (e.tag === 'result') { cat = g.result && g.result.winner === 1 ? 'win' : (g.result && g.result.winner === 0 ? 'lose' : 'idle'); sure = true; }
  });
  App.tauntSeen = g.logSeq;
  if (cat && (sure || Math.random() < 0.5)) setTimeout(() => cpuSay(cat, sure), 500);
}
function scheduleCpu() {
  if (App.mode !== 'cpu' || !App.game || App.cpuTimer) return;
  const g = App.game, cp = g.players[1];
  if (g.phase === 'build' && !cp.ready) {
    App.cpuTimer = setTimeout(() => {
      App.cpuTimer = null;
      const last = App.lastCpu || {};
      const ability = E.cpuBuild(Math.random, { level: App.cpuLevel, avoid: last.ability });
      const deck = E.cpuDeck(Math.random, { level: App.cpuLevel, avoidSys: last.sys, pure: ability.vow === 'sys' });
      App.lastCpu = { ability, sys: deck.sys };
      hostHandle(1, { t: 'build', ability, deck });
    }, 600);
  } else if (g.phase === 'battle' && !cp.input) {
    App.cpuTimer = setTimeout(() => {
      App.cpuTimer = null;
      const gg = App.game; if (!gg || gg.phase !== 'battle' || gg.players[1].input) return;
      const act = E.cpuAct(gg, 1, Math.random, App.cpuLevel);
      if (Math.random() < 0.1) cpuSay('idle');
      hostHandle(1, Object.assign({ t: 'submit' }, act));
    }, 900 + Math.random() * 1200);
  }
}
function onView(v) {
  const prevTurn = App.view && App.view.turn, prevPhase = App.view && App.view.phase;
  App.view = v;
  if (v.phase !== prevPhase || v.turn !== prevTurn) { App.ui.sel = []; App.ui.guess = null; App.ui.claim = null; }
  if (App.screen !== 'Deck') { if (App.screen !== 'Game') showScreen('Game'); render(); }
}
function send(m) {
  if (App.mode === 'guest') { if (App.conn && App.conn.open) App.conn.send(m); else toast('接続が切れています'); }
  else hostHandle(0, m);
}

/* ================= オンライン ================= */
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const genCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
function needPeer() { if (window.__peerFail || typeof Peer === 'undefined') { titleMsg('通信ライブラリを読み込めませんでした。CPU対戦は遊べます。', true); return false; } return true; }
function hostRoom() {
  if (!needPeer()) return;
  App.myName = getName(); titleMsg('部屋を作成中…');
  const attempt = n => {
    const code = genCode(); const peer = new Peer(PREFIX + code); let opened = false;
    peer.on('open', () => {
      opened = true; App.peer = peer; App.code = code; App.mode = 'host'; App.me = 0;
      const link = pageUrl({ room: code });
      $('lobbyCode').textContent = code; $('lobbyLink').value = link;
      $('btnShare').classList.toggle('hidden', !navigator.share);
      $('lobbyHint').textContent = location.protocol === 'file:' ? '※ローカルファイルなのでリンクは同じ端末でしか使えません。友達にはコードを伝えてください。' : 'リンクを開くだけで参加できます（コード入力でもOK）。';
      showScreen('Lobby'); setConn('相手未接続', false);
    });
    peer.on('connection', onGuestConn);
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) {} });
    peer.on('error', err => {
      if (!opened && err.type === 'unavailable-id' && n < 6) { try { peer.destroy(); } catch (e) {} return attempt(n + 1); }
      if (!opened) titleMsg('部屋を作れませんでした：' + (err.type || err.message), true); else toast('通信エラー：' + (err.type || err.message));
    });
  };
  attempt(0);
}
function onGuestConn(conn) {
  conn.on('data', d => hostRecv(conn, d));
  conn.on('close', () => { if (App.conn === conn) { App.conn = null; setConn('相手が切断中', false); toast('相手との接続が切れました（同じコードで再接続できます）'); } });
  conn.on('error', () => {});
}
function hostRecv(conn, d) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'hello') {
    if (App.conn && App.conn.open && App.conn !== conn) { try { conn.send({ t: 'full' }); } catch (e) {} setTimeout(() => conn.close(), 400); return; }
    App.conn = conn;
    const gname = String(d.name == null ? '' : d.name).trim().slice(0, 12) || 'ゲスト';
    conn.send({ t: 'welcome' });
    if (!App.game) startGame([App.myName, gname]); else pushViews();
    setConn('接続中：' + App.game.players[1].name, true);
    return;
  }
  if (conn !== App.conn) return;
  hostHandle(1, d);
}
function joinRoom() {
  if (!needPeer()) return;
  const code = $('inRoom').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4) { titleMsg('部屋コードを入力してください', true); return; }
  App.myName = getName(); titleMsg('接続中…');
  const peer = new Peer(); App.peer = peer; App.mode = 'guest'; App.me = 1;
  let done = false;
  const fail = t => { if (done) return; done = true; titleMsg(t, true); try { peer.destroy(); } catch (e) {} App.mode = null; };
  const to = setTimeout(() => fail('部屋に接続できませんでした（コード違い・ホスト退室・通信環境の可能性）'), 15000);
  peer.on('error', err => {
    if (err.type === 'peer-unavailable') { clearTimeout(to); fail('その部屋コードは見つかりません'); }
    else if (!done) { clearTimeout(to); fail('接続エラー：' + (err.type || err.message)); } else toast('通信エラー：' + (err.type || err.message));
  });
  peer.on('open', () => {
    const conn = peer.connect(PREFIX + code, { reliable: true }); App.conn = conn;
    conn.on('open', () => conn.send({ t: 'hello', name: App.myName }));
    conn.on('data', d => {
      if (!d || typeof d !== 'object') return;
      if (d.t === 'welcome') { done = true; clearTimeout(to); setConn('ホストに接続中', true); }
      else if (d.t === 'view') onView(d.view);
      else if (d.t === 'stamp') { const k = Number(d.k); if (k >= 0 && k < STAMPS.length) showStamp(d.from, STAMPS[k]); }
      else if (d.t === 'err') toast(d.text);
      else if (d.t === 'full') fail('その部屋はすでに満員です');
    });
    conn.on('close', () => { if (!done) return fail('接続が閉じられました'); setConn('接続が切れました', false); toast('ホストとの接続が切れました'); });
    conn.on('error', () => {});
  });
}

/* ================= 描画（ゲーム） ================= */
function render() {
  const v = App.view; if (!v) return;
  const rb = $('resultBanner');
  if (v.result) {
    const cls = v.result.who === 'you' ? 'win' : (v.result.who === 'opp' ? 'lose' : '');
    const y = v.you, o = v.opp;
    const face = (v.phase === 'over' && o.deckSys) ? `<div class="vsrow">
        <figure>${portHTML(y.deckSys, { full: true, eager: true, sysColor: true, sizes: '36vw', w: 480, h: 640 })}<figcaption>あなた・${esc(sysOf(y.deckSys).label)}</figcaption></figure>
        <div class="vs">VS</div>
        <figure>${portHTML(o.deckSys, { full: true, eager: true, sysColor: true, sizes: '36vw', w: 480, h: 640 })}<figcaption>${esc(o.name)}・${esc(sysOf(o.deckSys).label)}</figcaption></figure>
      </div>` : '';
    rb.innerHTML = `<div class="banner ${cls}"><div class="t">${v.result.who === 'you' ? '勝利！' : (v.result.who === 'opp' ? '敗北…' : '引き分け')}</div><div class="small">${esc(v.result.reason)}</div>${face}</div>`;
  } else rb.innerHTML = '';
  if (v.phase === 'build') renderBuildPhase(v); else renderBattle(v);
  // ログ
  const lsig = v.log.length + ':' + (v.log.length ? v.log[v.log.length - 1].id : 0);
  if (lsig !== App.logSig) {
    App.logSig = lsig; const box = $('log');
    box.innerHTML = v.log.map(e => `<div class="le ${esc(e.kind)}">${esc(e.text)}</div>`).join('');
    box.scrollTop = box.scrollHeight;
  }
  // 公開カード履歴
  const sh = v.opp.shown || [];
  const sysCnt = {}; sh.forEach(s => s.cards.forEach(id => { if (id !== '?' && CARD[id].sys) sysCnt[CARD[id].sys] = (sysCnt[CARD[id].sys] || 0) + 1; }));
  $('hist').innerHTML = sh.length ? `<div class="chips" style="margin-bottom:6px">${Object.keys(sysCnt).map(k => `<span class="chip" style="border-color:${sysColor(k)}">${sysOf(k).short}×${sysCnt[k]}</span>`).join('') || '<span class="dim">系統カードはまだ見えていない</span>'}</div>` +
    sh.slice().reverse().map(s => `<div>T${s.turn}：${s.cards.length ? s.cards.map(id => id === '?' ? '？' : esc(CARD[id].name)).join('・') : '（なし）'}</div>`).join('') : '<span class="dim">まだありません</span>';
  $('stamps').innerHTML = STAMPS.map((s, k) => `<button data-st="${k}">${esc(s)}</button>`).join('');
  document.querySelectorAll('[data-st]').forEach(b => b.onclick = () => send({ t: 'stamp', k: Number(b.dataset.st) }));
  renderBubbles();
}
function pbarHTML(f, isYou, v, extra) {
  const pct = Math.max(0, f.hp) / CFG.HP * 100;
  const chips = [];
  if (f.sealed) chips.push('<span class="chip bad">能力封印</span>');
  if (f.bindT > 0) chips.push(`<span class="chip bad">束縛 ${f.bindT}</span>`);
  if (f.noAtkT > 0) chips.push(`<span class="chip bad">支配：攻撃不可</span>`);
  if (f.nullT > 0) chips.push(`<span class="chip good">ダメージ無効</span>`);
  if (f.persistBlock > 0) chips.push(`<span class="chip good">盾+${f.persistBlock}</span>`);
  let body = '';
  if (isYou) {
    if (f.mult > 1) chips.push(`<span class="chip good">次の攻撃×${f.mult}</span>`);
    if (f.cd > 0) chips.push(`<span class="chip">能力休み ${f.cd}</span>`);
    if (f.drainT > 0) chips.push('<span class="chip bad">オーラ吸収中</span>');
    if (v.phase === 'battle') chips.push(`<span class="chip">山札${f.drawCount}・捨札${f.discardCount}</span>`);
  } else {
    if (v.phase === 'battle') { chips.push(`<span class="chip">手札${f.handCount}・山札${f.drawCount}</span>`); chips.push(`<span class="chip ${f.locked ? 'warn' : ''}">${f.locked ? '伏せ済み' : '考え中…'}</span>`); }
    if (v.phase === 'build') chips.push(`<span class="chip ${f.ready ? 'warn' : ''}">${f.ready ? '準備完了' : '準備中…'}</span>`);
    body = `<dl class="kv"><dt>系統</dt><dd>${(v.phase === 'over' && f.deckSys) ? esc(sysOf(f.deckSys).label) + '（公開）' : (f.knownSys ? sysOf(f.knownSys).label + '（判明）' : '<span class="dim">？</span>')}</dd>
      <dt>能力名</dt><dd>${(v.phase === 'over' && f.ability) ? '『' + esc(f.ability.name) + '』' : (f.abilityName ? '『' + esc(f.abilityName) + '』' : '<span class="dim">？</span>')}</dd>
      <dt>条件/効果</dt><dd>${(v.phase === 'over' && f.ability) ? esc(condL(f.ability.cond)) + '／' + esc(effL(f.ability.eff)) : ((f.knownCond ? '<b style="color:var(--aura2)">' + esc(condL(f.knownCond)) + '</b>' : '？') + ' ／ ' + (f.knownEff ? '<b style="color:var(--aura2)">' + esc(effL(f.knownEff)) + '</b>' : '？'))}</dd>
      <dt>自称</dt><dd>${f.claim ? esc(condL(f.claim.cond)) + '／' + esc(effL(f.claim.eff)) + ' <span class="dim">（嘘かも）</span>' : '<span class="dim">なし</span>'}</dd></dl>`;
  }
  const artSys = isYou ? f.deckSys : (v.phase === 'over' ? f.deckSys : null);
  const port = portHTML(artSys, { sm: true, eager: true, sysColor: !!artSys, sizes: '64px', w: 160, h: 213 });
  return `<div class="pbar ${isYou ? 'you' : 'opp'}">${port}<div class="pbody"><div class="top"><span class="nm">${esc(f.name)}</span><span class="tag">${isYou ? 'あなた' : '相手'}</span><span class="hpn">HP ${Math.max(0, f.hp)}/${CFG.HP}</span></div>
    <div class="bar"><i style="width:${pct}%"></i></div><div class="chips">${chips.join('')}</div>${body}${extra || ''}</div></div>`;
}

/* --- 準備フェーズ --- */
function renderBuildPhase(v) {
  const key = 'build|' + v.you.ready + '|' + v.opp.ready + '|' + (App.ui.deckId || '');
  if (key === App.ctlKey) return; App.ctlKey = key;
  const col = $('colMain');
  if (v.you.ready) {
    col.innerHTML = pbarHTML(v.opp, false, v) + `<div class="panel"><h2>準備完了</h2><p class="pulse">相手の準備を待っています…</p></div>`;
    $('actbar').innerHTML = `<div class="info dim">相手の準備待ち</div>`;
    return;
  }
  const u = App.ui; u.ab = u.ab || { name: '', cond: null, eff: null, vow: null };
  if (!u.deckId || !Decks.get(u.deckId)) u.deckId = Decks.selId();
  const deck = Decks.get(u.deckId), sm = deckSummary(deck);
  const opt = (grp, x, sign, extra) => `<label class="opt ${u.ab[grp] === x.id ? 'sel' : ''}"><input type="radio" name="${grp}" value="${x.id}" ${u.ab[grp] === x.id ? 'checked' : ''}>
    <span class="pt ${sign > 0 ? 'plus' : 'minus'}">${sign > 0 ? '+' + x.pts : '−' + x.cost}</span><b>${esc(x.label)}</b>${extra || ''}<small>${esc(x.desc)}${x.boostDesc ? '／' + esc(x.boostDesc) : ''}</small></label>`;
  col.innerHTML = pbarHTML(v.opp, false, v) + `
    <div class="panel"><h2>① デッキを選ぶ</h2>
      <div class="row">${deckPortHTML(deck.sys)}<select id="bDeck" class="grow">${deckOptions(u.deckId)}</select><button id="bDeckEdit" class="small">編成</button></div>
      <div class="small"><span class="chip" style="border-color:${sysColor(deck.sys)}">${sysOf(deck.sys).label}</span> 攻${sm.t.atk} 防${sm.t.def} 補${sm.t.sup} 特${sm.t.spc}</div>
      <div id="bDeckWarn"></div></div>
    <div class="panel"><h2>② 念能力を作る（相手には秘密）</h2>
      <div class="row"><input id="abName" type="text" maxlength="12" class="grow" placeholder="能力名（例：無明の鎖）" value="${esc(u.ab.name)}"></div>
      <h3>発動条件（ポイントがもらえる）</h3><div class="opts">${CONDS.map(x => opt('cond', x, 1)).join('')}</div>
      <h3>効果（ポイントを使う）</h3><div class="opts">${EFFECTS.map(x => opt('eff', x, -1)).join('')}</div>
      <h3>誓約（任意・破ると敗北）</h3><div class="opts"><label class="opt ${!u.ab.vow ? 'sel' : ''}"><input type="radio" name="vow" value="" ${!u.ab.vow ? 'checked' : ''}><b>誓約なし</b><small>リスクなし</small></label>${VOWS.map(x => opt('vow', x, 1)).join('')}</div>
      <div id="budget" class="budget"></div></div>`;
  const upd = () => {
    document.querySelectorAll('.opt').forEach(c => c.classList.toggle('sel', c.querySelector('input').checked));
    const ev = E.evalBuild(u.ab);
    const c = u.ab.cond && byId(CONDS, u.ab.cond), e = u.ab.eff && byId(EFFECTS, u.ab.eff), vw = u.ab.vow && byId(VOWS, u.ab.vow);
    $('budget').innerHTML = `基本${CFG.BASE_POINTS} ＋ 条件${c ? '+' + c.pts : '?'} ＋ 誓約${vw ? '+' + vw.pts : '0'} ＝ <b>${ev.total}</b>点／効果 <b>${e ? e.cost : '?'}</b>点 → 残り <b class="${ev.remain >= 0 ? 'ok' : 'ng'}">${e ? ev.remain : '—'}</b>` +
      (ev.errors.length ? '<br><span class="ng">' + esc(ev.errors[0]) + '</span>' : '<br><span class="ok">OK</span>');
    const d = Decks.get(u.deckId), off = deckSummary(d).off;
    $('bDeckWarn').innerHTML = u.ab.vow === 'sys' && off ? `<div class="note ng">誓約「自系統のみ」：このデッキの他系統カード${off}枚は出せません</div>` : '';
    const ok = ev.ok && E.evalDeck(d).ok;
    $('actbar').innerHTML = `<div class="info">${ok ? '<span class="ok">準備OK</span>' : '<span class="ng">' + esc(ev.errors[0] || 'デッキが不正です') + '</span>'}</div><button id="bReady" class="primary" ${ok ? '' : 'disabled'}>準備完了</button>`;
    $('bReady').onclick = () => {
      $('bReady').disabled = true; const dd = Decks.get(u.deckId); Decks.setSel(u.deckId);
      send({ t: 'build', ability: { name: u.ab.name, cond: u.ab.cond, eff: u.ab.eff, vow: u.ab.vow }, deck: { name: dd.name, sys: dd.sys, cards: dd.cards } });
    };
  };
  document.querySelectorAll('.opt input').forEach(r => r.onchange = () => { u.ab[r.name] = r.value || null; upd(); });
  $('abName').oninput = e => { u.ab.name = e.target.value; };
  $('bDeck').onchange = e => { u.deckId = e.target.value; App.ctlKey = ''; render(); };
  $('bDeckEdit').onclick = () => openDeckBuilder('Game');
  upd();
}

/* --- バトル --- */
function selIds(v) { return (App.ui.sel || []).map(u => (v.you.hand.find(h => h.uid === u) || {}).id).filter(Boolean); }
function renderBattle(v) {
  const y = v.you, o = v.opp, u = App.ui;
  u.sel = (u.sel || []).filter(id => y.hand.some(h => h.uid === id));
  const ids = selIds(v);
  const cost = ids.reduce((s, id) => s + E.cardCost(y.deckSys, id), 0);
  const ab = y.ability, a = ab ? byId(EFFECTS, ab.eff) : null;
  const pips = []; for (let k = 0; k < Math.max(y.aura, CFG.AURA); k++) pips.push(`<b class="${k < cost ? 'use' : (k < y.aura ? 'on' : '')}"></b>`);
  const lastOpp = o.lastPlay || [], lastMe = y.lastPlay || [];
  let html = pbarHTML(o, false, v);
  html += `<div class="panel" style="padding:8px 10px"><div class="revlabel">前のターン：相手</div><div class="revrow">${lastOpp.length ? lastOpp.map(id => cardHTML(id, { mini: true })).join('') : '<span class="dim small">（なし）</span>'}</div>
    <div class="revlabel">前のターン：あなた</div><div class="revrow">${lastMe.length ? lastMe.map(id => cardHTML(id, { mini: true, deckSys: y.deckSys })).join('') : '<span class="dim small">（なし）</span>'}</div></div>`;
  html += pbarHTML(y, true, v,
    `<div class="aura">${pips.join('')}</div><div class="small dim">オーラ ${y.aura - cost} / ${y.aura} 残り・系統 <span style="color:${sysColor(y.deckSys)}">${sysOf(y.deckSys).label}</span></div>`);
  if (v.phase === 'battle') {
    html += `<div class="panel handpanel" style="padding:8px 10px"><div class="row" style="margin:0"><b>手札</b><span class="small dim">タップで選択（最大${CFG.MAX_PLAY}枚）</span><span class="grow"></span><span class="small">ターン ${v.turn}/${v.maxTurns}</span></div>
      <div class="hand" id="hand">${y.hand.map(h => {
        const sel = u.sel.includes(h.uid); const c = CARD[h.id];
        const dis = !sel && (blockedReason(v, h.id, ids, cost) != null);
        let badge = '';
        if (sel && c.kanpa && u.guess) badge = '看破宣言済';
        if (sel && c.setsumei && u.claim) badge = '説明済';
        return cardHTML(h.id, { uid: h.uid, sel, dis, deckSys: y.deckSys, badge });
      }).join('')}</div></div>`;
  }
  html += `<details class="panel"><summary>あなたの念能力『${esc(ab ? ab.name : '')}』${y.sealed ? ' <span class="chip bad">封印</span>' : ''}</summary>
    <dl class="kv"><dt>条件</dt><dd>${esc(condL(ab.cond))}</dd><dt>効果</dt><dd>${esc(a.label)}（${esc(a.desc)}）</dd><dt>誓約</dt><dd>${ab.vow ? esc(byId(VOWS, ab.vow).label) : 'なし'}</dd>
    <dt>説明</dt><dd>${y.claim ? esc(condL(y.claim.cond)) + '／' + esc(effL(y.claim.eff)) + (y.claim.cond === ab.cond && y.claim.eff === ab.eff ? ' <span class="chip good">本当＝強化</span>' : ' <span class="chip warn">嘘</span>') : 'まだ'}</dd></dl></details>`;
  if (v.phase === 'over') {
    const oa = o.ability;
    html += oa ? `<div class="panel"><h2>相手の能力『${esc(oa.name)}』</h2>
      <dl class="kv"><dt>系統</dt><dd>${o.deckSys ? esc(sysOf(o.deckSys).label) : '？'}</dd><dt>条件</dt><dd>${esc(condL(oa.cond))}</dd><dt>効果</dt><dd>${esc(effL(oa.eff))}</dd><dt>誓約</dt><dd>${oa.vow ? esc(byId(VOWS, oa.vow).label) : 'なし'}</dd></dl></div>` : '';
  }
  $('colMain').innerHTML = html;
  // ハンドのイベント
  document.querySelectorAll('#hand .nc').forEach(el => el.onclick = () => onCardTap(Number(el.dataset.uid)));
  // アクションバー
  const bar = $('actbar');
  if (v.phase === 'over') {
    bar.innerHTML = `<div class="info">${v.rematch.opp && !v.rematch.you ? '<span class="ok">相手が再戦を希望！</span>' : (v.rematch.you ? '相手の返事待ち…' : '')}</div><button id="btnRematch" class="primary" ${v.rematch.you ? 'disabled' : ''}>${v.rematch.you ? '再戦希望済み' : '再戦する'}</button>`;
    $('btnRematch').onclick = () => send({ t: 'rematch' });
  } else if (y.locked) {
    bar.innerHTML = `<div class="info pulse">カードを伏せました。相手を待っています…</div>`;
  } else {
    bar.innerHTML = `<div class="info"><b>${ids.length}</b>枚・オーラ <b>${cost}</b>/${y.aura}${y.noAtkT > 0 ? '<br><span class="ng small">支配中：攻撃カード不可</span>' : ''}</div>
      <button id="btnLock" class="primary">${ids.length ? '伏せて確定' : '出さずに確定'}</button>`;
    $('btnLock').onclick = () => {
      const m = { t: 'submit', play: u.sel.slice() };
      if (ids.includes('kanpa')) m.guess = u.guess; if (ids.includes('setsumei')) m.claim = u.claim;
      $('btnLock').disabled = true; send(m);
    };
  }
}
function blockedReason(v, id, ids, cost) {
  const y = v.you, c = CARD[id];
  if (ids.length >= CFG.MAX_PLAY) return '1ターン' + CFG.MAX_PLAY + '枚まで';
  if (cost + E.cardCost(y.deckSys, id) > y.aura) return 'オーラが足りません';
  if (c.type === 'atk' && y.noAtkT > 0) return '支配されていて攻撃カードを出せません';
  if (c.kanpa && ids.includes('kanpa')) return '看破は1ターン1枚まで';
  if (c.setsumei && ids.includes('setsumei')) return '説明は1ターン1枚まで';
  if (y.ability && y.ability.vow === 'sys' && c.sys && c.sys !== y.deckSys) return '誓約により他系統カードは出せません';
  if (y.ability && y.ability.vow === 'onedef' && c.type === 'def' && ids.some(x => CARD[x].type === 'def')) return '誓約により防御カードは1枚まで';
  return null;
}
function onCardTap(uid) {
  const v = App.view, u = App.ui; if (!v || v.phase !== 'battle' || v.you.locked) return;
  const h = v.you.hand.find(x => x.uid === uid); if (!h) return;
  if (u.sel.includes(uid)) { u.sel = u.sel.filter(x => x !== uid); if (CARD[h.id].kanpa) u.guess = null; if (CARD[h.id].setsumei) u.claim = null; render(); return; }
  const ids = selIds(v), cost = ids.reduce((s, id) => s + E.cardCost(v.you.deckSys, id), 0);
  const why = blockedReason(v, h.id, ids, cost);
  if (why) { toast(why); return; }
  const c = CARD[h.id];
  if (c.kanpa) { if (v.opp.sealed) { toast('相手の能力はすでに封印済みです'); return; } return openPicker('kanpa', g => { u.guess = g; u.sel.push(uid); render(); }); }
  if (c.setsumei) return openPicker('setsumei', g => { u.claim = g; u.sel.push(uid); render(); });
  u.sel.push(uid); render();
}
function openPicker(kind, done) {
  const v = App.view, y = v.you, o = v.opp;
  const isK = kind === 'kanpa';
  let cs = isK ? (o.knownCond || null) : null, ef = isK ? (o.knownEff || null) : null;
  const box = $('sheetBox');
  const draw = () => {
    const failed = isK && cs && ef && y.failed.includes(cs + '|' + ef);
    box.innerHTML = `<h2 style="margin-top:0;color:var(--aura2)">${isK ? '看破：相手の能力を宣言' : '説明：自分の能力を相手に伝える'}</h2>
      <p class="small dim">${isK ? '条件と効果が両方当たれば封印。外れると次ターンのオーラ−' + CFG.GUESS_PENALTY + '。' : '嘘でもOK。完全に本当なら能力が強化される（相手には真偽がわからない）。'}</p>
      ${isK && (o.knownCond || o.knownEff || o.claim) ? `<div class="note" style="color:var(--aura2)">${o.knownCond ? '判明条件：' + esc(condL(o.knownCond)) + ' ' : ''}${o.knownEff ? '判明効果：' + esc(effL(o.knownEff)) + ' ' : ''}${o.claim ? '相手の自称：' + esc(condL(o.claim.cond)) + '／' + esc(effL(o.claim.eff)) : ''}</div>` : ''}
      ${!isK ? '<button id="pkTrue" class="small">本当の能力を入れる</button>' : ''}
      <h3>発動条件</h3><div class="opts">${CONDS.map(c => `<label class="opt ${cs === c.id ? 'sel' : ''}"><input type="radio" name="pkc" value="${c.id}" ${cs === c.id ? 'checked' : ''}><b>${esc(c.label)}</b></label>`).join('')}</div>
      <h3>効果</h3><div class="opts">${EFFECTS.map(e => `<label class="opt ${ef === e.id ? 'sel' : ''}"><input type="radio" name="pke" value="${e.id}" ${ef === e.id ? 'checked' : ''}><b>${esc(e.label)}</b></label>`).join('')}</div>
      ${failed ? '<div class="note ng">この組み合わせは以前に外れています</div>' : ''}
      ${isK && y.failed.length ? '<div class="note">外れた看破：' + y.failed.map(f => { const [a, b] = f.split('|'); return esc(condL(a)) + '×' + esc(effL(b)); }).join('、') + '</div>' : ''}
      <div class="row" style="position:sticky;bottom:0;background:var(--panel);padding-top:8px"><button id="pkCancel" class="grow">やめる</button><button id="pkOk" class="primary grow" ${cs && ef ? '' : 'disabled'}>${isK ? 'この内容で看破' : 'この内容で説明'}</button></div>`;
    box.querySelectorAll('input[name=pkc]').forEach(r => r.onchange = () => { cs = r.value; keepSheet(draw); });
    box.querySelectorAll('input[name=pke]').forEach(r => r.onchange = () => { ef = r.value; keepSheet(draw); });
    if ($('pkTrue')) $('pkTrue').onclick = () => { cs = y.ability.cond; ef = y.ability.eff; draw(); };
    $('pkCancel').onclick = () => $('sheet').classList.add('hidden');
    $('pkOk').onclick = () => { $('sheet').classList.add('hidden'); done({ cond: cs, eff: ef }); };
  };
  const keepSheet = f => { const s = box.scrollTop; f(); box.scrollTop = s; };
  $('sheet').classList.remove('hidden'); draw(); box.scrollTop = 0;
}

/* ================= 起動 ================= */
function startCpu() {
  App.myName = getName(); App.mode = 'cpu'; App.me = 0;
  App.cpuLevel = Number($('cpuLevel').value) || 0; App.lastCpu = null;
  Decks.setSel($('titleDeck').value);
  setConn('CPU戦（' + (App.cpuLevel ? 'つよい' : 'ふつう') + '）', true);
  startGame([App.myName, E.cpuName(Math.random) + '(CPU)']);
}
function init() {
  buildHelp();
  $('titleFaces').innerHTML = SYSTEMS.map(s => `<figure>${portHTML(s.id, { sm: true, eager: true, sysColor: true, sizes: '56px', w: 160, h: 213 })}<figcaption>${esc(s.short)}</figcaption></figure>`).join('');
  refreshTitleDeck();
  $('inName').value = lsGet('nen_name', '') || '';
  const q = new URLSearchParams(location.search).get('room');
  if (q) { $('inRoom').value = q.toUpperCase().replace(/[^A-Z0-9]/g, ''); titleMsg('招待リンクから開きました。名前を入れて「参加する」を押してください。'); }
  $('titleDeck').onchange = e => { Decks.setSel(e.target.value); updateDeckPort('titleDeckPort', e.target.value); };
  $('btnDeck').onclick = () => openDeckBuilder('Title');
  $('btnHelp').onclick = () => $('helpModal').classList.remove('hidden');
  $('btnHelpClose').onclick = () => $('helpModal').classList.add('hidden');
  $('helpModal').onclick = e => { if (e.target === $('helpModal')) $('helpModal').classList.add('hidden'); };
  $('sheet').onclick = e => { if (e.target === $('sheet')) $('sheet').classList.add('hidden'); };
  $('btnCpu').onclick = startCpu;
  $('btnHost').onclick = () => { Decks.setSel($('titleDeck').value); hostRoom(); };
  $('btnJoin').onclick = () => { Decks.setSel($('titleDeck').value); joinRoom(); };
  $('inRoom').onkeydown = e => { if (e.key === 'Enter') joinRoom(); };
  $('btnLeave').onclick = () => { if (!App.game && !App.view || confirm('対戦をやめてタイトルに戻りますか？')) goHome(); };
  $('btnLobbyCancel').onclick = goHome;
  $('btnCopyLink').onclick = () => copyText($('lobbyLink').value);
  $('btnCopyCode').onclick = () => copyText($('lobbyCode').textContent);
  $('btnShare').onclick = () => { if (navigator.share) navigator.share({ title: '念能力デザインバトル', text: '対戦しよう！部屋コード ' + App.code, url: $('lobbyLink').value }).catch(() => {}); };
  showScreen('Title');
}
init();
})();
</script>
</body>
</html>
