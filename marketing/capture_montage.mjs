// Vertical (1080x1920) track montage footage. Needs the dev server:
//   node marketing/capture_montage.mjs http://127.0.0.1:5173 scenic|race [track]
// scenic: a camera glide past each circuit's landmarks. race: TV pod view in a 20-car race, with engine sound.
import { createRequire } from 'node:module';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../apex_gp/package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const [base, mode, only] = process.argv.slice(2);
const out = fileURLToPath(new URL(`./work/montage/${mode}`, import.meta.url));
const FPS = 30, LEN = 2.2;
// s (m, or a share of the lap when below 1; negative counts back from the line), metres behind, lateral, camera height, look height
const VIEW = {
  monza: [3480, 90, 0, 4, 7], mexico: [0.81, 100, 0, 14, 10], silverstone: [0.001, 180, 8, 14, 13], sakhir: [330, 150, -10, 14, 16],
  melbourne: [1900, 160, 0, 34, 6], montreal: [720, 170, -10, 18, 18], yasmarina: [0.66, 130, 0, 8, 9], shanghai: [170, 140, 0, 7, 14],
  sepang: [0.001, 300, -12, 14, 18], hockenheim: [-480, 230, -8, 20, 12], sochi: [360, 260, -20, 28, 24], budapest: [2100, 120, 0, 32, 4],
  catalunya: [100, 290, 0, 12, 16], zandvoort: [1500, 160, -20, 22, 8], austin: [0.62, 180, -10, 30, 28], saopaulo: [560, 150, 0, 35, 6],
  spielberg: [910, 190, -10, 14, 14], spa: [300, 200, 0, 18, 18],
};

const browser = await chromium.launch({ channel: 'msedge', headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });

async function open(track, width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.addInitScript(() => {
    localStorage.setItem('rushform.v4.guideSeen', '1');
    Date.now = () => 1700000000000;
    const raf = window.requestAnimationFrame.bind(window), now = performance.now.bind(performance);
    let manual = false, t = 0, queue = [];
    window.requestAnimationFrame = (cb) => { if (!manual) return raf((ts) => manual ? queue.push(cb) : cb(ts)); queue.push(cb); return 1; };
    performance.now = () => manual ? t : now();
    window.__manual = () => { t = now(); manual = true; };
    window.__step = (ms) => { t += ms; const q = queue; queue = []; for (const cb of q) cb(t); };
  });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  await page.goto(`${base}/?quality=high&dynres=0&track=${track}`);
  await page.waitForFunction(() => window.__apex?.sim, null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  return page;
}

for (const [track, view] of Object.entries(VIEW)) {
  if (only && only !== track) continue;
  const dir = `${out}/${track}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const page = await open(track, 1080, 1920);
  const race = mode === 'race';
  await page.evaluate((r) => {
    if (r) window.__apex.startWeekend({ laps: 5, opponents: 19, difficulty: 'medium', grid: 'back', penalties: 'off', formation: false });
    else window.__apex.startPractice();
  }, race);
  await page.waitForTimeout(1000);
  const card = await page.$('button[data-tyre="soft"]');
  if (card) await card.click();
  await page.waitForTimeout(500);
  await page.addStyleTag({ content: 'body > *:not(#game){display:none !important} *{cursor:none !important}' });
  await page.evaluate((r) => {
    const audio = window.__apex.audio, update = audio.update.bind(audio);
    window.__sound = null;
    audio.update = (...args) => { window.__sound = JSON.parse(JSON.stringify(args)); update(...args); };
    if (r) window.__apex.setAutopilot(true);
    window.__manual();
  }, race);
  const step = () => page.evaluate((ms) => { window.__step(ms); return window.__sound; }, 1000 / FPS);
  if (race) {
    await page.keyboard.down('c'); await step(); await page.keyboard.up('c'); await step(); // TV pod
    for (let i = 0; i < 900 && !(await page.evaluate(() => !!window.__apex.race?.started)); i++) await step();
    for (let i = 0; i < 8 * FPS; i++) await step();
  }
  const sound = [], frames = Math.round(LEN * FPS);
  for (let i = 0; i < frames; i++) {
    if (!race) await page.evaluate(([[s, back, lat, h, th], k]) => {
      const t = window.__apex.sim.track, L = t.length, at = Math.abs(s) < 1 ? s * L : (s + L) % L;
      const p = t.poseAt(at - back + k * 45, lat), q = t.poseAt(at + k * 12, 0);
      window.__apex.lookFrom([p.x, h, -p.y], [q.x, th, -q.y]);
    }, [view, i / frames]);
    sound.push(await step());
    await page.screenshot({ path: `${dir}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 93 });
  }
  await page.close();

  if (race) { // replay the recorded engine state through the game's audio engine in real time
    const player = await open(track, 640, 360);
    await player.evaluate(() => window.__apex.startPractice());
    await player.mouse.click(5, 300);
    await player.waitForTimeout(1500);
    const webm = await player.evaluate(async ({ frames, fps }) => {
      const audio = window.__apex.audio, update = audio.update.bind(audio);
      audio.update = () => {};
      await audio.start();
      audio.setPaused(false);
      const tap = audio.context.createMediaStreamDestination();
      audio.output.connect(tap);
      update(...frames[0]);
      await new Promise((r) => setTimeout(r, 600));
      const recorder = new MediaRecorder(tap.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 192000 });
      const parts = [];
      recorder.ondataavailable = (e) => parts.push(e.data);
      const stopped = new Promise((r) => { recorder.onstop = r; });
      recorder.start();
      const began = performance.now();
      await new Promise((done) => {
        const timer = setInterval(() => {
          const i = Math.floor((performance.now() - began) / 1000 * fps);
          if (i >= frames.length) { clearInterval(timer); done(); return; }
          update(...frames[i]);
        }, 1000 / fps / 2);
      });
      recorder.stop();
      await stopped;
      const url = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(new Blob(parts)); });
      return url.slice(url.indexOf('base64,') + 7);
    }, { frames: sound, fps: FPS });
    writeFileSync(`${out}/${track}.webm`, Buffer.from(webm, 'base64'));
    await player.close();
  }
  console.log('captured', mode, track);
}
await browser.close();
