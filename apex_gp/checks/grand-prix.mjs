import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch({channel:'chrome', args:['--enable-unsafe-swiftshader']});
try {
  for (const plan of ['baseline', 'Soft', 'Hard']) {
    const directory = path.resolve(root, plan === 'baseline' ? '../../release/web' : 'dist');
    const page = await browser.newPage({viewport:{width:960,height:540}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://formula.test/**', route => {
      const asset = new URL(route.request().url()).pathname.replace(/\/$/, '/index.html');
      const file = path.join(directory, asset);
      return fs.existsSync(file) ? route.fulfill({path:file}) : route.fulfill({status:404,body:''});
    });
    await page.goto('https://formula.test/');
    if (plan !== 'baseline') await page.getByRole('button', {name:'Got it'}).click();
    for (const selector of ['[data-act=enter]', '[data-mode=grandprix]', '[data-key=laps] [data-v="3"]',
      '[data-key=opponents] [data-v="3"]', '[data-key=grid] [data-v=pole]', '[data-act=start]']) {
      await page.locator(selector).click();
    }
    if (plan !== 'baseline') await page.getByRole('button',{name:new RegExp('^'+plan+' →')}).click();
    const performanceSample = await page.evaluate(async () => {
      const r = window.__apex.race, driver = r.cars[1].ai;
      r.player.ai = new driver.constructor(r.player.sim, driver.line, driver.skill, 77);
      while (r.raceTime < 12) r.step(r.player.cmd);
      const frames = [], cpu = [];
      let previous = 0;
      for (let i=0; i<70; i++) {
        const now = await new Promise(requestAnimationFrame);
        if (i >= 10) { frames.push(now-previous); cpu.push(window.__apex.frameCpu.totalMs); }
        previous = now;
      }
      const median = values => values.sort((a,b)=>a-b)[30];
      return { frameMs:median(frames), cpuMs:median(cpu) };
    });
    console.log(plan, performanceSample);
    if (plan !== 'baseline') {
      const change = page.getByRole('button',{name:'Change next tyre'});
      await change.click();
      assert.match(await page.locator('.pit-radio [role=status]').innerText(), /Confirmed/);
      await change.click();
      // A scheduled stop must never take over the player's steering. Drive past the entry.
      const pass = await page.evaluate(() => {
        const r = window.__apex.race, c = r.player, s = c.sim, ai = c.ai;
        const position = c.dist;
        c.ai = null;
        s.placeAt(-405, 0, false);
        c.dist = r.length - 405;
        const cmd = {steer:0, throttle:0.35, brake:0, shiftUp:false, shiftDown:false};
        s.vehicle.vx = 12;
        for (const wheel of s.vehicle.wheels) wheel.omega = 12/wheel.tyre.radius;
        for (let i=0;i<8000 && s.track.deltaS(0,s.s)<-354;i++) {
          const goal = s.track.poseAt(s.s+10,0), v=s.vehicle;
          const dx=goal.x-v.x, dy=goal.y-v.y;
          cmd.steer=Math.atan2(2*v.p.wheelbase*(-Math.sin(v.yaw)*dx+Math.cos(v.yaw)*dy),dx*dx+dy*dy)/v.p.steering.maxRoadWheelAngle;
          r.step(cmd);
        }
        const result = {phase:c.stint.phase, offset:s.track.deltaS(0,s.s), lateral:s.lateral};
        s.placeAt(position,0,false); c.dist=position; c.ai=ai;
        return result;
      });
      assert.equal(pass.phase,'On track');
      assert.ok(pass.offset>=-354 && Math.abs(pass.lateral)<6, JSON.stringify(pass));
      const phases = [];
      for (const target of ['Pit entry','Changing tyres','Pit exit','finish']) {
        const summary = await page.evaluate(target => {
          const r = window.__apex.race;
          while (r.time < 900 && (target === 'finish' ? r.phase !== 'complete' : r.player.stint.phase !== target)) r.step(r.player.cmd);
          return { phase:r.player.stint.phase, time:r.time };
        },target);
        assert.ok(summary.time < 900);
        if (target !== 'finish') {
          await page.waitForTimeout(100);
          const visual = await page.evaluate(() => {
            const a = window.__apex, scene = a.rig.scene;
            const crew = scene.getObjectByName('tyre-crew');
            const root = scene.children.find(o => o.getObjectByName('sidewall') &&
              Math.hypot(o.position.x-a.sim.vehicle.x,o.position.z+a.sim.vehicle.y)<2);
            let band;
            root?.traverse(mesh => {
              if (band || mesh.name !== 'sidewall' || !mesh.material?.map?.image) return;
              const canvas = mesh.material.map.image;
              band = [...canvas.getContext('2d').getImageData(1,Math.floor(canvas.height*0.45),1,1).data].slice(0,3);
            });
            return {crew:crew?.visible && crew.children[1].count===8, band};
          });
          assert.ok(visual.crew && visual.band);
          const soft = (plan==='Soft') !== (target==='Pit exit');
          assert.equal(visual.band[0]-visual.band[1] > 100, soft);
          phases.push(await page.locator('.pit-radio [role=status]').textContent());
        }
      }
      const cars = await page.evaluate(()=>window.__apex.race.cars.map(c=>({finished:c.finished, laps:c.lapsDone, stops:c.stint.stops, compound:c.stint.compound})));
      assert.ok(cars.every(c=>c.finished && c.laps===3 && c.stops===1));
      assert.equal(cars[0].compound, plan==='Soft'?'hard':'soft');
      assert.match(await page.locator('.results.show').innerText(), /STOPS/);
      console.log(plan, phases, cars);
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally { await browser.close(); }
