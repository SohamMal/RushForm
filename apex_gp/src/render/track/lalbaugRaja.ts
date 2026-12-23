import * as THREE from 'three';
import { CityKit, type Frame } from './cityKit';
import { buildCrowd, type Seat } from './crowd';
import { chainShaderPatch } from './shaderPatch';
import { sign, tiled } from './mumbaiPlaces';
import { box, cyl } from './indiaKit';

/**
 * Lalbaugcha Raja in his pandal (visual only). The figure is an original sculpture made by tools/raja; the crown,
 * throne and pandal are built here. Figure units: feet at y = 0, crown top at 6.5, +z towards the viewer.
 */
const petal = (l: number, w: number) => { const q = new THREE.Shape(); q.moveTo(-w * 0.55, 0); q.quadraticCurveTo(-w * 1.1, l * 0.55, 0, l); q.quadraticCurveTo(w * 1.1, l * 0.55, w * 0.55, 0); return new THREE.ExtrudeGeometry(q, { depth: 0.03, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.02, bevelSegments: 1, curveSegments: 5 }); };
const ball = (r: number, n = 12) => new THREE.SphereGeometry(r, n, Math.round(n * 0.7));
const lathe = (p: [number, number][], n = 24) => new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), n);
const S = 2.05; // metres per figure unit

