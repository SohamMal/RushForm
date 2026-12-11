import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch({channel:'chrome', args:['--enable-unsafe-swiftshader']});
try {
  for (const plan of ['Race control drill']) {
    const directory = path.resolve(root, plan === 'baseline' ? '../../release/web' : 'dist');
    const page = await browser.newPage({viewport:{width:960,height:540}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://formula.test/**', route => {
      const asset = new URL(route.request().url()).pathname.replace(/\/$/, '/index.html');
      const file = path.join(directory, asset);
      return fs.existsSync(file) ? route.fulfill({path:file}) : route.fulfill({status:404,body:''});
    });
    await page.addInitScript(()=>localStorage.setItem('rushform.v4.guideSeen','1'));
    await page.goto('https://formula.test/');
    for (const selector of ['[data-act=enter]', '[data-mode=grandprix]', '[data-key=laps] [data-v="3"]',
      '[data-key=opponents] [data-v="3"]', '[data-key=grid] [data-v=pole]', '[data-act=start]']) {
      await page.locator(selector).click();
    }
    await page.getByRole('button',{name:plan}).click();
    const history = await page.evaluate(() => {
      const r=window.__apex.race, ai=r.cars[1].ai;
      r.player.ai=new ai.constructor(r.player.sim,ai.line,ai.skill,42);
      const original=r.onEvent, events=[];
      r.onEvent=e=>{ if(e.type==='flag')events.push(e.flag); original?.(e); };
      window.controlHistory=events;
      while(r.control.flag!=='safety' && r.time<500) r.step(r.player.cmd);
      return [...events];
    });
    assert.ok(history.includes('vsc') && history.includes('safety'),JSON.stringify(history));
    await page.waitForFunction(()=>window.__apex.rig.scene.getObjectByName('Race control car').visible);
    assert.match(await page.locator('.pit-radio strong').innerText(),/SAFETY CAR/);
    const result=await page.evaluate(()=>{
      const r=window.__apex.race;
      while(r.phase!=='complete' && r.time<1000) r.step(r.player.cmd);
      return {events:window.controlHistory,phase:r.phase,rows:r.classification().map(x=>({laps:x.laps,time:x.time,penalties:x.car.penalties}))};
    });
    console.log(result);
    assert.ok(result.events.includes('restart') && result.events.lastIndexOf('green')>result.events.indexOf('restart'));
    assert.equal(result.phase,'complete');
    for(let i=1;i<result.rows.length;i++){
      const a=result.rows[i-1],b=result.rows[i];
      assert.ok(a.laps>b.laps || (a.laps===b.laps && a.time<=b.time));
    }
    assert.match(await page.locator('.results.show').innerText(),/PEN/);
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally {await browser.close();}
