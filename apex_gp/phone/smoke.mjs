// Run after building the controller edition. Uses a separate relay and two Edge contexts.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from '@playwright/test';
import {expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';

const relay = spawn(process.execPath,[fileURLToPath(new URL('host.mjs',import.meta.url))],{
  env:{...process.env,APEX_NO_OPEN:'1',APEX_PHONE_PORT:'0'},stdio:['ignore','pipe','inherit']});
let browser;
try {
  const chunk = await Promise.race([once(relay.stdout,'data'),once(relay,'exit').then(()=>{throw Error('Relay exited before startup');})]);
  const output = String(chunk[0]);
  const [,phoneUrl] = output.match(/Phone: (https:\/\/[^ ]+)/);
  const [,pin] = output.match(/Pairing code: (\d+)/);
  const [,url] = output.match(/Game: (http:\/\/\S+)/);
  browser = await chromium.launch({channel:process.env.APEX_TEST_BROWSER ?? 'msedge',args:['--disable-background-timer-throttling','--disable-renderer-backgrounding']});
  const desktop = await browser.newPage({viewport:{width:800,height:600}});
  const phone = await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:780,height:360}});
  await desktop.goto(url.replace('/#','/?mode=practice&quality=low#'));
  await desktop.waitForFunction(()=>window.__apex);
  await desktop.evaluate(()=>window.__apex.setPaused(false));
  await phone.goto(phoneUrl);
  await phone.locator('#pin').fill('000000'); await phone.locator('form button').click();
  await expect(phone.locator('#status')).toContainText('Check the pairing code');
  await phone.locator('#pin').fill(pin); await phone.locator('form button').click();
  await phone.locator('#center').click();
  await phone.evaluate(()=>{
    window.testRoll=0;
    setInterval(()=>{
      const r=window.testRoll*Math.PI/180;
      window.dispatchEvent(new DeviceMotionEvent('devicemotion',{accelerationIncludingGravity:{x:9.8*Math.sin(r),y:9.8*Math.cos(r),z:0}}));
    },30);
  });
  await expect(phone.locator('#status')).toContainText('Wheel ready');
  const accel=await phone.locator('#throttle').boundingBox();
  await phone.mouse.move(accel.x+30,accel.y+30); await phone.mouse.down();
  await desktop.waitForFunction(()=>window.__apex.sim.vehicle.vx>1 && window.__apex.sim.driverInput.device===3);
  for(const sign of [-1,1]) {
    await phone.evaluate(s=>{window.testRoll=s*25;},sign);
    await desktop.waitForFunction(s=>s*window.__apex.sim.vehicle.steerInput>0.2,sign);
  }
  await phone.mouse.up();
  const brake=await phone.locator('#brake').boundingBox();
  await phone.mouse.move(brake.x+30,brake.y+30); await phone.mouse.down();
  await desktop.waitForFunction(()=>window.__apex.sim.vehicle.brake>0.5 && window.__apex.sim.vehicle.throttle<0.01);
  await phone.close();
  await desktop.waitForFunction(()=>window.__apex.sim.driverInput.device===0 && window.__apex.sim.vehicle.brake<0.01 && Math.abs(window.__apex.sim.vehicle.steerInput)<0.01);
  console.log('PASS: wrong PIN, pairing, centring, both tilt directions, acceleration, braking and disconnect release.');
} finally { await browser?.close(); relay.kill(); }
