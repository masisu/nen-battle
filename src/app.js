<script id="app">
(function () {
'use strict';
const E = window.NenEngine;
const { CFG, CONDS, EFFECTS, VOWS, byId } = E;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PREFIX = 'nenbattle-hxh-';
const App = { mode: null, me: 0, game: null, view: null, peer: null, conn: null, code: null,
              cpuTimer: null, cpuLevel: 0, lastCpuBuild: null, tauntSeen: 0, tauntAt: 0, chat: [], ui: {}, ctlKey: '', logSig: '', myName: 'プレイヤー' };
window.NenApp = App;

/* ---------- 共通UI ---------- */
function showScreen(n) {
  ['Title', 'Lobby', 'Game'].forEach(s => $('screen' + s).classList.toggle('hidden', s !== n));
  $('btnLeave').classList.toggle('hidden', n === 'Title');
}
let toastTimer = null;
function toast(t) {
  const el = $('toast'); el.textContent = t; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}
function setConn(text, ok) {
  const el = $('connState');
  if (!text) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden'); el.textContent = text;
  el.classList.toggle('ok', !!ok); el.classList.toggle('ng', !ok);
}
function titleMsg(t, bad) { const el = $('titleMsg'); el.textContent = t || ''; el.style.color = bad ? 'var(--red)' : ''; }
function getName() {
  const n = $('inName').value.trim().slice(0, CFG.NAME_MAX) || 'プレイヤー';
  try { localStorage.setItem('nen_name', n); } catch (e) {}
  return n;
}
function pageUrl(params) {
  const u = new URL(location.href);
  u.search = '';
  u.hash = '';
  if (params) Object.keys(params).forEach(k => { if (params[k] != null) u.searchParams.set(k, params[k]); });
  return u.toString();
}
function goHome() { location.href = pageUrl(); }
function copyText(t) {
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(() => toast('コピーしました'), () => toast('コピーできませんでした'));
  else { const i = document.createElement('input'); i.value = t; document.body.appendChild(i); i.select(); try { document.execCommand('copy'); toast('コピーしました'); } catch (e) {} i.remove(); }
}

/* ---------- ヘルプ ---------- */
function buildHelp() {
  const rows = (arr, f) => arr.map(f).join('');
  $('helpBody').innerHTML = `
  <h2 style="color:var(--aura2)">ルール</h2>
  <p><b>目的：</b>相手のHPを0にする、または相手に誓約を破らせて勝つ。同時KOは引き分け。${CFG.MAX_TURNS}ターン終了時はHPが多い方が勝ち。</p>
  <h3>① 能力作成フェーズ（同時・非公開）</h3>
  <p>「発動条件1つ＋効果1つ＋誓約（任意）」で能力を作ります。<b>条件と誓約はポイントをくれ、効果はポイントを消費</b>します。
  基本ポイントは${CFG.BASE_POINTS}。<b>（基本＋条件＋誓約）≧ 効果のコスト</b>になる組み合わせだけ作れます。能力名も付けましょう。</p>
  <table><tr><th>発動条件</th><th>ポイント</th><th>内容</th></tr>${rows(CONDS, c => `<tr><td>${esc(c.label)}</td><td>+${c.pts}</td><td>${esc(c.desc)}</td></tr>`)}</table>
  <table><tr><th>効果</th><th>コスト</th><th>内容 / 強化</th></tr>${rows(EFFECTS, e => `<tr><td>${esc(e.label)}</td><td>${e.cost}</td><td>${esc(e.desc)}<br><span class="dim">${esc(e.boostDesc)}</span></td></tr>`)}</table>
  <table><tr><th>誓約</th><th>ポイント</th><th>内容</th></tr>${rows(VOWS, v => `<tr><td>${esc(v.label)}</td><td>+${v.pts}</td><td>${esc(v.desc)}</td></tr>`)}</table>
  <h3>② バトルフェーズ（HP${CFG.HP}）</h3>
  <ol>
   <li>毎ターン、<b>オーラ${CFG.AURA}を攻撃/防御に振り分け</b>て確定（同時公開）。ダメージ＝ max(0, 自分の攻撃 − 相手の防御)。両者に同時に適用。</li>
   <li><b>看破（任意・1ターン1回）</b>：配分と一緒に、相手の「発動条件」と「効果」を1つずつ選んで宣言できます。<b>両方当たれば相手の能力は封印</b>（発動待ちの効果も消える。誓約「看破されたら敗北」なら即敗北）。<b>外れると次ターンのオーラ−${CFG.GUESS_PENALTY}</b>。</li>
   <li><b>能力の説明（任意・1ターン1回・配分確定前）</b>：自分の能力の「条件＋効果」を相手に伝えられます。嘘でもOK。<b>内容が完全に本当なら、その能力の効果が強化</b>されます（相手には真偽がわかりません）。ただし本当のことを言えば、相手に看破されやすくなります。最後に送った説明が有効です。</li>
   <li><b>解決順：</b>配分公開 → 看破判定 → ダメージ → HP0判定 → 発動条件の判定（ターン終了時）→ 能力発動。</li>
   <li><b>発動：</b>条件を満たすと自動で発動。発動後は${CFG.COOLDOWN}ターンのクールダウン（誓約「1回限り」なら以後発動しません）。相手には<b>能力名と効果だけ</b>が見え、条件は見えません。効果は基本的に<b>次のターンから</b>効きます。</li>
   <li><b>支配（配分を決める効果）：</b>支配されたターンは自分の配分を選べません。誓約「防御最大3」は支配されても守られます。</li>
  </ol>
  <h3>③ ヒント</h3>
  <p>相手の動き・説明・発動した効果から条件を推理しましょう。チャットでの駆け引きも戦術のうちです。看破の外れ履歴はコントロール欄に表示されます。</p>`;
}

/* ---------- ホスト側ゲーム制御 ---------- */
function startGame(names) {
  App.game = E.newGame(names);
  App.chat = [];
  pushViews();
}
function pushViews() {
  const g = App.game; if (!g) return;
  onView(E.viewFor(g, 0));
  if (App.mode === 'host' && App.conn && App.conn.open) {
    try { App.conn.send({ t: 'view', view: E.viewFor(g, 1) }); } catch (e) {}
  }
  scanTaunts();
  scheduleCpu();
}
function sendErr(i, text) {
  if (i === 0) toast(text);
  else if (App.conn && App.conn.open) App.conn.send({ t: 'err', text });
}
function addChat(entry) {
  App.chat.push(entry); renderChat();
  if (App.mode === 'host' && App.conn && App.conn.open) try { App.conn.send({ t: 'chat', entry }); } catch (e) {}
}
function hostHandle(i, m) {
  const g = App.game; if (!g || !m || typeof m !== 'object') return;
  let r = { ok: true };
  switch (m.t) {
    case 'build': r = E.setBuild(g, i, m.ability); break;
    case 'explain': r = E.explain(g, i, m.cond, m.eff); break;
    case 'submit': r = E.submit(g, i, m); break;
    case 'rematch':
      E.requestRematch(g, i);
      if (App.mode === 'cpu' && g.phase === 'over') E.requestRematch(g, 1);
      if (g.phase === 'build') { App.ui = {}; App.tauntSeen = 0; }
      break;
    case 'chat': {
      const text = String(m.text == null ? '' : m.text).slice(0, 200).trim();
      if (text) {
        addChat({ from: i, name: g.players[i].name, text });
        if (App.mode === 'cpu' && i === 0 && Math.random() < 0.7)
          setTimeout(() => cpuSay('idle', true), 900 + Math.random() * 900);
      }
      return;
    }
    default: return;
  }
  if (!r.ok) sendErr(i, r.error);
  pushViews();
}
function cpuSay(cat, force) {
  if (App.mode !== 'cpu' || !App.game) return;
  const now = Date.now();
  if (!force && now - App.tauntAt < 2500) return;
  App.tauntAt = now;
  const arr = E.CPU_TAUNTS[cat] || E.CPU_TAUNTS.idle;
  addChat({ from: 1, name: App.game.players[1].name, text: arr[Math.floor(Math.random() * arr.length)] });
}
// ログの出来事に応じてCPUが一言しゃべる
function scanTaunts() {
  const g = App.game; if (App.mode !== 'cpu' || !g) return;
  let cat = null, sure = false;
  g.log.forEach(e => {
    if (e.id <= App.tauntSeen) return;
    if (e.tag === 'start') { cat = 'start'; sure = true; }
    else if (e.tag === 'guessHit') { cat = e.by === 1 ? 'cpuHit' : 'cpuSealed'; sure = true; }
    else if (e.tag === 'guessMiss') { cat = e.by === 1 ? 'cpuMiss' : 'humanMiss'; sure = false; }
    else if (e.tag === 'trigger') { cat = e.by === 1 ? 'cpuTrig' : 'humanTrig'; sure = false; }
    else if (e.tag === 'result') { cat = g.result && g.result.winner === 1 ? 'win' : (g.result && g.result.winner === 0 ? 'lose' : 'idle'); sure = true; }
  });
  App.tauntSeen = g.logSeq;
  if (cat && (sure || Math.random() < 0.5)) setTimeout(() => cpuSay(cat, sure), 600);
}
function scheduleCpu() {
  if (App.mode !== 'cpu' || !App.game || App.cpuTimer) return;
  const g = App.game, cp = g.players[1];
  if (g.phase === 'build' && !cp.ability) {
    App.cpuTimer = setTimeout(() => { App.cpuTimer = null; const ab = E.cpuBuild(Math.random, { level: App.cpuLevel, avoid: App.lastCpuBuild }); App.lastCpuBuild = ab; hostHandle(1, { t: 'build', ability: ab }); }, 700);
  } else if (g.phase === 'battle' && !cp.input) {
    App.cpuTimer = setTimeout(() => {
      App.cpuTimer = null;
      const gg = App.game; if (!gg || gg.phase !== 'battle' || gg.players[1].input) return;
      const act = E.cpuAct(gg, 1, Math.random, App.cpuLevel);
      if (Math.random() < 0.12) cpuSay('idle');
      if (act.explain) hostHandle(1, { t: 'explain', cond: act.explain.cond, eff: act.explain.eff });
      hostHandle(1, Object.assign({ t: 'submit' }, act.submit));
    }, 1000 + Math.random() * 1400);
  }
}
// ビューを受け取る（ホスト自身／ゲスト共通）
function onView(v) { App.view = v; showScreen('Game'); render(); }

/* ---------- 送信（クライアント → ホスト） ---------- */
function send(m) {
  if (App.mode === 'guest') { if (App.conn && App.conn.open) App.conn.send(m); else toast('接続が切れています'); }
  else hostHandle(0, m);
}

/* ---------- オンライン ---------- */
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const genCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
function needPeer() {
  if (window.__peerFail || typeof Peer === 'undefined') { titleMsg('PeerJSを読み込めませんでした（ネット接続を確認してください）。CPU対戦は遊べます。', true); return false; }
  return true;
}
function hostRoom() {
  if (!needPeer()) return;
  App.myName = getName(); titleMsg('部屋を作成中…');
  const attempt = n => {
    const code = genCode(); const peer = new Peer(PREFIX + code);
    let opened = false;
    peer.on('open', () => {
      opened = true; App.peer = peer; App.code = code; App.mode = 'host'; App.me = 0;
      const link = pageUrl({ room: code });
      $('lobbyCode').textContent = code; $('lobbyLink').value = link;
      $('lobbyHint').textContent = location.protocol === 'file:'
        ? '※ローカルファイルを開いています。リンクは同じPC内でしか使えません。友達には「部屋コード」を伝え、友達も同じHTMLファイルを開いてコードを入力してください。'
        : 'このリンクを送るだけで友達が参加できます（コードを入力しても参加可）。';
      showScreen('Lobby'); setConn('相手未接続', false);
    });
    peer.on('connection', onGuestConn);
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) {} });
    peer.on('error', err => {
      if (!opened && err.type === 'unavailable-id' && n < 6) { try { peer.destroy(); } catch (e) {} return attempt(n + 1); }
      if (!opened) titleMsg('部屋を作れませんでした：' + (err.type || err.message), true);
      else toast('通信エラー：' + (err.type || err.message));
    });
  };
  attempt(0);
}
function onGuestConn(conn) {
  conn.on('data', d => hostRecv(conn, d));
  conn.on('close', () => {
    if (App.conn === conn) { App.conn = null; setConn('相手が切断中', false); toast('相手との接続が切れました（再接続を待てます）'); }
  });
  conn.on('error', () => {});
}
function hostRecv(conn, d) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'hello') {
    if (App.conn && App.conn.open && App.conn !== conn) { try { conn.send({ t: 'full' }); } catch (e) {} setTimeout(() => conn.close(), 400); return; }
    App.conn = conn;
    const gname = String(d.name == null ? '' : d.name).trim().slice(0, CFG.NAME_MAX) || 'ゲスト';
    conn.send({ t: 'welcome', chat: App.chat });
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
  const to = setTimeout(() => fail('部屋に接続できませんでした（コードが違うか、ホストが退室しています）'), 15000);
  peer.on('error', err => {
    if (err.type === 'peer-unavailable') { clearTimeout(to); fail('その部屋コードは見つかりません'); }
    else if (!done) { clearTimeout(to); fail('接続エラー：' + (err.type || err.message)); }
    else toast('通信エラー：' + (err.type || err.message));
  });
  peer.on('open', () => {
    const conn = peer.connect(PREFIX + code, { reliable: true }); App.conn = conn;
    conn.on('open', () => { conn.send({ t: 'hello', name: App.myName }); });
    conn.on('data', d => {
      if (!d || typeof d !== 'object') return;
      if (d.t === 'welcome') { done = true; clearTimeout(to); App.chat = Array.isArray(d.chat) ? d.chat : []; setConn('ホストに接続中', true); renderChat(); }
      else if (d.t === 'view') onView(d.view);
      else if (d.t === 'chat') { App.chat.push(d.entry); renderChat(); }
      else if (d.t === 'err') toast(d.text);
      else if (d.t === 'full') fail('その部屋はすでに満員です');
    });
    conn.on('close', () => { if (!done) return fail('接続が閉じられました'); setConn('接続が切れました', false); toast('ホストとの接続が切れました'); });
    conn.on('error', () => {});
  });
}

