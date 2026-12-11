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
    const enter = () => page.locator('[data-act=enter]').click();
    await enter();
    for(const selector of ['[data-mode=championship]','[data-key=laps] [data-v="3"]',
      '[data-key=opponents] [data-v="3"]','[data-key=grid] [data-v=pole]','[data-act=start]'])
      await page.locator(selector).click();
    for (const [i,track] of ['monza','mexico','silverstone','sakhir'].entries()){
      await page.waitForFunction(id=>window.__apex?.race?.config.trackId===id,track);
      const result=await page.evaluate(()=>{
        const r=window.__apex.race, bot=r.cars[1].ai;
        r.player.ai=new bot.constructor(r.player.sim,bot.line,bot.skill,99);
        while(r.phase!=='complete' && r.time<900) r.step(r.player.cmd);
        const saved=JSON.parse(localStorage.getItem('apexgp.championship'));
        return {phase:r.phase,round:saved.round,teams:r.cars.map(c=>c.driver.team),last:saved.results.at(-1)};
      });
      assert.equal(result.phase,'complete');
      assert.equal(result.round,i+1);
      assert.deepEqual(result.teams,[0,0,1,1]); assert.equal(result.last.track,track);
      console.log(track,result.last.order);
      await page.getByRole('button',{name:/Championship standings/}).click();
      const board=page.locator('.results.show');
      assert.match(await board.innerText(),/Constructors/);
      assert.match(await board.innerText(),/Teodor Vance/);
      if (i===0 || i===3){
        await page.reload(); await enter();
        await page.locator('[data-act=champ-continue]').click();
        if(i===3)assert.match(await board.innerText(),/FINAL STANDINGS/);
      } else await page.getByRole('button',{name:/Next round/}).click();
    }
    assert.deepEqual(errors,[]); await page.close();
  }
} finally { await browser.close(); }
