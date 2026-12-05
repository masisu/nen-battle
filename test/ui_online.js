// 本物のPeerJS公開ブローカーでルーム作成・参加を試す（サンドボックスではWebRTC候補が出ずP2P接続は完了しない場合あり）
const { chromium } = require('playwright-core');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const H = await (await browser.newContext()).newPage(); const G = await (await browser.newContext()).newPage();
  const url = process.argv[2] || 'file:///workspace/nen-battle/index.html';
  await H.goto(url); await H.tap?.('#btnHost').catch(() => {}); await H.click('#btnHost').catch(() => {});
  await H.waitForSelector('#screenLobby:not(.hidden)', { timeout: 30000 });
  const link = await H.inputValue('#lobbyLink');
  console.log('broker OK, room link:', link);
  await G.goto(link); await G.click('#btnJoin');
  const ok = await Promise.race([H.waitForSelector('#bReady', { timeout: 25000 }).then(() => true), G.waitForSelector('#titleMsg:has-text("失敗"), #titleMsg:has-text("できません")', { timeout: 25000 }).then(() => false)]).catch(() => false);
  console.log('P2P connection completed:', ok, '| guest msg:', (await G.textContent('#titleMsg')).trim());
  await browser.close();
})().catch(e => { console.log('TEST FAIL', e.message); process.exit(1); });