/** Lit by the pandal's own lamps: part of the surface colour is given back as light. */
function lampLit(m: THREE.MeshStandardMaterial, amount: number): THREE.MeshStandardMaterial {
  chainShaderPatch(m, `lampLit${amount}`, (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(1.12, 0.92, 0.66) * ${amount.toFixed(2)};`); });
  return m;
}

const metals = new Map<number, THREE.MeshStandardMaterial>();
/** Gilt that catches the lamps but keeps its shading. */
function gilt(color: number, lit: number): THREE.MeshStandardMaterial {
  let m = metals.get(color);
  if (!m) { m = lampLit(new THREE.MeshStandardMaterial({ color, roughness: 0.34, metalness: 0.55, side: THREE.DoubleSide }), lit); metals.set(color, m); }
  return m;
}

/** The gold disc behind his head: rings of spirals and beads round a plain centre. */
function swirlDisc(aniso: number): THREE.CanvasTexture {
  const n = 1024, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (g) {
    const o = n / 2, R = n / 2;
    g.fillStyle = '#c8902c'; g.beginPath(); g.arc(o, o, R, 0, 7); g.fill();
    const ring = (r: number, w: number, col: string) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(o, o, r, 0, 7); g.stroke(); };
    const beads = (r: number, k: number, s: number, col: string) => { g.fillStyle = col; for (let i = 0; i < k; i++) { const a = i / k * 6.283; g.beginPath(); g.arc(o + Math.cos(a) * r, o + Math.sin(a) * r, s, 0, 7); g.fill(); } };
    const spirals = (r: number, k: number, s: number) => { g.lineWidth = s * 0.22; g.strokeStyle = '#ffe08a'; for (let i = 0; i < k; i++) { const a = i / k * 6.283, x = o + Math.cos(a) * r, y = o + Math.sin(a) * r; g.beginPath(); for (let t = 0; t < 14; t += 0.2) g.lineTo(x + Math.cos(t + a) * s * t / 14, y + Math.sin(t + a) * s * t / 14); g.stroke(); } };
    ring(R * 0.985, R * 0.03, '#f6d06a'); beads(R * 0.95, 96, R * 0.012, '#c8141e'); ring(R * 0.92, R * 0.012, '#f6d06a');
    spirals(R * 0.83, 30, R * 0.075); ring(R * 0.73, R * 0.012, '#f6d06a'); beads(R * 0.7, 72, R * 0.011, '#2a4fd0');
    spirals(R * 0.6, 22, R * 0.07); ring(R * 0.5, R * 0.02, '#f6d06a'); beads(R * 0.47, 48, R * 0.012, '#c8141e');
    const gr = g.createRadialGradient(o, o, 0, o, o, R * 0.45); gr.addColorStop(0, '#f8d77a'); gr.addColorStop(1, '#d9a23e'); g.fillStyle = gr; g.beginPath(); g.arc(o, o, R * 0.44, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  return t;
}

/** Eyes, brows and tilak, painted at runtime and laid on the sculpted face. */
function faceTexture(aniso: number): THREE.CanvasTexture {
  const n = 1024, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (g) {
    const X = (x: number) => (x + 0.48) / 0.96 * n, Y = (y: number) => (5.51 - y) / 0.96 * n, U = n / 0.96;
    for (const s of [-1, 1]) {
      g.save(); g.translate(X(s * 0.285), Y(4.9)); g.scale(s * U, U); g.lineCap = 'round';
      const eye = () => { g.beginPath(); g.moveTo(-0.11, 0.022); g.bezierCurveTo(-0.06, -0.06, 0.06, -0.068, 0.13, -0.01); g.bezierCurveTo(0.07, 0.055, -0.05, 0.062, -0.11, 0.022); g.closePath(); };
      eye(); g.fillStyle = '#fff6ee'; g.fill(); g.save(); eye(); g.clip();
      g.fillStyle = '#7a2a1c'; g.beginPath(); g.arc(0, 0, 0.046, 0, 7); g.fill(); g.fillStyle = '#3a120c'; g.beginPath(); g.arc(0, 0, 0.03, 0, 7); g.fill(); g.fillStyle = '#0c0604'; g.beginPath(); g.arc(0, 0, 0.017, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(0.016 * s, -0.016, 0.01, 0, 7); g.fill(); g.restore();
      g.strokeStyle = '#1a0c08'; g.lineWidth = 0.014; g.beginPath(); g.moveTo(-0.114, 0.024); g.bezierCurveTo(-0.06, -0.062, 0.06, -0.072, 0.15, -0.024); g.stroke();
      g.lineWidth = 0.005; g.strokeStyle = '#8a3a28'; g.beginPath(); g.moveTo(-0.11, 0.024); g.bezierCurveTo(-0.05, 0.062, 0.07, 0.056, 0.13, -0.01); g.stroke();
      g.strokeStyle = '#120806'; g.lineWidth = 0.026; g.beginPath(); g.moveTo(-0.09, -0.13); g.bezierCurveTo(-0.02, -0.19, 0.1, -0.19, 0.19, -0.11); g.stroke();
      g.restore();
    }
    // Tilak: an orange-red trident with a yellow heart, red Om below, and a small rising sun on the trunk.
    g.save(); g.translate(X(0), Y(5.17)); g.scale(U * 1.3, U * 1.3); g.lineCap = 'round'; g.lineJoin = 'round';
    const prong = (sx: number) => { g.beginPath(); g.moveTo(sx * 0.075, -0.1); g.bezierCurveTo(sx * 0.07, -0.02, sx * 0.05, 0.035, sx * 0.012, 0.05); g.lineTo(sx * 0.03, 0.05); g.bezierCurveTo(sx * 0.075, 0.03, sx * 0.095, -0.03, sx * 0.075, -0.1); g.fill(); };
    g.fillStyle = '#e8401c'; prong(-1); prong(1);
    g.beginPath(); g.moveTo(-0.014, 0.05); g.lineTo(0, -0.11); g.lineTo(0.014, 0.05); g.fill();
    g.fillStyle = '#ffd34a'; g.beginPath(); g.ellipse(0, 0.035, 0.03, 0.012, 0, 0, 7); g.fill();
    g.fillStyle = '#c8141e'; g.font = '700 0.11px "Nirmala UI", "Mangal", sans-serif'; g.textAlign = 'center'; g.fillText('ॐ', 0, 0.17);
    g.fillStyle = '#f2661c'; g.beginPath(); g.arc(0, 0.255, 0.035, Math.PI, 0); g.fill();
    g.strokeStyle = '#f2661c'; g.lineWidth = 0.005; for (let i = 0; i < 7; i++) { const a = Math.PI + (i + 0.5) / 7 * Math.PI; g.beginPath(); g.moveTo(Math.cos(a) * 0.045, 0.255 + Math.sin(a) * 0.045); g.lineTo(Math.cos(a) * 0.062, 0.255 + Math.sin(a) * 0.062); g.stroke(); }
    g.strokeStyle = 'rgba(214,60,40,0.75)'; g.lineWidth = 0.004; for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(i * 0.005, 0.27); g.lineTo(i * 0.024, 0.39); g.stroke(); }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  return t;
}

function sculpture(aniso: number): THREE.LOD {
  const lod = new THREE.LOD(); lod.name = 'Lalbaugcha Raja';
  const clay = lampLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48 }), 0.27), metal = lampLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.7 }), 0.34);
  void fetch(`${import.meta.env.BASE_URL}assets/ganpati.bin`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`ganpati: ${r.status}`)))).then((buf) => {
    const N = 49, depth = new Float32Array(buf, 0, N * N); let o = depth.byteLength;
    const count = new Uint32Array(buf, o, 1)[0], head = new Uint32Array(buf, o, 1 + count * 2); o += head.byteLength;
    const meshes: THREE.Mesh[] = [];
    for (let l = 0; l < count; l++) {
      const v = head[1 + l * 2], t = head[2 + l * 2], p = new Int16Array(buf, o, v * 3); o += v * 6 + ((4 - (v * 6) % 4) % 4);
      const n = new Int8Array(buf, o, v * 4); o += v * 4;
      const q = new Uint8Array(buf, o, v * 4); o += v * 4;
      const idx = new Uint32Array(buf, o, t * 3); o += t * 12;
      const pos = new Float32Array(v * 3), nor = new Float32Array(v * 3), col = new Float32Array(v * 3), c = new THREE.Color();
      for (let i = 0; i < v; i++) {
        for (let j = 0; j < 3; j++) { pos[i * 3 + j] = p[i * 3 + j] / 5000; nor[i * 3 + j] = n[i * 4 + j] / 127; }
        c.setRGB(q[i * 4] / 255, q[i * 4 + 1] / 255, q[i * 4 + 2] / 255, THREE.SRGBColorSpace).toArray(col, i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      const m = new THREE.Mesh(g, l % 2 ? metal : clay); m.castShadow = l % 2 === 0; m.receiveShadow = true; meshes.push(m);
    }
    const face = new THREE.PlaneGeometry(0.96, 0.96, N - 1, N - 1).translate(0, 5.03, 0), fp = face.getAttribute('position');
    for (let i = 0; i < fp.count; i++) { const ix = i % N, iy = N - 1 - Math.floor(i / N); fp.setZ(i, depth[iy * N + ix] + 0.022); }
    face.computeVertexNormals();
    const paint = lampLit(new THREE.MeshStandardMaterial({ map: faceTexture(aniso), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }), 0.27);
    for (let l = 0; l < count; l += 2) { const g = new THREE.Group(), f = new THREE.Mesh(face, paint); f.receiveShadow = true; g.add(meshes[l], meshes[l + 1], f); lod.addLevel(g, l ? 95 : 0); }
  }).catch((e: unknown) => console.warn(e));
  return lod;
}

/** Crown, halo of petals, ear pearls, trunk ornament and chakra. */
function regalia(k: CityKit, g: Frame): void {
  const gold = gilt(0xf0b53c, 0.3), deep = gilt(0xb87a22, 0.28), blue = k.paint(0x1d3fb8, 0.15, 0.2, 0.5), green = k.paint(0x0e7a4e, 0.15, 0.2, 0.4), ruby = k.paint(0xb3122e, 0.15, 0.2, 0.4), pearl = gilt(0xfff0d8, 0.3);
  const c = g.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.15, 0)); // the crown sits high, leaving a tall forehead
  // Crown: a broad band, a rounded top with a knob, and an ornate front plate holding the big blue stone.
  k.put(gold, lathe([[0.58, 0], [0.65, 0.03], [0.65, 0.1], [0.6, 0.13], [0.6, 0.28], [0.66, 0.31], [0.64, 0.38], [0.6, 0.42], [0.6, 0.52], [0.54, 0.64], [0.44, 0.73], [0.3, 0.79], [0.16, 0.81], [0.17, 0.86], [0.23, 0.9], [0.25, 0.98], [0.2, 1.06], [0.12, 1.1], [0.07, 1.18], [0.09, 1.22], [0, 1.3]], 40).scale(1, 1, 0.95), c, 0, 5.2, 0.12);
  for (let r = 0; r < 2; r++) for (let i = 0; i < 44; i++) { const a = i / 44 * Math.PI * 2; k.put(r ? pearl : gold, ball(0.038, 6), c, Math.cos(a) * 0.655, 5.24 + r * 0.31, 0.12 + Math.sin(a) * 0.622, 0, false); }
  const plate = new THREE.Shape(); plate.moveTo(-0.5, 0); plate.bezierCurveTo(-0.52, 0.22, -0.3, 0.34, -0.14, 0.42); plate.quadraticCurveTo(-0.04, 0.5, 0, 0.62); plate.quadraticCurveTo(0.04, 0.5, 0.14, 0.42); plate.bezierCurveTo(0.3, 0.34, 0.52, 0.22, 0.5, 0); plate.quadraticCurveTo(0, 0.08, -0.5, 0);
  const pg = new THREE.ExtrudeGeometry(plate, { depth: 0.05, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2, curveSegments: 10 }), pp = pg.getAttribute('position');
  for (let i = 0; i < pp.count; i++) pp.setZ(i, pp.getZ(i) - pp.getX(i) ** 2 * 1.1);
  pg.computeVertexNormals(); k.put(gold, pg.rotateX(-0.12), c, 0, 5.24, 0.7);
  for (const s of [-1, 1]) for (const [x, y, R] of [[0.26, 5.5, 0.07], [0.36, 5.36, 0.05], [0.14, 5.68, 0.045]] as const) k.put(gold, new THREE.TorusGeometry(R, 0.017, 6, 16, 5).rotateZ(s > 0 ? 0 : Math.PI), c, s * x, y, 0.79 - x * x, 0, false);
  k.put(gold, new THREE.TorusGeometry(0.16, 0.035, 8, 28), c, 0, 5.47, 0.8, 0, false); k.put(blue, ball(0.14, 18).scale(1, 1.05, 0.6), c, 0, 5.47, 0.8, 0, false);
  for (const s of [-1, 1]) { k.put(ruby, ball(0.06, 10), c, s * 0.3, 5.42, 0.73, 0, false); k.put(green, ball(0.06, 10), c, s * 0.52, 5.36, 0.52, 0, false); k.put(ruby, ball(0.05, 10), c, s * 0.62, 5.36, 0.3, 0, false); }
  k.put(ruby, ball(0.045, 10), c, 0, 5.75, 0.76, 0, false);
  // A ring of gold leaves round the crown, and the big swirled gold disc behind his head.
  for (const [n, R, l, w, z, m] of [[22, 0.7, 0.46, 0.15, -0.06, gold], [22, 0.62, 0.34, 0.12, 0.0, deep]] as const) for (let i = 0; i < n; i++) { const a = (i + (m === deep ? 0.5 : 0)) / n * Math.PI * 2; if (Math.sin(a + Math.PI / 2) < -0.35) continue; k.put(m, petal(l, w).translate(0, R, z).rotateZ(a), c, 0, 5.45, 0); }
  const disc = new THREE.MeshStandardMaterial({ map: swirlDisc(k.aniso), roughness: 0.34, metalness: 0.5, transparent: true });
  k.put(lampLit(disc, 0.3), new THREE.CircleGeometry(1.62, 64), c, 0, 5.05, -0.34, 0, false);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.put(i ? pearl : gold, ball(i ? 0.045 : 0.085, 8), g, s * 1.02, 4.52 - i * 0.095, 0.22, 0, false);
  // Gold ornament on the trunk, a leaf with a ruby, bent round the trunk.
  const leaf = new THREE.Shape(); leaf.moveTo(0, -0.3); leaf.bezierCurveTo(-0.12, -0.2, -0.2, -0.05, -0.17, 0.08); leaf.quadraticCurveTo(-0.12, 0.2, 0, 0.24); leaf.quadraticCurveTo(0.12, 0.2, 0.17, 0.08); leaf.bezierCurveTo(0.2, -0.05, 0.12, -0.2, 0, -0.3);
  const lg = new THREE.ExtrudeGeometry(leaf, { depth: 0.02, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 2, curveSegments: 8 }), lp = lg.getAttribute('position');
  for (let i = 0; i < lp.count; i++) lp.setZ(i, lp.getZ(i) - lp.getX(i) ** 2 * 2.4);
  lg.computeVertexNormals();
  const trunk = g.clone().multiply(new THREE.Matrix4().makeTranslation(0, 4.27, 1.0)).multiply(new THREE.Matrix4().makeRotationX(-0.43)).multiply(new THREE.Matrix4().makeScale(0.78, 0.78, 1));
  k.put(gold, lg, trunk, 0, 0, 0, 0, false); k.put(ruby, ball(0.055, 10).scale(1, 1.3, 0.6), trunk, 0, 0.0, 0.05, 0, false);
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; k.put(pearl, ball(0.016, 5), trunk, Math.sin(a) * 0.09, Math.cos(a) * 0.12, 0.04 - (Math.sin(a) * 0.09) ** 2 * 2.4, 0, false); }
  // Chakra on the raised finger.
  const red = k.paint(0xd9401f, 0.5, 0, 0.35);
  k.put(gold, cyl(0.17, 0.17, 0.06, 20).rotateX(Math.PI / 2), g, -2.03, 5.24, 0.14, 0, false); k.put(red, ball(0.08, 10), g, -2.03, 5.24, 0.18, 0, false);
  for (let i = 0; i < 16; i++) k.put(i % 2 ? red : gold, new THREE.ConeGeometry(0.05, i % 2 ? 0.26 : 0.32, 5).translate(0, i % 2 ? 0.28 : 0.31, 0).rotateZ(i / 16 * Math.PI * 2), g, -2.03, 5.24, 0.14, 0, false);
}

/** Dark carved throne with a blue velvet back, the gada, and Mushak with his laddoo. */
function throne(k: CityKit, g: Frame): void {
  const bronze = gilt(0x8a7430, 0.24), dark = k.paint(0x1f4a3c, 0.55, 0.3, 0.1), gold = gilt(0xe2a638, 0.29), velvet = k.paint(0x17358f, 0.75, 0, 0.35), red = k.paint(0x9c1424, 0.8, 0, 0.2);
  k.put(dark, box(4.6, 1.7, 1.9), g, 0, 0.85, -0.55); k.put(gold, box(4.8, 0.14, 2.1), g, 0, 1.72, -0.55); k.put(gold, box(4.8, 0.14, 2.1), g, 0, 0.1, -0.55); k.put(red, box(6.4, 0.12, 3.4), g, 0, 0.02, 1.1, 0, false);
  const oval = (rx: number, ry: number, d: number) => cyl(1, 1, d, 48).rotateX(Math.PI / 2).scale(rx, ry, 1);
  k.put(dark, oval(2.5, 2.95, 0.3), g, 0, 4.2, -1.3); k.put(velvet, oval(1.5, 1.95, 0.1), g, 0, 4.25, -1.02, 0, false);
  for (const [n, rx, ry, r, z, m] of [[44, 1.55, 2.0, 0.11, -1.0, gold], [34, 1.85, 2.3, 0.2, -1.08, bronze], [38, 2.2, 2.65, 0.22, -1.12, bronze], [42, 2.55, 3.0, 0.24, -1.2, gold]] as const)
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; k.put(m, ball(r, 9).scale(0.72, 1.25, 0.6).rotateZ(a - Math.PI / 2), g, Math.cos(a) * rx, 4.2 + Math.sin(a) * ry, z, 0, false); }
  for (const s of [-1, 1]) {
    k.put(bronze, cyl(0.3, 0.38, 1.7, 14), g, s * 2.15, 0.85, 0.85); k.put(gold, cyl(0.42, 0.42, 0.12, 14), g, s * 2.15, 1.72, 0.85); k.put(bronze, box(0.55, 0.4, 2.1), g, s * 2.15, 1.95, 0);
    // Blue lotus on each armrest.
    for (const [cnt, L, W, z, col, off] of [[12, 0.5, 0.2, 1.0, 0x1f3fb4, 0], [12, 0.38, 0.17, 1.06, 0x3d63dc, 0.5], [8, 0.24, 0.13, 1.12, 0x7f9cf0, 0.25]] as const) for (let i = 0; i < cnt; i++) k.put(k.paint(col, 0.6, 0, 0.35), petal(L, W).rotateX(0.35).rotateZ((i + off) / cnt * Math.PI * 2), g, s * 2.2, 2.25, z, 0, false);
    k.put(gold, ball(0.12, 12), g, s * 2.2, 2.25, 1.16, 0, false);
  }
  k.put(gold, lathe([[0, 0], [0.42, 0.02], [0.46, 0.14], [0.3, 0.3], [0.34, 0.4], [0.2, 0.55], [0.1, 0.72], [0.07, 1.9], [0.12, 1.95], [0.1, 2.05], [0, 2.15]], 20), g, 2.75, 0.05, 1.6);
  const fur = k.paint(0x7d6146, 0.7, 0, 0.3), laddoo = k.paint(0xf0a01e, 0.8, 0, 0.3);
  const m = g.clone().multiply(new THREE.Matrix4().makeTranslation(-2.75, 0.05, 1.7)).multiply(new THREE.Matrix4().makeRotationY(0.9));
  k.put(fur, ball(0.27).scale(0.85, 1.05, 1), m, 0, 0.36, 0); k.put(fur, ball(0.22).scale(0.85, 0.9, 1.3), m, 0, 0.78, 0.2); for (const s of [-1, 1]) { k.put(fur, ball(0.12).scale(1, 1.1, 0.4), m, s * 0.17, 0.99, 0.1, 0, false); k.put(fur, cyl(0.05, 0.06, 0.3, 6).rotateX(1.1), m, s * 0.13, 0.5, 0.36, 0, false); }
  k.put(laddoo, ball(0.12), m, 0, 0.54, 0.5, 0, false);
  k.put(gold, lathe([[0, 0], [0.42, 0.02], [0.5, 0.1]], 24), g, 0, 0.1, 2.75, 0, false);
  for (let r = 0, n = 9; r < 4; r++, n -= 3) for (let i = 0; i < Math.max(1, n); i++) { const a = i / Math.max(1, n) * 6.283, R = n > 0 ? n * 0.036 : 0; k.put(r % 2 ? k.paint(0xfff0d8, 0.7, 0, 0.2) : laddoo, ball(0.11, 8).scale(1, 1.1, 1), g, Math.cos(a) * R, 0.24 + r * 0.16, 2.75 + Math.sin(a) * R, 0, false); }
}

/** The pandal: a golden hall open to the road, the Raja on a stage under lamps and marigolds, devotees at his feet. */
export function lalbaugchaRaja(k: CityKit, s: number, side: 1 | -1, turn = 0): void {
  metals.clear();
  const f = k.frame(s, side, k.B + 19).multiply(new THREE.Matrix4().makeRotationY(turn)), W = 27, H = 21, D = 17;
  k.keep(f, 10, 13);
  const maroon = k.paint(0x7d1226, 0.8, 0, 0.12), red = k.paint(0xb01c2c, 0.85, 0, 0.12), gold = k.paint(0xdda23a, 0.38, 0.6, 0.22), cream = k.paint(0xf3e2ba, 0.75, 0, 0.12), saffron = k.paint(0xf07818, 0.85, 0, 0.18), orange = k.paint(0xf28c1c, 0.95, 0, 0.16), yellow = k.paint(0xf7c23a, 0.95, 0, 0.16), glow = k.paint(0xffe2a0, 0.5, 0, 1.6);
  // Carved gilt panels: arches with peacock-feather fans and beaded courses.
  const panel = tiled(k, 5, (c, n) => {
    c.fillStyle = '#6a3a12'; c.fillRect(0, 0, n, n);
    const pen = (col: string, w: number) => { c.strokeStyle = col; c.lineWidth = w; };
    for (let i = 0; i < 9; i++) { c.fillStyle = i % 2 ? '#e9b648' : '#a8701e'; c.beginPath(); c.ellipse(n / 2 + Math.cos(Math.PI * i / 8) * n * 0.3, n * 0.55 - Math.sin(Math.PI * i / 8) * n * 0.32, n * 0.045, n * 0.09, Math.PI / 2 - Math.PI * i / 8, 0, 7); c.fill(); }
    pen('#f0c25a', n * 0.02); c.beginPath(); c.moveTo(n * 0.1, n); c.lineTo(n * 0.1, n * 0.5); c.quadraticCurveTo(n * 0.14, n * 0.1, n / 2, n * 0.07); c.quadraticCurveTo(n * 0.86, n * 0.1, n * 0.9, n * 0.5); c.lineTo(n * 0.9, n); c.stroke();
    pen('#c98a2a', n * 0.012); for (let r = 1; r < 5; r++) { c.beginPath(); c.arc(n / 2, n * 0.72, r * n * 0.05, 0, 7); c.stroke(); }
    c.fillStyle = '#12508a'; c.beginPath(); c.arc(n / 2, n * 0.72, n * 0.05, 0, 7); c.fill();
    c.fillStyle = '#ffe39a'; for (let i = 0; i < 24; i++) { c.beginPath(); c.arc((i + 0.5) / 24 * n, n * 0.02, n * 0.012, 0, 7); c.fill(); c.beginPath(); c.arc(n * 0.03, (i + 0.5) / 24 * n, n * 0.012, 0, 7); c.fill(); }
  });
  lampLit(panel, 0.32); panel.roughness = 0.5;
  const face = (w: number, h: number, x: number, y: number, z: number, ry: number) => { const p = new THREE.PlaneGeometry(w, h), uv = p.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h); k.put(panel, p.rotateY(ry), f, x, y, z, 0, false); };
  // Shell: stage, back and side walls (gilt inside, cloth outside), roof and ceiling.
  k.put(maroon, box(W, 2.2, D), f, 0, 1.1, 0); k.put(gold, box(W + 0.3, 0.3, D + 0.3), f, 0, 2.15, 0);
  k.put(red, box(W, H, 0.6), f, 0, H / 2, -D / 2); for (const x of [-1, 1]) k.put(red, box(0.6, H, D), f, x * W / 2, H / 2, 0);
  k.put(maroon, box(W + 1, 0.8, D + 1), f, 0, H + 0.4, 0);
  face(W - 1, H - 3, 0, 2.2 + (H - 3) / 2, -D / 2 + 0.35, 0); for (const x of [-1, 1]) face(D - 1, H - 3, x * (W / 2 - 0.35), 2.2 + (H - 3) / 2, 0, -x * Math.PI / 2);
  // Pillars: turned gold shafts, banded in red.
  const shaft = lathe([[1.15, 0], [1.15, 0.7], [0.85, 1], [0.95, 1.5], [0.72, 1.9], [0.72, 6], [0.95, 6.3], [0.72, 6.6], [0.7, 11.6], [1.0, 12.1], [0.75, 12.5], [1.35, 13.6], [1.35, 14.1]], 20);
  for (const [x, z] of [[-12, 8.2], [12, 8.2], [-8.6, -4.5], [8.6, -4.5]] as const) { k.put(gold, shaft, f, x, 2.3, z); for (let i = 0; i < 7; i++) k.put(i % 2 ? maroon : cream, cyl(0.76, 0.76, 0.35, 20), f, x, 5 + i * 1.4, z, 0, false); }
  // Front arch and fascia with his name.
  const sh = new THREE.Shape(); sh.moveTo(-13.4, 0); sh.lineTo(-13.4, 5); sh.lineTo(13.4, 5); sh.lineTo(13.4, 0); sh.lineTo(11.2, 0);
  for (let i = 0; i < 9; i++) { const a = (i + 1) / 9, x = 11.2 - a * 22.4, y = 3.1 * Math.sqrt(Math.max(0, 1 - (1 - 2 * a) ** 2)), m = (i + 0.5) / 9; sh.quadraticCurveTo(11.2 - m * 22.4, 3.1 * Math.sqrt(1 - (1 - 2 * m) ** 2) + 0.7, x, y); }
  k.put(gold, new THREE.ExtrudeGeometry(sh, { depth: 0.7, bevelEnabled: false, curveSegments: 6 }), f, 0, H - 5, D / 2 - 0.1);
  k.put(maroon, box(W + 1.6, 4.6, 1), f, 0, H + 2.4, D / 2 + 0.3); for (const y of [0.2, 4.6]) k.put(gold, box(W + 2.2, 0.4, 1.3), f, 0, H + y, D / 2 + 0.3);
  sign(k, f, 'लालबागचा राजा', 19, 3.7, 0, H + 2.4, D / 2 + 0.86, '#7d1226', '#ffd45e', 0.9);
  sign(k, f, 'गणपती बाप्पा मोरया', 14, 1.7, 0, 1.2, D / 2 + 0.12, '#7d1226', '#ffd45e', 0.34);
  for (const x of [-1, 0, 1]) { const h = x ? 3.2 : 5; k.put(gold, lathe([[1.5, 0], [1.6, 0.25], [1.2, 0.5], [1.4, 1], [0.9, 1.7], [0.35, 2.3], [0.42, 2.5], [0.1, 2.9], [0, 3.4]], 24).scale(h / 3.4, h / 3.4, h / 3.4), f, x * 12, H + 4.8, D / 2 - 0.4); }
  for (const x of [-10.5, 10.5]) { k.put(gold, cyl(0.07, 0.09, 6, 6), f, x, H + 7.5, 4, 0, false); const flag = new THREE.BufferGeometry(); flag.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 4, -1.1, 0.6, 0, -2.4, 0, 0, -2.4, 0, 4, -1.1, 0.6, 0, 0, 0], 3)); flag.computeVertexNormals(); flag.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2)); k.put(saffron, flag, f, x, H + 10.4, 4, 0, false); }
  // Bulbs round the arch, marigold strings, cloth swags and two chandeliers.
  for (let i = 0; i <= 44; i++) k.put(glow, ball(0.13, 6), f, -14 + i / 44 * 28, H + 0.2, D / 2 + 1, 0, false);
  for (const x of [-13.3, 13.3]) for (let i = 0; i < 26; i++) k.put(glow, ball(0.12, 6), f, x, 2.8 + i * 0.68, D / 2 + 0.45, 0, false);
  const strand = (x: number, y: number, z: number, n: number, d = 0.32) => { for (let i = 0; i < n; i++) k.put(i % 6 === 5 ? red : Math.floor(i / 3) % 2 ? orange : yellow, ball(0.21, 6), f, x, y - i * d, z, 0, false); };
  for (let i = 0; i < 17; i++) { const x = -10.4 + i * 1.3, u = Math.abs(x) / 10.4; strand(x, H - 5 + 3.1 * Math.sqrt(Math.max(0, 1 - u * u)) - 0.2, D / 2 + 0.8, 3 + Math.round(u * u * 13)); }
  for (let i = 0; i < 9; i++) { k.put(k.paint(i % 2 ? 0xb01c2c : 0xf3e2ba, 0.85, 0, 0.4), new THREE.CylinderGeometry(1.5, 1.5, D - 1, 14, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).scale(1, 0.7, 1), f, -12 + i * 3, H - 0.1, 0, 0, false); }
  for (const x of [-6.6, 6.6]) { for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, R = 1.3 - r * 0.38; k.put(glow, ball(0.13, 6), f, x + Math.cos(a) * R, H - 4.6 - r * 0.45, 3.4 + Math.sin(a) * R, 0, false); } k.put(gold, cyl(0.06, 0.06, 4, 5), f, x, H - 2.6, 3.4, 0, false); k.light(f, x, H - 4.8, 3.4); }
  // Steps down to the road side, brass lamps, flower heaps.
  for (const x of [-10, 10]) for (let i = 0; i < 5; i++) k.put(red, box(4.6, 0.44, 0.7), f, x, 0.22 + i * 0.42, D / 2 + 3.2 - i * 0.65);
  for (const x of [-6.2, 6.2]) { k.put(gold, lathe([[0.7, 0], [0.7, 0.2], [0.2, 0.4], [0.16, 2.2], [0.5, 2.4], [0.12, 2.6], [0.12, 3.3], [0.75, 3.5], [0.7, 3.6], [0, 3.6]], 16), f, x, 2.3, 7); k.put(glow, ball(0.2, 8).scale(1, 1.7, 1), f, x, 6.2, 7, 0, false); k.light(f, x, 6.3, 7.1); }
  // The Raja himself.
  const g = f.clone().multiply(new THREE.Matrix4().makeTranslation(0, 3.1, 0.4)).multiply(new THREE.Matrix4().makeScale(S, S, S));
  k.put(gold, box(16, 0.8, 9.6), f, 0, 2.7, 1.6);
  throne(k, g); regalia(k, g);
  const idol = sculpture(k.aniso); idol.applyMatrix4(g); k.group.add(idol);
  // Devotees either side, looking up at him.
  const seats: Seat[] = [], face0 = new THREE.Vector3();
  for (let i = 0; i < 90; i++) {
    const e = i % 2 ? 1 : -1, p = new THREE.Vector3(e * (5.4 + k.rng.next() * 9), 0.15, D / 2 + 1.6 + k.rng.next() * 3.6).applyMatrix4(f); if (k.distance(p.x, p.z) < k.B + 1.5) continue;
    face0.set(-e * 9, 0, D / 2 + 9).applyMatrix4(f); seats.push({ x: p.x, y: 0.15, z: p.z, facing: Math.atan2(face0.x - p.x, face0.z - p.z), light: 1 });
  }
  k.group.add(buildCrowd(seats, k.aniso, 23));
}
