// スマホ（390x844・タッチ）でデッキ編成 → CPU戦を最後まで → 再戦
const { chromium } = require('playwright-core');
const SHOTS = process.env.NEN_DESKTOP ? __dirname + '/desk' : '/workspace/nen-battle-shots';
require('fs').mkdirSync(SHOTS, { recursive: true });
const LEVEL = process.argv[2] || '0';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const DESK = !!process.env.NEN_DESKTOP;
  const ctx = DESK ? await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true }) : await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', d => d.accept());
  const overflow = async label => {
    const o = await page.evaluate(() => { const w = document.documentElement.clientWidth; const bad = []; document.querySelectorAll('body *').forEach(e => { const r = e.getBoundingClientRect(); if (r.width && r.right > w + 1 && !e.closest('.hand,.revrow,.filters')) bad.push((e.id || e.className || e.tagName) + ':' + Math.round(r.right)); }); return { sw: document.documentElement.scrollWidth, w, bad: bad.slice(0, 5) }; });
    if (o.sw > o.w + 1 || o.bad.length) errors.push('overflow at ' + label + ' ' + JSON.stringify(o));
  };
  const waitImgs = async label => {
    await page.waitForFunction(() => [...document.images].filter(i => i.offsetParent !== null || i.getClientRects().length).every(i => i.complete && i.naturalWidth > 0), { timeout: 15000 });
    await page.waitForTimeout(200);
    const broken = await page.evaluate(() => [...document.images].filter(i => (i.offsetParent !== null || i.getClientRects().length) && !i.naturalWidth).map(i => i.currentSrc || i.src));
    if (broken.length) errors.push('broken images at ' + label + ': ' + broken.join(','));
  };
  await page.goto(process.env.NEN_URL || 'file:///workspace/nen-battle/index.html');
  await page.waitForSelector('#titleFaces img');
  await waitImgs('title');
  await overflow('title');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: SHOTS + '/title.png' });
  await page.fill('#inName', 'マサ');
  // ---- デッキ編成 ----
  await page.tap('#btnDeck');
  await page.waitForSelector('#dbPick');
  await page.waitForSelector('.sysgrid img');
  await waitImgs('deck');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: SHOTS + '/deckbuilder.png' });
  await overflow('deck');
  await page.tap('#dbNew');
  await page.tap('[data-sys=housyutsu]');
  await page.tap('[data-f=all]');
  for (let k = 0; k < 40; k++) {
    const t = await page.textContent('.deckbar b');
    if (t.startsWith('20')) break;
    const btn = await page.$('[data-inc]:not([disabled])');
    if (!btn) break;
    await btn.tap();
  }
  const cnt = await page.textContent('.deckbar b');
  await page.fill('#dbName', 'テスト放出');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: SHOTS + '/deckbuilder-filled.png' });
  await page.tap('#dbSave');
  await page.waitForSelector('#screenTitle:not(.hidden)');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('nen_decks_v2') || '[]').map(d => d.name + ':' + d.sys));
  const titleDeck = await page.$eval('#titleDeck', s => s.options[s.selectedIndex].text);
  console.log('deck count', cnt, 'saved', saved, 'title select', titleDeck);
  // ---- CPU戦 ----
  await page.selectOption('#cpuLevel', LEVEL);
  await page.tap('#btnCpu');
  for (let round = 0; round < 2; round++) {
    await page.waitForSelector('#bReady', { timeout: 10000 });
    await overflow('build');
    await page.tap('.opt input[name=cond][value=noatk]');
    await page.tap('.opt input[name=eff][value=heal]');
    if (round === 0) await page.tap('.opt input[name=vow][value=once]');
    if (round === 1) await page.selectOption('#bDeck', 'p_gugenka').then(() => page.waitForSelector('#bReady'));
    if (round === 1) { await page.tap('.opt input[name=cond][value=turn3]'); await page.tap('.opt input[name=eff][value=double]'); }
    await page.tap('#bReady');
    let turns = 0, shot = false, picks = 0;
    for (let k = 0; k < 40; k++) {
      await page.waitForSelector('#btnLock, #btnRematch', { timeout: 20000 });
      if (await page.$('#btnRematch')) break;
      turns++;
      const turnTxt = await page.evaluate(() => (document.querySelector('#hand') ? document.querySelector('#colMain').innerText.match(/ターン (\d+)/) || [] : [])[1]);
      // 選べるカードを最大3枚タップ（看破・説明はシートで選ぶ）
      for (let n = 0; n < 3; n++) {
        const cands = await page.$$('#hand .nc:not(.sel):not(.dis)');
        if (!cands.length) break;
        await cands[Math.floor(Math.random() * cands.length)].tap();
        if (await page.$('#sheet:not(.hidden)')) {
          picks++;
          await page.tap('#sheet input[name=pkc][value=turn3]');
          await page.tap('#sheet input[name=pke][value=heal]');
          await page.tap('#pkOk');
        }
      }
      if (!shot && round === 0 && turns === 2) { await waitImgs('battle'); await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({ path: SHOTS + '/battle.png' }); await overflow('battle'); shot = true; }
      await overflow('turn' + turns);
      await page.tap('#btnLock');
      await page.waitForFunction(t => !document.querySelector('#btnLock') || !document.querySelector('#hand') || ((document.querySelector('#colMain').innerText.match(/ターン (\d+)/) || [])[1] !== t), turnTxt, { timeout: 20000 }).catch(() => {});
    }
    await page.waitForSelector('#btnRematch', { timeout: 20000 });
    if (round === 0) { await waitImgs('result'); await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({ path: SHOTS + '/result.png' }); }
    const banner = (await page.textContent('#resultBanner')).replace(/\s+/g, ' ');
    const logLen = await page.$$eval('#log .le', x => x.length);
    console.log('round', round + 1, 'turns', turns, 'kanpa/setsumei picks', picks, 'result:', banner, 'log lines', logLen);
    await page.tap('#btnRematch');
  }
  await page.waitForSelector('#bReady', { timeout: 10000 });
  console.log('rematch back to build: ok');
  // ルール表示
  await page.tap('#btnHelp'); await page.waitForSelector('#helpModal:not(.hidden)');
  const rows = await page.$$eval('#helpBody table tr', x => x.length);
  console.log('help table rows', rows);
  console.log('errors', JSON.stringify(errors));
  await browser.close();
  if (errors.length) process.exit(1);
})().catch(e => { console.log('TEST FAIL', e.message); process.exit(1); });
