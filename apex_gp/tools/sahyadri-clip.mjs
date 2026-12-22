// Records the test driver on the first stretch straight from the game canvas. Usage: node tools/sahyadri-clip.mjs <out.webm> [quality] [seconds]
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
const [out, quality = 'medium', secs = '19'] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.addInitScript(() => localStorage.setItem('rushform.v4.guideSeen', '1'));
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5211}/?mode=practice&quality=${quality}&dynres=0&track=sahyadri`);
await p.waitForFunction(() => window.__apex?.sim, null, { timeout: 30000 }); await p.waitForTimeout(1500);
// START=metres begins there; VIEW=flag holds the camera on the gate flag.
await p.evaluate(([start, view]) => { const a = window.__apex, t = a.sim.track, v = a.sim.vehicle; if (start) { const q = t.poseAt(start, 0); v.x = q.x; v.y = q.y; v.yaw = q.heading; }
  if (view === 'flag') { const w = (s, l, h) => { const q = t.poseAt(s, l); return [q.x, h, -q.y]; }; a.lookFrom(w(441, -7, 27), w(462, 1, 31)); } }, [+(process.env.START ?? 0), process.env.VIEW]);
const r = await p.evaluate(async ([secs, view]) => {
  const a = window.__apex, c = document.querySelector('#game canvas') ?? document.querySelector('canvas'), rec = new MediaRecorder(c.captureStream(60), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 16e6 }), parts = []; let n = 0, on = true;
  rec.ondataavailable = (e) => parts.push(e.data); const tick = () => { n++; if (on) requestAnimationFrame(tick); }; if (!view) a.setAutopilot(true); rec.start(); tick();
  await new Promise((r) => setTimeout(r, secs * 1000)); on = false; await new Promise((r) => { rec.onstop = r; rec.stop(); });
  const u = new Uint8Array(await new Blob(parts).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return { fps: n / secs, s: a.sim.s, data: btoa(s) };
}, [+secs, process.env.VIEW]);
writeFileSync(out, Buffer.from(r.data, 'base64')); console.log(`${r.fps.toFixed(0)} fps while recording, reached s ${r.s | 0}`); await b.close();
