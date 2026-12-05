const { chromium } = require('playwright-core');

const MOCK = `
(function(){
 class Conn{ constructor(local,remote){this.local=local;this.remote=remote;this.open=false;this.h={};}
  on(e,f){(this.h[e]=this.h[e]||[]).push(f)} _e(e,a){(this.h[e]||[]).forEach(f=>f(a))}
  _open(){this.open=true;this._e('open')}
  send(d){ window.__tx(this.remote,this.local,JSON.parse(JSON.stringify(d))) }
  close(){this.open=false;this._e('close');} }
 window.Peer = class Peer{ constructor(id){ this.id=id||('guest-'+Math.random().toString(36).slice(2)); this.h={}; this.conns={}; this.open=false; window.__reg(this.id); window.__peerMock=this; setTimeout(()=>{this.open=true;this._e('open',this.id)},50);}
  on(e,f){(this.h[e]=this.h[e]||[]).push(f)} _e(e,a){(this.h[e]||[]).forEach(f=>f(a))}
  connect(dest){ const c=new Conn(this.id,dest); this.conns[dest]=c; window.__tx(dest,this.id,{__connect:true}); setTimeout(()=>c._open(),80); return c; }
  destroy(){} reconnect(){} };
 window.__rx=function(from,data){ const p=window.__peerMock; if(data&&data.__connect){ const c=new Conn(p.id,from); p.conns[from]=c; p._e('connection',c); setTimeout(()=>c._open(),20); } else { const c=p.conns[from]; if(c) c._e('data',data); } };
})();`;
const registry = {};
async function wire(ctx, page) {
  await ctx.route('**/peerjs.min.js', r => r.fulfill({ contentType: 'text/javascript', body: MOCK }));
  await page.exposeFunction('__reg', id => { registry[id] = page; });
  await page.exposeFunction('__tx', (to, from, data) => { const t = registry[to]; if (t) setImmediate(() => t.evaluate(([f, d]) => window.__rx(f, d), [from, data]).catch(() => {})); });
}
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const mk = async () => { const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); const p = await c.newPage(); await wire(c, p); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); }); return p; };
  const H = await mk(), G = await mk();
  const rx = []; // ゲストが受け取った全メッセージ（秘密漏れチェック用）
  await G.exposeFunction('__log', d => rx.push(d));
  await G.addInitScript(() => { const iv = setInterval(() => { if (window.__rx && !window.__rx.__w) { const o = window.__rx; window.__rx = (f, d) => { window.__log(JSON.stringify(d)); o(f, d); }; window.__rx.__w = 1; clearInterval(iv); } }, 5); });
  await H.goto('file:///workspace/nen-battle/index.html');
  await H.fill('#inName', 'ホスト太郎'); await H.tap('#btnHost');
  await H.waitForSelector('#screenLobby:not(.hidden)', { timeout: 20000 });
  const code = (await H.textContent('#lobbyCode')).trim();
  const link = await H.inputValue('#lobbyLink');
  console.log('room code', code, 'link', link);
  await G.goto(link);
  console.log('prefilled code:', await G.inputValue('#inRoom'));
  await G.fill('#inName', 'ゲスト花子'); await G.tap('#btnJoin');
  await H.waitForSelector('#bReady', { timeout: 30000 }); await G.waitForSelector('#bReady', { timeout: 30000 });
  console.log('both connected, build screens up');
  const build = async (p, name, deck, c, e, v) => { await p.selectOption('#bDeck', deck); await p.waitForSelector('#bReady'); await p.fill('#abName', name); await p.tap(`input[name=cond][value=${c}]`); await p.tap(`input[name=eff][value=${e}]`); await p.tap(`input[name=vow][value=${v}]`); await p.tap('#bReady'); };
  await build(H, 'ヒミツノワザ', 'p_kyouka', 'ken2', 'kill', 'kaijo');
  await build(G, 'ゲストの技', 'p_gugenka', 'noatk', 'heal', 'once');
  // スタンプ
  await H.waitForSelector('#stamps button'); await H.tap('#stamps button >> nth=0');
  await G.waitForSelector('#stamps button'); await G.tap('#stamps button >> nth=5');
  const turnOf = p => p.evaluate(() => (document.querySelector('#colMain').innerText.match(/ターン (\d+)/) || [])[1]);
  const playTurn = async (p, k, guess) => {
    await p.waitForSelector('#btnLock, #btnRematch', { timeout: 20000 });
    if (await p.$('#btnRematch')) return false;
    for (let n = 0; n < 3; n++) {
      const cs = await p.$$('#hand .nc:not(.sel):not(.dis)'); if (!cs.length) break;
      await cs[(k + n) % cs.length].tap();
      if (await p.$('#sheet:not(.hidden)')) {
        if (guess) { await p.tap(`#sheet input[name=pkc][value=${guess[0]}]`); await p.tap(`#sheet input[name=pke][value=${guess[1]}]`); }
        else { await p.tap('#sheet input[name=pkc][value=turn3]'); await p.tap('#sheet input[name=pke][value=peek]'); }
        await p.tap('#pkOk');
      }
    }
    await p.tap('#btnLock'); return true;
  };
  let n = 0;
  for (let k = 0; k < 40; k++) {
    await H.waitForSelector('#btnLock, #btnRematch', { timeout: 20000 }); await G.waitForSelector('#btnLock, #btnRematch', { timeout: 20000 });
    if (await H.$('#btnRematch')) break;
    const t = await turnOf(H);
    await Promise.all([playTurn(H, k), playTurn(G, k + 1, k >= 1 ? ['ken2', 'kill'] : null)]); n++;
    await H.waitForFunction(t => !document.querySelector('#btnLock') || (document.querySelector('#colMain').innerText.match(/ターン (\d+)/) || [])[1] !== t, t, { timeout: 20000 }).catch(() => {});
    await G.waitForTimeout(200);
  }
  await H.waitForSelector('#btnRematch', { timeout: 20000 }); await G.waitForSelector('#btnRematch', { timeout: 20000 });
  const hb = (await H.textContent('#resultBanner')).replace(/\s+/g, ' '), gb = (await G.textContent('#resultBanner')).replace(/\s+/g, ' ');
  console.log('turns:', n, '| host:', hb, '| guest:', gb);
  const hostLog = await H.textContent('#log'), guestLog = await G.textContent('#log');
  console.log('guest log mentions 看破:', /看破/.test(guestLog), '| host log mentions 看破:', /看破/.test(hostLog));
  // 秘密漏れチェック：対戦中（over以前）にゲストへ届いたビューにホストの能力名・条件・デッキ系統・手札がない
  const during = rx.map(s => JSON.parse(s)).filter(d => d.t === 'view' && d.view.phase !== 'over');
  const leak = during.some(d => { const o = JSON.stringify(d.view.opp); return o.includes('ヒミツノワザ') || o.includes('"ken2"') || o.includes('kaijo') || o.includes('"hand"') || o.includes('"draw"') || o.includes('"p_kyouka"'); });
  const stampSeen = rx.some(s => s.includes('"stamp"'));
  console.log('views received during battle:', during.length, 'leak:', leak, 'stamp relayed:', stampSeen);
  await H.screenshot({ path: 'shot_online_host.png' }); await G.screenshot({ path: 'shot_online_guest.png' });
  await H.tap('#btnRematch'); await G.tap('#btnRematch');
  await H.waitForSelector('#bReady', { timeout: 10000 }); await G.waitForSelector('#bReady', { timeout: 10000 });
  console.log('rematch -> both back at build screen');
  console.log('host errors', JSON.stringify(H.errs), 'guest errors', JSON.stringify(G.errs));
  await browser.close();
  if (leak || H.errs.length || G.errs.length || !stampSeen) process.exit(1);
})().catch(e => { console.log('TEST FAIL', e.message); process.exit(1); });