/* ---------- レンダリング ---------- */
function render() {
  const v = App.view; if (!v) return;
  const online = App.mode !== 'cpu';
  $('chatNote').textContent = online ? '' : '（CPUがたまに返事します）';
  // バナー
  const rb = $('resultBanner');
  if (v.result) {
    const cls = v.result.who === 'you' ? 'win' : (v.result.who === 'opp' ? 'lose' : '');
    const t = v.result.who === 'you' ? '勝利！' : (v.result.who === 'opp' ? '敗北…' : '引き分け');
    rb.innerHTML = `<div class="banner ${cls}"><div class="t">${t}</div><div>${esc(v.result.reason)}</div></div>`;
  } else rb.innerHTML = '';
  $('fighters').innerHTML = fighterHTML(v.you, true, v) + fighterHTML(v.opp, false, v);
  renderAbility(v);
  // ターンが変わったら入力状態をリセット
  const sig = v.phase === 'build' ? 'build' : 'T' + v.turn;
  if (App.ui.sig !== sig) { const b = App.ui.build; App.ui = { sig, build: sig === 'build' ? b : undefined }; }
  const key = [v.phase, v.turn, v.you.locked, v.youControlled, v.youControlling, v.you.explained, v.you.built, v.opp.sealed, v.you.avail,
               v.rematch.you, v.rematch.opp, v.you.knows.cond, v.you.knows.eff, v.you.failed.length, v.result ? 1 : 0].join('|');
  if (key !== App.ctlKey) { App.ctlKey = key; renderControls(v); }
  // ログ
  const last = v.log.length ? v.log[v.log.length - 1].id : 0;
  const lsig = v.log.length + ':' + last;
  if (lsig !== App.logSig) {
    App.logSig = lsig; const box = $('log');
    box.innerHTML = v.log.map(e => `<div class="le ${esc(e.kind)}">${esc(e.text)}</div>`).join('');
    box.scrollTop = box.scrollHeight;
  }
}
function fighterHTML(f, isYou, v) {
  const pct = Math.max(0, f.hp) / CFG.HP * 100;
  const cells = [];
  for (let i = 0; i < CFG.AURA; i++) {
    const eff = f.cap - f.pen;
    cells.push(i < eff ? '<b class="on"></b>' : (i < f.cap ? '<b class="lost" title="看破失敗のペナルティ"></b>' : '<b style="opacity:.25" title="上限ダウンで失われた"></b>'));
  }
  const chips = [];
  if (f.sealed) chips.push('<span class="chip bad">能力封印</span>');
  if (f.pen > 0) chips.push(`<span class="chip warn">オーラ−${f.pen}（看破失敗）</span>`);
  let body = '';
  if (isYou) {
    if (f.cd > 0) chips.push(`<span class="chip">クールダウン ${f.cd}</span>`);
    if (f.ability && f.ability.vow === 'once' && f.used >= 1) chips.push('<span class="chip">使用済み</span>');
    if (f.mult > 1) chips.push(`<span class="chip good">次の攻撃 ×${f.mult}</span>`);
    if (f.nullT > 0) chips.push(`<span class="chip good">被ダメージ0（残${f.nullT}）</span>`);
    if (f.ctrl > 0) chips.push(`<span class="chip good">相手の配分を決める（残${f.ctrl}）</span>`);
    if (v.youControlled) chips.push('<span class="chip bad">配分を支配されている</span>');
    if (v.phase === 'battle') chips.push(`<span class="chip">${f.locked ? '確定済み' : '入力中'}</span>`);
  } else {
    if (v.youControlling) chips.push('<span class="chip good">あなたが支配中</span>');
    if (v.phase === 'battle') chips.push(`<span class="chip ${f.locked ? 'warn' : ''}">${f.locked ? '確定済み' : '考え中…'}</span>`);
    const cond = f.knownCond ? byId(CONDS, f.knownCond).label : null, eff = f.knownEff ? byId(EFFECTS, f.knownEff).label : null;
    body = `<dl class="kv" style="margin-top:8px">
      <dt>能力名</dt><dd>${f.abilityName ? '『' + esc(f.abilityName) + '』' : '<span class="dim">？（発動で判明）</span>'}</dd>
      <dt>発動条件</dt><dd>${cond ? '<b style="color:var(--aura2)">' + esc(cond) + '</b>（判明）' : '<span class="dim">？</span>'}</dd>
      <dt>効果</dt><dd>${eff ? '<b style="color:var(--aura2)">' + esc(eff) + '</b>（判明）' : '<span class="dim">？</span>'}</dd>
      <dt>相手の自称</dt><dd>${f.claim ? '条件『' + esc(byId(CONDS, f.claim.cond).label) + '』／効果『' + esc(byId(EFFECTS, f.claim.eff).label) + '』<span class="dim small">（嘘かも）</span>' : '<span class="dim">なし</span>'}</dd></dl>`;
  }
  return `<div class="fighter ${isYou ? 'you' : 'opp'}"><div class="aura-glow"></div>
    <div class="nm">${esc(f.name)}<span class="tag">${isYou ? 'あなた' : '相手'}</span></div>
    <div class="bar"><i style="width:${pct}%;background-size:${Math.max(100, 300 - pct * 2)}% 100%;background-position:${100 - pct}% 0"></i></div>
    <div class="split" style="font-size:16px"><span>HP ${Math.max(0, f.hp)} / ${CFG.HP}</span><span class="dim small">オーラ ${Math.max(1, f.cap - f.pen)}（上限${f.cap}）</span></div>
    <div class="aurabar">${cells.join('')}</div><div class="chips">${chips.join('')}</div>${body}</div>`;
}
function renderAbility(v) {
  const el = $('abilityPanel'), a = v.you.ability;
  if (!a) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const c = byId(CONDS, a.cond), e = byId(EFFECTS, a.eff), vw = a.vow ? byId(VOWS, a.vow) : null;
  el.innerHTML = `<h2>あなたの能力（相手には非公開）</h2><dl class="kv">
    <dt>能力名</dt><dd><b>『${esc(a.name)}』</b>${v.you.sealed ? ' <span class="chip bad">封印済み</span>' : ''}</dd>
    <dt>発動条件</dt><dd>${esc(c.label)} <span class="dim small">― ${esc(c.desc)}</span></dd>
    <dt>効果</dt><dd>${esc(e.label)} <span class="dim small">― ${esc(e.desc)} ${esc(e.boostDesc)}</span></dd>
    <dt>誓約</dt><dd>${vw ? esc(vw.label) + ' <span class="dim small">― ' + esc(vw.desc) + '</span>' : '<span class="dim">なし</span>'}</dd>
    <dt>あなたの説明</dt><dd>${v.you.claim ? '条件『' + esc(byId(CONDS, v.you.claim.cond).label) + '』／効果『' + esc(byId(EFFECTS, v.you.claim.eff).label) + '』' +
      (v.you.claim.cond === a.cond && v.you.claim.eff === a.eff ? ' <span class="chip good">本当（強化有効）</span>' : ' <span class="chip warn">嘘（強化なし）</span>') : '<span class="dim">まだ説明していない</span>'}</dd></dl>`;
}

