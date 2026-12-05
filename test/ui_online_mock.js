const { chromium } = require('playwright-core');
const turnNo = t => { const m = /ターン (\d+)/.exec(t || ''); return m ? m[1] : '0'; };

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
  const mk = async () => { const c = await browser.newContext({ viewport: { width: 1200, height: 1000 } }); const p = await c.newPage(); await wire(c, p); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); }); return p; };
  const H = await mk(), G = await mk();
  await H.goto('file:///workspace/nen-battle/index.html');
  await H.fill('#inName', 'ホスト太郎'); await H.click('#btnHost');
  await H.waitForSelector('#screenLobby:not(.hidden)', { timeout: 20000 });
  const code = (await H.textContent('#lobbyCode')).trim();
  const link = await H.inputValue('#lobbyLink');
  console.log('room code', code, 'link', link);
  await G.goto(link);
  console.log('prefilled code:', await G.inputValue('#inRoom'));
  await G.fill('#inName', 'ゲスト花子'); await G.click('#btnJoin');
  await H.waitForSelector('#abName', { timeout: 30000 }); await G.waitForSelector('#abName', { timeout: 30000 });
  console.log('both connected, build screens up');
  const build = async (p, c, e, v) => { await p.check(`input[name=cond][value=${c}]`); await p.check(`input[name=eff][value=${e}]`); await p.check(`input[name=vow][value=${v}]`); await p.click('#btnBuild'); };
  await build(H, 'same', 'kill', 'kaijo'); await build(G, 'turn3', 'cap', 'once');
  await H.fill('#chatIn', 'よろしく'); await H.press('#chatIn', 'Enter');
  await G.fill('#chatIn', 'こちらこそ'); await G.press('#chatIn', 'Enter');
  const turn = async (p, atk) => {
    await p.waitForSelector('#btnLock, #btnRematch', { timeout: 15000 });
    if (await p.$('#btnRematch')) return false;
    if (await p.$('#slA')) await p.$eval('#slA', (el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }, String(atk));
    if (await p.$('#slF')) await p.$eval('#slF', (el) => { el.value = 10; el.dispatchEvent(new Event('input')); });
    await p.click('#btnLock'); return true;
  };
  let n = 0;
  for (let k = 0; k < 40; k++) {
    await H.waitForSelector('#btnLock, #btnRematch'); await G.waitForSelector('#btnLock, #btnRematch');
    if (await H.$('#btnRematch')) break;
    if (k === 1) { await G.selectOption('#ec', 'same'); await G.selectOption('#ee', 'kill'); await G.click('#btnExplain'); await H.waitForTimeout(500); console.log('host log shows explain:', (await H.textContent('#log')).includes('【能力説明】ゲスト花子')); }
    if (k === 2) { await H.check('#gOn'); await H.selectOption('#gc', 'turn3'); await H.selectOption('#ge', 'cap'); }
    const tH = turnNo(await H.textContent('#controls h2'));
    await Promise.all([turn(H, 5 + (k % 3)), turn(G, 3 + (k % 5))]); n++;
    await H.waitForFunction(t => !document.querySelector('#btnLock') || document.querySelector('#controls h2').textContent.indexOf('ターン ' + t + ' ') < 0, tH, { timeout: 15000 }).catch(() => {});
    await G.waitForTimeout(150);
  }
  await H.waitForSelector('#btnRematch'); await G.waitForSelector('#btnRematch', { timeout: 10000 });
  console.log('turns:', n, 'host banner:', (await H.textContent('#resultBanner')).replace(/\s+/g, ' '), '| guest banner:', (await G.textContent('#resultBanner')).replace(/\s+/g, ' '));
  console.log('guest chat:', (await G.textContent('#chat')));
  // 非公開情報がゲスト画面に漏れていないか（ホストの能力名 を入力していない→「名もなき能力」を確認、相手の条件が?のまま）
  console.log('guest sees opp fighter:', (await G.textContent('#fighters')).replace(/\s+/g, ' ').slice(0, 260));
  await H.screenshot({ path: 'shot_online_host.png', fullPage: true }); await G.screenshot({ path: 'shot_online_guest.png', fullPage: true });
  await H.click('#btnRematch'); await G.click('#btnRematch');
  await H.waitForSelector('#abName', { timeout: 10000 }); await G.waitForSelector('#abName', { timeout: 10000 });
  console.log('rematch -> both back at build screen');
  console.log('host errors', JSON.stringify(H.errs), 'guest errors', JSON.stringify(G.errs));
  await browser.close();
})().catch(e => { console.log('TEST FAIL', e.message); process.exit(1); });
