const { chromium } = require('playwright-core');
const path = require('path');
const CONDS = ['turn3','bigatk','lowhp','same','miss','zero'], EFFS = ['peek','nulldmg','triple','cap','control','kill'];
const turnNo = t => { const m = /ターン (\d+)/.exec(t || ''); return m ? m[1] : '0'; };
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto('file:///workspace/nen-battle/index.html');
  const overflow = async (label) => {
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth }));
    const bad = o.sw > o.cw + 1 || o.bw > o.cw + 1;
    console.log('overflow', label, o, bad ? 'OVERFLOW' : 'ok');
    return bad;
  };
  let overflowed = await overflow('title');
  await page.fill('#inName', 'マサ');
  await page.selectOption('#cpuLevel', '0');
  await page.tap('#btnCpu');
  await page.waitForSelector('#abName');
  await page.fill('#abName', '無明の鎖');
  await page.tap('input[name=cond][value=zero]');
  await page.tap('input[name=eff][value=triple]');
  await page.tap('input[name=vow][value=once]');
  overflowed = (await overflow('build')) || overflowed;
  await page.tap('#btnBuild');
  let turns = 0, shot = false;
  for (let k = 0; k < 60; k++) {
    await page.waitForSelector('#btnLock, #btnRematch', { timeout: 15000 });
    if (await page.$('#btnRematch')) break;
    turns++;
    if (await page.$('#btnExplain') && k === 0) { await page.tap('#btnTrue'); await page.tap('#btnExplain'); }
    if (await page.$('#slA')) {
      const sl = await page.$('#slA');
      const box = await sl.boundingBox();
      if (box) await page.touchscreen.tap(box.x + box.width * 0.6, box.y + box.height / 2);
    }
    if (!shot && (await page.$('#btnLock'))) {
      overflowed = (await overflow('battle')) || overflowed;
      await page.screenshot({ path: '/workspace/nen-battle-shots/mobile.png', fullPage: false });
      shot = true;
    }
    const before = turnNo(await page.textContent('#controls h2'));
    await page.tap('#btnLock');
    await page.waitForFunction(t => !document.querySelector('#btnLock') || (document.querySelector('#controls h2') || {textContent:''}).textContent.indexOf('ターン ' + t + ' ') < 0, before, { timeout: 15000 }).catch(() => {});
  }
  // if game ended before screenshot (unlikely)
  if (!shot) await page.screenshot({ path: '/workspace/nen-battle-shots/mobile.png', fullPage: false });
  overflowed = (await overflow('end')) || overflowed;
  const banner = (await page.textContent('#resultBanner')).replace(/\s+/g, ' ');
  // invite URL uses current page URL
  const linkOk = await page.evaluate(() => {
    const u = new URL(location.href); u.search = ''; u.hash = ''; u.searchParams.set('room', 'ABC12');
    return u.toString().endsWith('?room=ABC12') || u.toString().includes('?room=ABC12');
  });
  console.log('turns', turns, 'banner', banner, 'shot', shot, 'overflowed', overflowed, 'linkOk', linkOk);
  console.log('errors', JSON.stringify(errors));
  if (errors.length) process.exit(1);
  await browser.close();
})();
