// Animates the mascot (mascot_art.mjs) into marketing/mascot/mascot-loop.mp4, a seamless 6 s loop.
// Run: node marketing/animate_mascot.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defs, helmet, faces } from './mascot_art.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(join(here, '..', 'apex_gp', 'node_modules', 'x.js'))('playwright');
const ffmpeg = join(process.env.LOCALAPPDATA, 'Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.1-full_build/bin/ffmpeg.exe');
const FPS = 30, SECONDS = 6;

// The ground shadow stays put while the helmet moves.
const [shadow, ...rest] = helmet.trim().split('\n');
const parts = Object.entries(faces).map(([name, [eyes, mouth]]) =>
  `<g class="face" id="${name}"><g class="eyes">${eyes}</g><g class="mouth">${mouth}</g></g>`).join('');

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1080, height: 1080 } });
await page.setContent(`<body style="margin:0"><svg width="1080" height="1080" viewBox="-82 -78 164 164" style="display:block">${defs}
<rect x="-82" y="-78" width="164" height="164" fill="url(#bg)"/><g id="shadow">${shadow}</g><g id="body">${rest.join('\n')}${parts}</g></svg>`);
await page.evaluate(() => {
  // [start, face]; the loop begins and ends happy.
  const timeline = [[0, 'happy'], [1.6, 'wink'], [2.6, 'shocked'], [3.8, 'annoyed'], [5.0, 'happy']];
  const ease = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
  window.pose = (t) => {
    const [start, face] = timeline.filter(([s]) => t >= s).pop();
    const since = t - start;
    let x = 0, y = Math.sin((t / 2) * Math.PI * 2) * 2.2, tilt = 0, sx = 1, sy = 1;
    // Small squash and pop whenever the face changes.
    if (start > 0 && since < 0.3) { const k = Math.sin((since / 0.3) * Math.PI); sx += 0.05 * k; sy -= 0.06 * k; }
    if (face === 'wink') tilt = -7 * ease(since / 0.25) * ease((1 - since) / 0.25);
    if (face === 'shocked') y -= 9 * Math.sin(Math.min(1, since / 0.55) * Math.PI);
    if (face === 'annoyed') x = Math.sin(since * 38) * 3 * Math.max(0, 1 - since / 0.7);
    document.getElementById('body').setAttribute('transform', `translate(${x} ${y + 64 * (1 - sy)}) rotate(${tilt}) scale(${sx} ${sy})`);
    document.getElementById('shadow').setAttribute('transform', `translate(${x} 0) translate(0 69) scale(${1 + y / 60}) translate(0 -69)`);
    const blink = [0.9, 5.5].some((b) => Math.abs(t - b) < 0.07) ? 0.12 : 1;
    for (const g of document.querySelectorAll('.face')) g.style.display = g.id === face ? '' : 'none';
    document.querySelector(`#${face} .eyes`).setAttribute('transform', `translate(0 4) scale(1 ${blink}) translate(0 -4)`);
  };
});

const video = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
  '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(here, 'mascot', 'mascot-loop.mp4')],
  { stdio: ['pipe', 'inherit', 'inherit'] });
for (let f = 0; f < FPS * SECONDS; f++) {
  await page.evaluate((t) => window.pose(t), f / FPS);
  if (!video.stdin.write(await page.screenshot())) await once(video.stdin, 'drain');
}
video.stdin.end();
const [code] = await once(video, 'close');
await browser.close();
if (code) process.exit(code);
// Contact sheet of one frame per half second, for checking.
spawn(ffmpeg, ['-y', '-loglevel', 'error', '-i', join(here, 'mascot', 'mascot-loop.mp4'),
  '-vf', "select='not(mod(n-8,15))',scale=270:270,tile=4x3", '-frames:v', '1', join(here, 'work', 'mascot-frames.png')], { stdio: 'inherit' });
