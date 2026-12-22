// Frame-exact vertical (1080x1920) capture of v4 race footage with the HUD hidden, plus the game's own sound.
// Needs the dev server:  node marketing/capture_reel.mjs http://127.0.0.1:5173 [shot]
// The computer driver (autopilot) drives. Frames go to marketing/work/reel/<shot>/, sound to <shot>.webm.
import { createRequire } from 'node:module';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../apex_gp/package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const [base, only] = process.argv.slice(2);
const out = fileURLToPath(new URL('./work/reel', import.meta.url));
const FPS = 30;
// track, grid, seconds after the lights to skip (negative: start before them), camera presses, seconds kept
const SHOTS = [
  { name: 'start', track: 'monza', grid: 'back', skip: -1.5, cam: 1, len: 6, lights: true },
  { name: 'pack', track: 'monza', grid: 'back', skip: 8, cam: 1, len: 9 },
  { name: 'cockpit', track: 'monza', grid: 'back', skip: 9, cam: 2, len: 5 },
  { name: 'pod', track: 'silverstone', grid: 'back', skip: 8, cam: 1, len: 7 },
  // one uncut take with the game's own race screen: last to first
  { name: 'overtake', track: 'mexico', grid: 'back', skip: 2, cam: 1, len: 28, hud: true, clean: true },
];

const browser = await chromium.launch({ channel: 'msedge', headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });

async function open(track, width, height, scale = 1) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.addInitScript(() => {
    localStorage.setItem('rushform.v4.guideSeen', '1');
    Date.now = () => 1700000000000; // fixed race seed: a take can be found first and filmed again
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

for (const s of SHOTS) {
  if (only && only !== s.name) continue;
  const dir = `${out}/${s.name}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });

  // With the race screen shown, lay it out at phone size and render at double density so it stays readable.
  const page = await open(s.track, s.hud ? 540 : 1080, s.hud ? 960 : 1920, s.hud ? 2 : 1);
  await page.evaluate((grid) => window.__apex.startWeekend({ laps: 5, opponents: 19, difficulty: 'medium', grid, penalties: 'off', formation: false }), s.grid);
  await page.waitForTimeout(1000);
  const card = await page.$('button[data-tyre="soft"]');
  if (card) await card.click();
  await page.waitForTimeout(500);
  const hidden = s.hud ? '.interim,#help,#rear-view,.radio-toast' : `body > *:not(#game)${s.lights ? ':not(.start-lights)' : ''}`;
  await page.addStyleTag({ content: `${hidden}{display:none !important} *{cursor:none !important}` });
  await page.evaluate(() => {
    const audio = window.__apex.audio, update = audio.update.bind(audio);
    window.__sound = null;
    audio.update = (...args) => { window.__sound = JSON.parse(JSON.stringify(args)); update(...args); };
    window.__apex.setAutopilot(true);
    window.__manual();
  });
  // No staged incidents, so nobody gains places behind a safety car (check the take's flags stay green).
  if (s.clean) await page.evaluate(() => { window.__apex.race.incidents.step = () => {}; });
  for (let i = 0; i < s.cam; i++) {
    await page.keyboard.down('c'); await page.evaluate(() => window.__step(33));
    await page.keyboard.up('c'); await page.evaluate(() => window.__step(33));
  }
  const step = () => page.evaluate((ms) => { window.__step(ms); return window.__sound; }, 1000 / FPS);
  const sound = [];
  const started = () => page.evaluate(() => !!window.__apex.race?.started);
  const file = (i) => `${dir}/${String(i).padStart(4, '0')}.jpg`;
  const shoot = async (i) => { sound.push(await step()); await page.screenshot({ path: file(i), type: 'jpeg', quality: 95 }); };
  if (s.skip < 0) {
    // Film from the grid and keep only the last stretch: from just before the lights go out.
    let i = 0, go = -1;
    while (i < 900 && (go < 0 || i < go + Math.round((s.len + s.skip) * FPS))) {
      await shoot(i);
      if (go < 0 && await started()) go = i;
      i++;
    }
    const first = Math.max(0, go + Math.round(s.skip * FPS));
    for (let k = 0; k < first; k++) rmSync(file(k));
    for (let k = first; k < i; k++) renameSync(file(k), file(k - first));
    sound.splice(0, first);
  } else {
    for (let i = 0; i < 900 && !(await started()); i++) await step();
    for (let i = 0; i < s.skip * FPS; i++) await step();
    for (let i = 0; i < s.len * FPS; i++) await shoot(i);
  }
  await page.close();

  // Sound pass: replay the recorded engine state through the game's audio engine in real time.
  const player = await open(s.track, 640, 360);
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
  writeFileSync(`${out}/${s.name}.webm`, Buffer.from(webm, 'base64'));
  await player.close();
  console.log('captured', s.name, sound.length, 'frames');
}
await browser.close();
