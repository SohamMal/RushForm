import { chromium, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const live = process.argv.includes('--live');
const browser = await chromium.launch({channel: process.env.APEX_TEST_BROWSER ?? 'chrome',
  args:['--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
try {
  const desktop = await browser.newPage();
  const phone = await browser.newPage();
  const sockets = new Map();
  let droppedHello = false;
  const origin = 'https://apex.test';
  for (const page of [desktop,phone]) {
    await page.context().grantPermissions(['local-network-access'], {origin});
    page.setDefaultTimeout(30000);
    page.on('pageerror', error => console.error(error.message));
    if (!live) {
      await page.routeWebSocket('wss://0.peerjs.com/**', socket => {
        const id = new URL(socket.url()).searchParams.get('id');
        sockets.set(id, socket);
        socket.onMessage(raw => {
          const msg = JSON.parse(raw);
          if (msg.type === 'OFFER' && msg.payload?.sdp?.type === 'offer' && !droppedHello) {
            droppedHello = true;
            return;
          }
          sockets.get(msg.dst)?.send(JSON.stringify({...msg, src:id}));
        });
        socket.send(JSON.stringify({type:'OPEN'}));
      });
    } else {
      page.on('websocket', socket => socket.on('socketerror', error => console.error('Live signaling:', error)));
    }
    await page.route(origin+'/**', async route => {
      const path = new URL(route.request().url()).pathname;
      const file = new URL('../../../release/web'+(path==='/'?'/index.html':path),import.meta.url);
      const contentType = path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.html')||path==='/'?'text/html':'application/octet-stream';
      try { await route.fulfill({body:await readFile(file),contentType}); }
      catch { await route.fulfill({status:404}); }
    });
  }
  await desktop.goto(origin+'/?quality=low');
  await desktop.waitForFunction(()=>window.__apex);
  await desktop.locator('[data-act=phone]:visible').first().click();
  if (process.argv.includes('--manual')) {
  await desktop.getByText('Manual link (offline / fallback)').click();
  await desktop.getByText('Create manual link').click();
  const link = desktop.getByLabel('Manual pairing link');
  await expect(link).toHaveValue(/#offer=/);
  await phone.goto(await link.inputValue());
  const reply = phone.getByLabel('Pairing reply');
  await expect(reply).toHaveValue(/.+/, {timeout:10000});
  await desktop.getByLabel('Phone reply').fill(await reply.inputValue());
  await desktop.getByText('Connect phone',{exact:true}).click();
  } else {
    await desktop.locator('[data-new]').click();
    const url = desktop.getByLabel('Phone pairing link');
    await expect(url).toHaveValue(/code=\d{6}/, {timeout:20000});
    await phone.goto(await url.inputValue());
  }
  await expect(phone.locator('#drive')).toBeVisible({timeout:20000});
  await phone.locator('#mode').selectOption('touch');
  await desktop.evaluate(()=>{window.__apex.startPractice();window.__apex.setPaused(false);});
  const pedal=await phone.locator('#throttle').boundingBox();
  await phone.mouse.move(pedal.x+12,pedal.y+12);
  await phone.mouse.down();
  await desktop.waitForFunction(()=>window.__apex.sim.driverInput.device===3 && window.__apex.sim.vehicle.throttle>0.5);
  await phone.close();
  await desktop.waitForFunction(()=>window.__apex.sim.driverInput.device===0 && window.__apex.sim.vehicle.throttle<0.01);
  console.log('Passed static-site pairing, peer input and disconnect release.');
} finally {await browser.close();}
