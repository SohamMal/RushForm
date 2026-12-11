import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const crowded=process.argv.includes('--full-grid');
const viewport=crowded?{width:1920,height:1080}:{width:960,height:540};
const opponents=crowded?19:9;
const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch({channel:'chrome', args:['--enable-unsafe-swiftshader']});
try {
  for (const plan of ['Hard','Rain arriving']) {
    const directory = path.resolve(root, plan === 'baseline' ? '../../release/web' : 'dist');
    const page = await browser.newPage({viewport});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://formula.test/**', route => {
      const asset = new URL(route.request().url()).pathname.replace(/\/$/, '/index.html');
      const file = path.join(directory, asset);
      return fs.existsSync(file) ? route.fulfill({path:file}) : route.fulfill({status:404,body:''});
    });
    await page.goto('https://formula.test/');
    await page.getByRole('button', {name:'Got it'}).click();
    for (const selector of ['[data-act=enter]', '[data-mode=grandprix]', '[data-key=laps] [data-v="3"]',
      `[data-key=opponents] [data-v="${opponents}"]`, '[data-key=grid] [data-v=pole]', '[data-act=start]']) {
      await page.locator(selector).click();
    }
    if (plan === 'Rain arriving') await page.getByRole('button',{name:plan}).click();
    else await page.getByRole('button',{name:new RegExp('^'+plan+' →')}).click();
    const performanceSample = await page.evaluate(async (wet) => {
      const r = window.__apex.race, driver = r.cars[1].ai;
      r.player.ai = new driver.constructor(r.player.sim, driver.line, driver.skill, 77);
      while (r.raceTime < 12) r.step(r.player.cmd);
      if (wet) {
        while(r.water<0.8 && r.time<700) r.step(r.player.cmd);
        if(r.water<0.8) throw Error('Wet race never reached heavy rain');
      }
      const frames = [], cpu = [], sim = [], render = [];
      let previous = 0;
      for (let i=0; i<240; i++) {
        const now = await new Promise(requestAnimationFrame);
        if (i >= 10) { frames.push(now-previous); cpu.push(window.__apex.frameCpu.totalMs); sim.push(window.__apex.frameCpu.simMs); render.push(window.__apex.frameCpu.renderMs); }
        previous = now;
      }
      const median = values => values.sort((a,b)=>a-b)[115];
      return { frameMs:median(frames), cpuMs:median(cpu), simulationMs:median(sim), renderMs:median(render), scale:window.__apex.dynamicScale, water:r.water, rainVisible:window.__apex.rig.scene.getObjectByName('Race rain').visible, p95: frames[218], p99: frames[227], over33:frames.filter(t=>t>33.4).length };
    },plan==='Rain arriving');
    assert.equal(performanceSample.rainVisible,plan==='Rain arriving');
    if(plan==='Rain arriving'){
      const result=await page.evaluate(()=>{
        const r=window.__apex.race;
        while(r.phase!=='complete' && r.time<900) r.step(r.player.cmd);
        return {finished:r.cars.filter(c=>c.finished).length, tyres:r.cars.map(c=>c.stint.compound), stops:r.cars.map(c=>c.stint.stops)};
      });
      console.log('Wet finish',result);
      assert.equal(result.finished,opponents+1);
      assert.ok(result.tyres.includes('wet'));
    }
    console.log(plan, performanceSample);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally { await browser.close(); }
