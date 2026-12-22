// Final kart mascot: marketing/mascot/kart-<face>.png, kart-<face>-cutout.png and kart-loop.mp4 (6 s, seamless).
// Run: node marketing/export_kart.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defs, faces, kart } from './mascot_art.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(here, '..', 'apex_gp', 'node_modules', 'x.js'))('playwright');
const ffmpeg = join(process.env.LOCALAPPDATA, 'Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin/ffmpeg.exe');
const FPS = 30, SECONDS = 6;

const all = Object.entries(faces).map(([name, [eyes, mouth]]) =>
  `<g class="face" id="${name}" style="display:none"><g class="eyes">${eyes}</g>${mouth}</g>`).join('');
const html = `<body style="margin:0;background:transparent">
<svg width="1080" height="1080" viewBox="-98 -70 196 196" style="display:block">${defs}
<rect id="back" x="-140" y="-110" width="280" height="280" fill="url(#bg)"/>${kart.shadow}
<g id="car">${kart.behind}<g id="driver">${kart.head}${all}</g>${kart.front}</g></svg>`;

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1080, height: 1080 } });
await page.setContent(html);
await page.evaluate(() => {
  const el = (id) => document.getElementById(id);
  window.show = (face) => { for (const g of document.querySelectorAll('.face')) g.style.display = g.id === face ? '' : 'none'; };
  // [start, face]; the loop begins and ends happy.
  const timeline = [[0, 'happy'], [1.6, 'wink'], [2.6, 'shocked'], [3.8, 'annoyed'], [5.0, 'happy']];
  const ease = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
  window.pose = (t) => {
    const [start, face] = timeline.filter(([s]) => t >= s).pop();
    const since = t - start;
    const rumble = Math.sin(t * Math.PI * 2 * 7) * 0.5; // engine idle; whole cycles, so it loops
    let x = 0, y = -2 + Math.sin(t * Math.PI) * 1.6, tilt = 0, jump = 0;
    if (start > 0 && since < 0.3) y += 3 * Math.sin((since / 0.3) * Math.PI);
    if (face === 'wink') tilt = -7 * ease(since / 0.25) * ease((1 - since) / 0.25);
    if (face === 'shocked') { const k = Math.sin(Math.min(1, since / 0.55) * Math.PI); y -= 8 * k; jump = -4 * k; }
    if (face === 'annoyed') x = Math.sin(since * 38) * 3 * Math.max(0, 1 - since / 0.7);
    el('car').setAttribute('transform', `translate(${x * 0.5} ${rumble + jump})`);
    el('driver').setAttribute('transform', `translate(${x} ${y}) rotate(${tilt} 0 40)`);
    window.show(face);
    const blink = [0.9, 5.5].some((b) => Math.abs(t - b) < 0.07) ? 0.12 : 1;
    document.querySelector(`#${face} .eyes`).setAttribute('transform', `translate(0 4) scale(1 ${blink}) translate(0 -4)`);
  };
});

// Stills.
await page.evaluate(() => document.getElementById('driver').setAttribute('transform', 'translate(0 -2)'));
for (const name of Object.keys(faces)) {
  for (const cutout of [false, true]) {
    await page.evaluate(([n, c]) => { window.show(n); document.getElementById('back').style.display = c ? 'none' : ''; }, [name, cutout]);
    await page.screenshot({ path: join(here, 'mascot', `kart-${name}${cutout ? '-cutout' : ''}.png`), omitBackground: cutout });
  }
}
await page.evaluate(() => { document.getElementById('back').style.display = ''; });

// Profile picture: zoomed out so Instagram's circle crop keeps all four wheels.
await page.evaluate(() => { window.show('happy'); document.querySelector('svg').setAttribute('viewBox', '-116 -90 232 232'); });
await page.screenshot({ path: join(here, 'mascot', 'kart-profile.png') });
await page.evaluate(() => document.querySelector('svg').setAttribute('viewBox', '-98 -70 196 196'));

// Loop.
const out = join(here, 'mascot', 'kart-loop.mp4');
const video = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
  '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
for (let f = 0; f < FPS * SECONDS; f++) {
  await page.evaluate((t) => window.pose(t), f / FPS);
  if (!video.stdin.write(await page.screenshot())) await once(video.stdin, 'drain');
}
video.stdin.end();
const [code] = await once(video, 'close');
await browser.close();
if (code) process.exit(code);
spawn(ffmpeg, ['-y', '-loglevel', 'error', '-i', out, '-vf', "select='not(mod(n-8,15))',scale=270:270,tile=4x3",
  '-frames:v', '1', join(here, 'work', 'kart-frames.png')], { stdio: 'inherit' });
