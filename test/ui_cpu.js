const { chromium } = require('playwright-core');
const CONDS = ['turn3','bigatk','lowhp','same','miss','zero'], EFFS = ['peek','nulldmg','triple','cap','control','kill'];
const turnNo = t => { const m = /ターン (\d+)/.exec(t || ''); return m ? m[1] : '0'; };
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto('file:///workspace/nen-battle/index.html');
  await page.screenshot({ path: 'shot_title.png' });
  await page.fill('#inName', 'マサ');
  await page.selectOption('#cpuLevel', '1');
  await page.click('#btnCpu');
  await page.waitForSelector('#abName');
  await page.fill('#abName', '無明の鎖');
  await page.check('input[name=cond][value=zero]');
  await page.check('input[name=eff][value=triple]');
  await page.check('input[name=vow][value=once]');
  await page.screenshot({ path: 'shot_build.png', fullPage: true });
  await page.click('#btnBuild');
  let turns = 0, sawExplain = false;
  for (let round = 0; round < 2; round++) {
    for (let k = 0; k < 60; k++) {
      await page.waitForSelector('#btnLock, #btnRematch', { timeout: 15000 });
      if (await page.$('#btnRematch')) break;
      turns++;
      const r = Math.random();
      if (await page.$('#btnExplain') && r < 0.4) { if (r < 0.2) await page.click('#btnTrue'); await page.click('#btnExplain'); sawExplain = true; await page.waitForTimeout(100); }
      if (await page.$('#slA')) await page.$eval('#slA', (el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }, String(Math.floor(Math.random() * 11)));
      if (await page.$('#slF')) await page.$eval('#slF', (el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }, String(Math.floor(Math.random() * 11)));
      if (await page.$('#gOn:not([disabled])') && Math.random() < 0.4) { await page.check('#gOn'); await page.selectOption('#gc', CONDS[Math.floor(Math.random()*6)]); await page.selectOption('#ge', EFFS[Math.floor(Math.random()*6)]); }
      if (round === 0 && k === 3) await page.screenshot({ path: 'shot_battle.png', fullPage: true });
      const before = turnNo(await page.textContent('#controls h2'));
      await page.click('#btnLock');
      await page.waitForFunction(t => !document.querySelector('#btnLock') || (document.querySelector('#controls h2') || {textContent:''}).textContent.indexOf('ターン ' + t + ' ') < 0, before, { timeout: 15000 }).catch(() => {});
    }
    await page.fill('#chatIn', 'こんにちは'); await page.press('#chatIn', 'Enter');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'shot_over' + round + '.png', fullPage: true });
    console.log('game', round + 1, 'ended:', (await page.textContent('#resultBanner')).replace(/\s+/g, ' '));
    console.log('chat:', (await page.textContent('#chat')).slice(0, 300));
    await page.click('#btnRematch');
    await page.waitForSelector('#abName');
    await page.check('input[name=cond][value=same]'); await page.check('input[name=eff][value=peek]');
    await page.click('#btnBuild');
  }
  console.log('turns played via UI:', turns, 'explain used:', sawExplain);
  console.log('errors:', JSON.stringify(errors));
  await browser.close();
})();
