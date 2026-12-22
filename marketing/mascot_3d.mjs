// 3D version of the mascot; the eyes and mouths are the same shapes as mascot_art.mjs.
// Run: node marketing/mascot_3d.mjs   -> marketing/mascot/preview-3d.png
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { faces } from './mascot_art.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const modules = join(here, '..', 'apex_gp', 'node_modules');
const { chromium } = createRequire(join(modules, 'x.js'))('playwright');

const html = `<!doctype html><body style="margin:0">
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
const FACES = ${JSON.stringify(faces)};
const S = 720, PI = Math.PI;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setPixelRatio(2); r.setSize(S, S); r.toneMapping = THREE.NeutralToneMapping;
document.body.appendChild(r.domElement);
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.6;
const bg = document.createElement('canvas'); bg.width = bg.height = 512;
{ const g = bg.getContext('2d'), grad = g.createRadialGradient(256, 205, 0, 256, 205, 360);
  grad.addColorStop(0, '#16335a'); grad.addColorStop(1, '#071322'); g.fillStyle = grad; g.fillRect(0, 0, 512, 512); }
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
scene.background = tex(bg);
const cam = new THREE.PerspectiveCamera(22, 1, 0.1, 50); cam.position.set(0, -0.05, 6.6); cam.lookAt(0, -0.08, 0);
const light = (c, i, x, y, z) => { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); scene.add(l); };
light('#ffffff', 1.5, -2.5, 3, 3); light('#c8f53a', 2.2, 4, 0, -2.5); light('#5aa8ff', 2.5, -4, 1, -2);
const gloss = (o) => new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.28, ...o });

// Round crown, fuller jaw. Every part of the shell is shaped by the same rule so they stay flush.
const shape = (v) => {
  if (v.y < 0) {
    const flat = Math.hypot(v.x, v.z), len = v.length();
    if (flat > 1e-6) { const k = Math.pow(flat / len, 0.72) * len / flat; v.x *= k; v.z *= k; }
    v.y *= 1.04;
  }
  return v;
};
const shaped = (geo) => {
  const a = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < a.count; i++) { shape(v.fromBufferAttribute(a, i)); a.setXYZ(i, v.x, v.y, v.z); }
  geo.computeVertexNormals(); return geo;
};
const helmet = new THREE.Group(); scene.add(helmet);
const BOTTOM = PI * 0.86;
const paint = canvas(2048, 1024), p = paint.getContext('2d'), paintTex = tex(paint);
helmet.add(new THREE.Mesh(shaped(new THREE.SphereGeometry(1, 200, 160, 0, PI * 2, 0, BOTTOM)), gloss({ map: paintTex })));
const dark = gloss({ color: '#08121f' });
const lip = shape(new THREE.Vector3(Math.sin(BOTTOM), Math.cos(BOTTOM), 0));
const rim = new THREE.Mesh(new THREE.TorusGeometry(lip.x, 0.045, 24, 140), dark);
rim.rotation.x = PI / 2; rim.position.y = lip.y; helmet.add(rim);
const under = new THREE.Mesh(new THREE.CircleGeometry(lip.x, 90), dark);
under.rotation.x = PI / 2; under.position.y = lip.y; helmet.add(under);

// Visor: a raised slice of the sphere with rounded ends.
const P = 2.15, T0 = PI * 0.36, T = PI * 0.245, VW = 1500, VH = 560;
const visorGeo = (rad) => shaped(new THREE.SphereGeometry(rad, 200, 90, PI / 2 - P / 2, P, T0, T));
const pill = (g, inset) => { g.beginPath(); g.roundRect(inset, inset, VW - inset * 2, VH - inset * 2, (VH - inset * 2) * 0.47); g.fill(); };
const mask = (ring) => { const c = canvas(VW, VH), g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, VW, VH);
  g.fillStyle = '#fff'; pill(g, 2); if (ring) { g.fillStyle = '#000'; pill(g, 34); } return new THREE.CanvasTexture(c); };
helmet.add(new THREE.Mesh(visorGeo(1.035), gloss({ color: '#e8edf0', alphaMap: mask(true), alphaTest: 0.5 })));
const eyes = canvas(VW, VH), e = eyes.getContext('2d'), eyeTex = tex(eyes);
helmet.add(new THREE.Mesh(visorGeo(1.028), new THREE.MeshPhysicalMaterial({ color: '#04080f', roughness: 0.1, metalness: 0.4,
  clearcoat: 1, clearcoatRoughness: 0.2, envMap: scene.environment, envMapIntensity: 0.12, alphaMap: mask(false), alphaTest: 0.5,
  emissive: '#ffffff', emissiveMap: eyeTex, emissiveIntensity: 1.0 })));

for (const side of [-1, 1]) {
  const a = side * (P / 2 + 0.03), out = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
  for (const [rad, h, d, m] of [[0.17, 0.14, 1.02, gloss({ color: '#e8edf0' })], [0.075, 0.18, 1.02, gloss({ color: '#1d477a' })]]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, h, 64), m); c.position.copy(out).multiplyScalar(d); c.quaternion.copy(q); helmet.add(c);
  }
}

const svg = (box, w, h, body) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i);
  i.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="' + box + '" preserveAspectRatio="none">' + body + '</svg>'); });

window.render = async (name, yaw) => {
  const [eyeShapes, mouth] = FACES[name];
  const eyeImg = await svg('-62 -26 124 60', VW, VH, eyeShapes);
  e.fillStyle = '#000'; e.fillRect(0, 0, VW, VH); e.drawImage(eyeImg, 0, 0, VW, VH); eyeTex.needsUpdate = true;

  const row = (t) => (t / PI) * 1024;
  p.fillStyle = '#1b4272'; p.fillRect(0, 0, 2048, 1024);
  const chin = row(PI * 0.632);
  const lime = p.createLinearGradient(0, chin, 0, row(BOTTOM));
  lime.addColorStop(0, '#d4fb52'); lime.addColorStop(1, '#a6d628');
  p.fillStyle = lime; p.fillRect(0, chin, 2048, 1024 - chin);
  p.fillStyle = '#f4f6f2'; p.fillRect(0, chin - 10, 2048, 16);
  for (const x of [512, 1536]) {
    p.fillStyle = '#b4e51f'; p.fillRect(x - 100, 0, 200, row(T0) + 10);
    p.fillStyle = '#f4f6f2'; p.fillRect(x - 34, 0, 68, row(T0) + 10);
  }
  // Mouth, widened to make up for the sphere narrowing towards the chin.
  const at = PI * 0.768, unit = 1024 / PI / 56, w = 60 * unit / Math.sin(at) * 1.05, h = 28 * unit;
  const mouthImg = await svg('-30 37 60 28', Math.round(w), Math.round(h), mouth);
  p.drawImage(mouthImg, 512 - w / 2, row(at) - h / 2, w, h); paintTex.needsUpdate = true;

  helmet.rotation.set(-0.19, yaw * 0.8, 0);
  r.render(scene, cam);
  return r.domElement.toDataURL('image/png');
};
window.ready = true;
</script>`;

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1040, height: 1040 } });
page.on('pageerror', (err) => console.error(err.message));
await page.route('http://mascot.test/**', (route) => {
  const path = new URL(route.request().url()).pathname;
  if (path === '/') return route.fulfill({ contentType: 'text/html', body: html });
  return route.fulfill({ contentType: 'text/javascript', body: readFileSync(join(modules, path)) });
});
await page.goto('http://mascot.test/');
await page.waitForFunction(() => window.ready);
const shots = [];
for (const [name, yaw] of [['happy', -0.32], ['shocked', 0], ['annoyed', 0.32], ['wink', -0.55]]) {
  shots.push(await page.evaluate(([n, y]) => window.render(n, y), [name, yaw]));
}
const sheet = await browser.newPage({ viewport: { width: 1040, height: 1040 } });
await sheet.setContent(`<body style="margin:0;padding:10px;background:#1a1a1a;display:grid;grid-template-columns:500px 500px;gap:20px">` +
  shots.map((s) => `<img src="${s}" width="500" height="500">`).join(''));
writeFileSync(join(here, 'mascot', 'preview-3d.png'), await sheet.screenshot());
await browser.close();
