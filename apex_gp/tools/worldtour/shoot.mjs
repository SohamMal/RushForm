// node cine.mjs <track> <shotsfile.json> <outdir> <W> <H> [matte]
import { createRequire } from 'module'; import fs from 'fs';
const { chromium } = createRequire('D:/RUSHFORM/game/apex_gp/package.json')('@playwright/test');
const [,, key, file, out, W, H, matte] = process.argv; const track = key.replace(/\d+$/, ''); fs.mkdirSync(out, { recursive: true });
const shots = JSON.parse(fs.readFileSync(file, 'utf8'))[key];
const b = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +W, height: +H } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.addInitScript(() => { localStorage.setItem('rushform.v4.guideSeen', '1');
  // window.__hold(true) stops the clock the scenery moves by, so birds, water and mist match in every layer.
  const real = performance.now.bind(performance); let off = 0, at = null; performance.now = () => at ?? real() - off; window.__hold = (on) => { if (on) at ??= real() - off; else if (at !== null) { off = real() - at; at = null; } }; });
await p.goto(`http://127.0.0.1:${process.env.PORT ?? 5201}/?mode=practice&quality=high&dynres=0&track=${track}`);
await p.waitForFunction(() => window.__apex?.sim && window.__apex.lookFrom, null, { timeout: 100000 });
await p.waitForTimeout(3500);
await p.addStyleTag({ content: 'body > *:not(#game){visibility:hidden !important}' });
console.log(track, await p.evaluate(() => {
  const a = window.__apex, sc = a.rig.scene; let n = 0; window.__fov = 40;
  Object.defineProperty(a.rig.camera, 'fov', { get: () => window.__fov, set() {}, configurable: true });
  const hide = (o) => { n++; o.visible = false; Object.defineProperty(o, 'visible', { get: () => false, set() {} }); };
  sc.traverse((o) => { if (o.name === 'racing-line' || o.name === 'Race rain' || o.name === 'condor' || o.name === 'dragon') hide(o); const g = o.geometry?.parameters; if (o.geometry?.type === 'PlaneGeometry' && g.width === 1.6 && g.height === 1 && o.parent.children.length === 3) for (const c of o.parent.children) hide(c); });
  sc.traverse((o) => { const c = o.children; for (let i = 1; i < c.length; i++) { const m = c[i].material; if (m && m.alphaTest === 0.4 && m.side === 2 && m.map && c[i - 1].material?.map && c[i + 1]?.material?.map && !c[i].isInstancedMesh && !c[i].name) { hide(c[i - 1]); hide(c[i]); } }
    if (o.isInstancedMesh && o.material.color?.getHex() === 0x8a9097) hide(o); if (o.geometry?.type === 'PlaneGeometry' && o.material.color?.getHex() === 0xd7ff3f) hide(o); });
  return JSON.stringify({ hidden: n, top: sc.children.map((c) => c.name || c.type + (c.material ? ':' + c.material.type : '')) });
}));
for (const [name, q] of Object.entries(shots)) {
  await p.evaluate((q) => {
    { const sc = window.__apex.rig.scene; for (const c of sc.children) { if (c.__v !== undefined) { c.visible = c.__v; delete c.__v; c.traverse((o) => { if (o.__l !== undefined) { o.layers.mask = o.__l; delete o.__l; } }); } if (c.name === 'sky-dome') c.visible = true; } if ('__bg' in window) sc.background = window.__bg; }
    const a = window.__apex, t = a.sim.track, v = a.sim.vehicle, w = (c) => { if (c[0] === 'w') return c.slice(1); const r = t.poseAt(c[0], c[1]); return [r.x, c[2], -r.y]; };
    window.__fov = q.fov ?? 40; const W=innerWidth,H=innerHeight; if(q.shift) a.rig.camera.setViewOffset(W,H,(q.side??0)*W,-q.shift*H,W,H); else a.rig.camera.clearViewOffset(); window.__fov += 0.001*Math.random(); const cam = w(q.cam), at = w(q.at);
    if (q.car) { const r = t.poseAt(q.car[0], q.car[1]); v.x = r.x; v.y = r.y; v.yaw = r.heading; } else { const r = t.poseAt((q.far ?? 0), 0); v.x = r.x; v.y = r.y; v.yaw = r.heading; }
    a.lookFrom(cam, at);
  }, q);
  await p.waitForTimeout(1500);
  if (matte) await p.evaluate(() => window.__hold(true));
  await p.waitForTimeout(150);
  await p.screenshot({ path: `${out}/${name}.png` });
  if (matte) for (const m of ['white', 'black', 'sky', 'ewhite', 'eblack']) {
    await p.evaluate((m) => { const sc = window.__apex.rig.scene, sky = sc.children.find((c) => c.name === 'sky-dome');
      window.__bg ??= sc.background; const e = m[0] === 'e', k = m.replace(/^e/, '');
      sky.visible = m === 'sky'; sc.background = m === 'sky' ? window.__bg : sc.children.find((c) => c.isHemisphereLight).color.clone().set(k); 
      for (const c of sc.children) if (/^(Group|car-effects|contactShadows)$/.test(c.name || c.type)) { if (e || m === 'sky') { c.__v ??= c.visible; c.visible = false; c.traverse((o) => { o.__l ??= o.layers.mask; o.layers.mask = 0; }); } } }, m);
    await p.waitForTimeout(500);
    await p.screenshot({ path: `${out}/${name}.${m}.png` });
  }
  if (matte) await p.evaluate(() => window.__hold(false));
}
await b.close();