/* --- コントロール欄 --- */
function optHTML(arr, sel) { return arr.map(x => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.label)}</option>`).join(''); }
function renderControls(v) {
  const el = $('controls');
  if (v.phase === 'build') return renderBuild(el, v);
  if (v.phase === 'over') {
    el.innerHTML = `<h2>対戦終了</h2><p class="dim">ログの最後に両者の能力が公開されています。</p>
      <div class="row"><button id="btnRematch" class="primary" ${v.rematch.you ? 'disabled' : ''}>${v.rematch.you ? '再戦を希望済み' : '再戦する'}</button>
      <span class="note">${v.rematch.opp && !v.rematch.you ? '相手が再戦を希望しています！' : (v.rematch.you ? '相手の返事を待っています…' : '新しい能力を作り直して再対戦します')}</span></div>`;
    $('btnRematch').onclick = () => { send({ t: 'rematch' }); };
    return;
  }
  renderTurn(el, v);
}
function renderBuild(el, v) {
  if (v.you.built) {
    el.innerHTML = `<h2>能力作成</h2><p class="pulse">能力を確定しました。相手の完成を待っています…</p>`; return;
  }
  const u = App.ui.build = App.ui.build || { name: '', cond: null, eff: null, vow: null };
  const card = (grp, x, sign, extra) => `<label class="card ${u[grp] === x.id ? 'sel' : ''}" data-grp="${grp}"><input type="radio" name="${grp}" value="${x.id}" ${u[grp] === x.id ? 'checked' : ''}>
    <span class="pt ${sign > 0 ? 'plus' : 'minus'}">${sign > 0 ? '+' : '−'}${sign > 0 ? x.pts : x.cost}</span><b>${esc(x.label)}</b>${extra || ''}<small>${esc(x.desc)}${x.boostDesc ? '<br>' + esc(x.boostDesc) : ''}</small></label>`;
  el.innerHTML = `<h2>① 能力を作る（相手と同時・非公開）</h2>
    <div class="row"><label for="abName">能力名</label><input id="abName" type="text" class="grow" maxlength="${CFG.NAME_MAX}" placeholder="例：無明の鎖（${CFG.NAME_MAX}文字まで）" value="${esc(u.name)}"></div>
    <h3>発動条件を1つ選ぶ（厳しいほどポイントをもらえる）</h3><div class="cards">${CONDS.map(x => card('cond', x, 1)).join('')}</div>
    <h3>効果を1つ選ぶ（ポイントを消費）</h3><div class="cards">${EFFECTS.map(x => card('eff', x, -1, x.needVow ? ' <span class="chip bad">誓約必須</span>' : '')).join('')}</div>
    <h3>誓約（任意・破ると即敗北のかわりに大ポイント）</h3><div class="cards">
      <label class="card ${!u.vow ? 'sel' : ''}" data-grp="vow"><input type="radio" name="vow" value="" ${!u.vow ? 'checked' : ''}><b>誓約なし</b><small>リスクなし。ポイントは増えません。</small></label>
      ${VOWS.map(x => card('vow', x, 1)).join('')}</div>
    <div id="budget" class="budget"></div>
    <button id="btnBuild" class="primary">この能力で確定する</button>`;
  const upd = () => {
    el.querySelectorAll('.card').forEach(c => { const r = c.querySelector('input'); c.classList.toggle('sel', r.checked); });
    const ev = E.evalBuild({ cond: u.cond, eff: u.eff, vow: u.vow });
    const c = u.cond ? byId(CONDS, u.cond) : null, e = u.eff ? byId(EFFECTS, u.eff) : null, vw = u.vow ? byId(VOWS, u.vow) : null;
    $('budget').innerHTML = `基本 ${CFG.BASE_POINTS} ＋ 条件 ${c ? '+' + c.pts : '?'} ＋ 誓約 ${vw ? '+' + vw.pts : '0'} ＝ <b>${ev.total}</b> ポイント　／　効果コスト <b>${e ? e.cost : '?'}</b>　→　残り <b class="${ev.remain >= 0 ? 'ok' : 'ng'}">${e ? ev.remain : '—'}</b>` +
      (ev.errors.length ? '<br><span class="ng">' + ev.errors.map(esc).join(' / ') + '</span>' : '<br><span class="ok">この能力で確定できます</span>');
    $('btnBuild').disabled = !ev.ok;
  };
  el.querySelectorAll('input[type=radio]').forEach(r => r.onchange = () => { u[r.name] = r.value || null; upd(); });
  $('abName').oninput = e => { u.name = e.target.value; };
  $('btnBuild').onclick = () => {
    $('btnBuild').disabled = true;
    send({ t: 'build', ability: { name: u.name, cond: u.cond, eff: u.eff, vow: u.vow } });
  };
  upd();
}
function renderTurn(el, v) {
  const u = App.ui, y = v.you, o = v.opp;
  const vow = y.ability && y.ability.vow;
  const av = y.avail, minA = vow === 'def3' ? Math.max(0, av - CFG.VOW_DEF_MAX) : 0;
  if (u.attack == null) u.attack = Math.min(av, Math.max(minA, Math.round(av / 2)));
  u.attack = Math.min(av, Math.max(minA, u.attack));
  if (u.forced == null) u.forced = o.avail;
  if (u.gc === undefined) u.gc = o.knownCond || CONDS[0].id;
  if (u.ge === undefined) u.ge = o.knownEff || EFFECTS[0].id;
  if (u.ec === undefined) u.ec = CONDS[0].id;
  if (u.ee === undefined) u.ee = EFFECTS[0].id;
  let h = `<h2>ターン ${v.turn} / ${v.maxTurns}　— 配分・看破・説明</h2>`;
  if (y.locked) {
    h += `<p class="pulse">配分を確定しました。相手の入力を待っています…</p>`;
    el.innerHTML = h; return;
  }
  // 配分
  if (v.youControlled) h += `<div class="badbox">相手の能力により、このターンの配分は<b>相手に決められます</b>。（看破・説明はできます）</div>`;
  else {
    h += `<div class="split"><span class="a">攻撃 <span id="vA">${u.attack}</span></span><span class="d">防御 <span id="vD">${av - u.attack}</span></span></div>
      <input id="slA" type="range" min="0" max="${av}" step="1" value="${u.attack}">
      <div class="note">使えるオーラ：${av}（上限${y.cap}${y.pen ? '、看破失敗で−' + y.pen : ''}）　ダメージ＝自分の攻撃 − 相手の防御</div>`;
    if (vow === 'def3') h += `<div class="warnbox">誓約「防御最大${CFG.VOW_DEF_MAX}」：攻撃は ${minA} 以上に自動制限されます。</div>`;
  }
  if (v.youControlling) {
    h += `<div class="sect"><b style="color:var(--green)">支配発動中：</b>相手の配分をあなたが決めます。
      <div class="split"><span class="a">相手の攻撃 <span id="fA">${u.forced}</span></span><span class="d">相手の防御 <span id="fD">${o.avail - u.forced}</span></span></div>
      <input id="slF" type="range" min="0" max="${o.avail}" step="1" value="${u.forced}">
      <div class="note">相手のオーラは ${o.avail}。相手の防御を薄くして自分の攻撃を通すか、攻撃を抑えて被害を減らすか…。</div></div>`;
  }
  // 看破
  h += `<div class="sect"><label><input type="checkbox" id="gOn" ${u.gOn ? 'checked' : ''} ${o.sealed ? 'disabled' : ''}> <b>看破を宣言する</b>
    <span class="dim small">（当たれば相手の能力を封印／外れると次ターンのオーラ−${CFG.GUESS_PENALTY}）</span></label>`;
  if (o.sealed) h += `<div class="note">相手の能力はすでに封印されています。</div>`;
  else {
    h += `<div id="gBox" class="${u.gOn ? '' : 'hidden'}"><div class="row"><span class="dim small">条件</span><select id="gc" class="grow">${optHTML(CONDS, u.gc)}</select></div>
      <div class="row"><span class="dim small">効果</span><select id="ge" class="grow">${optHTML(EFFECTS, u.ge)}</select></div>
      <div id="gWarn"></div></div>`;
    if (o.knownCond || o.knownEff) h += `<div class="note" style="color:var(--aura2)">判明している情報：${o.knownCond ? '条件＝' + esc(byId(CONDS, o.knownCond).label) : ''} ${o.knownEff ? '／効果＝' + esc(byId(EFFECTS, o.knownEff).label) : ''}</div>`;
    if (y.failed.length) h += `<div class="note">外れた看破（${y.failed.length}回）：${y.failed.map(f => { const [c, e] = f.split('|'); return esc(byId(CONDS, c).label) + '×' + esc(byId(EFFECTS, e).label); }).join('、')}</div>`;
  }
  h += `</div>`;
  // 説明
  h += `<div class="sect"><b>能力の説明</b> <span class="dim small">（1ターン1回・送信は即時。完全に本当なら効果が強化／嘘なら無し。相手には真偽が分かりません）</span>`;
  if (y.explained) h += `<div class="note">このターンはすでに説明しました。</div>`;
  else h += `<div class="row"><span class="dim small">条件</span><select id="ec" class="grow">${optHTML(CONDS, u.ec)}</select></div>
    <div class="row"><span class="dim small">効果</span><select id="ee" class="grow">${optHTML(EFFECTS, u.ee)}</select></div>
    <div class="row"><button id="btnTrue">自分の本当の能力を入れる</button><button id="btnExplain">相手に説明する</button></div>`;
  h += `</div>
    <div class="sect"><button id="btnLock" class="primary" style="width:100%;font-size:17px;padding:12px">配分を確定する</button></div>`;
  el.innerHTML = h;
  // イベント
  const sl = $('slA');
  if (sl) sl.oninput = () => {
    let a = Number(sl.value); if (a < minA) { a = minA; sl.value = a; }
    u.attack = a; $('vA').textContent = a; $('vD').textContent = av - a;
  };
  const sf = $('slF');
  if (sf) sf.oninput = () => { u.forced = Number(sf.value); $('fA').textContent = u.forced; $('fD').textContent = o.avail - u.forced; };
  const updWarn = () => {
    const w = $('gWarn'); if (!w) return;
    w.innerHTML = y.failed.includes(u.gc + '|' + u.ge) ? '<div class="warnbox">この組み合わせは以前に外れています。</div>' : '';
  };
  if ($('gOn')) $('gOn').onchange = e => { u.gOn = e.target.checked; $('gBox') && $('gBox').classList.toggle('hidden', !u.gOn); updWarn(); };
  if ($('gc')) { $('gc').onchange = e => { u.gc = e.target.value; updWarn(); }; $('ge').onchange = e => { u.ge = e.target.value; updWarn(); }; updWarn(); }
  if ($('ec')) {
    $('ec').onchange = e => { u.ec = e.target.value; }; $('ee').onchange = e => { u.ee = e.target.value; };
    $('btnTrue').onclick = () => { u.ec = y.ability.cond; u.ee = y.ability.eff; $('ec').value = u.ec; $('ee').value = u.ee; };
    $('btnExplain').onclick = () => { $('btnExplain').disabled = true; send({ t: 'explain', cond: u.ec, eff: u.ee }); };
  }
  $('btnLock').onclick = () => {
    $('btnLock').disabled = true;
    const m = { t: 'submit', attack: v.youControlled ? null : u.attack };
    if (v.youControlling) m.forced = u.forced;
    if (u.gOn && !o.sealed) m.guess = { cond: u.gc, eff: u.ge };
    send(m);
  };
}

/* --- チャット --- */
function renderChat() {
  const box = $('chat');
  box.innerHTML = App.chat.map(c => `<div class="cm ${c.from === App.me ? 'me' : ''}"><span class="who">${esc(c.name)}</span>：${esc(c.text)}</div>`).join('');
  box.scrollTop = box.scrollHeight;
}
function sendChat() {
  const i = $('chatIn'); const t = i.value.trim(); if (!t) return;
  i.value = ''; send({ t: 'chat', text: t });
}

/* ---------- 起動 ---------- */
function startCpu() {
  App.myName = getName(); App.mode = 'cpu'; App.me = 0;
  App.cpuLevel = Number($('cpuLevel').value) || 0; App.lastCpuBuild = null; App.tauntSeen = 0;
  setConn('CPU戦（' + (App.cpuLevel ? 'つよい' : 'ふつう') + '）', true);
  startGame([App.myName, E.cpuName(Math.random) + '(CPU)']);
}
function init() {
  buildHelp();
  try { $('inName').value = localStorage.getItem('nen_name') || ''; } catch (e) {}
  const q = new URLSearchParams(location.search).get('room');
  if (q) { $('inRoom').value = q.toUpperCase(); titleMsg('招待リンクから開きました。名前を入れて「参加する」を押してください。'); }
  $('btnHelp').onclick = () => $('helpModal').classList.remove('hidden');
  $('btnHelpClose').onclick = () => $('helpModal').classList.add('hidden');
  $('helpModal').onclick = e => { if (e.target === $('helpModal')) $('helpModal').classList.add('hidden'); };
  $('btnCpu').onclick = startCpu;
  $('btnHost').onclick = hostRoom;
  $('btnJoin').onclick = joinRoom;
  $('inRoom').onkeydown = e => { if (e.key === 'Enter') joinRoom(); };
  $('btnLeave').onclick = () => { if (!App.game || confirm('対戦をやめてタイトルに戻りますか？')) goHome(); };
  $('btnLobbyCancel').onclick = () => { goHome(); };
  $('btnCopyLink').onclick = () => copyText($('lobbyLink').value);
  $('btnCopyCode').onclick = () => copyText($('lobbyCode').textContent);
  $('chatSend').onclick = sendChat;
  $('chatIn').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) sendChat(); };
  const revealChat = () => {
    const el = $('chatIn');
    if (!el) return;
    try { el.scrollIntoView({ block: 'end', behavior: 'smooth' }); } catch (e) { el.scrollIntoView(false); }
  };
  $('chatIn').addEventListener('focus', () => setTimeout(revealChat, 350));
  if (window.visualViewport) {
    visualViewport.addEventListener('resize', () => {
      if (document.activeElement === $('chatIn')) revealChat();
    });
  }
  showScreen('Title');
}
init();
})();
</script>
</body>
</html>
