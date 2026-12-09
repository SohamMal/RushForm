import { chromium, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const browser = await chromium.launch({channel: process.env.APEX_TEST_BROWSER ?? 'chrome',
  args:['--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
try {
  const desktop = await browser.newPage();
  const phone = await browser.newPage();
  const origin = 'https://apex.test';
  for (const page of [desktop,phone]) {
    await page.context().grantPermissions(['local-network-access'], {origin});
    page.setDefaultTimeout(30000);
    page.on('pageerror', error => console.error(error.message));
    await page.route(origin+'/**', async route => {
      const path = new URL(route.request().url()).pathname;
      const file = new URL('../dist'+(path==='/'?'/index.html':path),import.meta.url);
      const contentType = path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':path.endsWith('.html')||path==='/'?'text/html':'application/octet-stream';
      try { await route.fulfill({body:await readFile(file),contentType}); }
      catch { await route.fulfill({status:404}); }
    });
  }
  await desktop.goto(origin+'/?mode=practice&quality=low');
  await desktop.waitForFunction(()=>window.__apex);
  await desktop.getByText('Phone controller',{exact:true}).click();
  await desktop.getByText('Manual link (offline / fallback)').click();
  await desktop.getByText('Create manual link').click();
  const link = desktop.getByLabel('Manual pairing link');
  await expect(link).toHaveValue(/#offer=/);
  await phone.goto(await link.inputValue());
  const reply = phone.getByLabel('Pairing reply');
  await expect(reply).toHaveValue(/.+/, {timeout:10000});
  await desktop.getByLabel('Phone reply').fill(await reply.inputValue());
  await desktop.getByText('Connect phone',{exact:true}).click();
  await expect(phone.locator('#drive')).toBeVisible({timeout:20000});
  await phone.locator('#mode').selectOption('touch');
  await desktop.evaluate(()=>window.__apex.setPaused(false));
  const pedal=await phone.locator('#throttle').boundingBox();
  await phone.mouse.move(pedal.x+12,pedal.y+12);
  await phone.mouse.down();
  await desktop.waitForFunction(()=>window.__apex.sim.driverInput.device===3 && window.__apex.sim.vehicle.throttle>0.5);
  await phone.close();
  await desktop.waitForFunction(()=>window.__apex.sim.driverInput.device===0 && window.__apex.sim.vehicle.throttle<0.01);
  console.log('Passed static-site pairing, peer input and disconnect release.');
} finally {await browser.close();}
