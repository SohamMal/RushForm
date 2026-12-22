import * as THREE from 'three';
import type { TrackModel } from '../../sim/track/trackModel';
import { CityKit, facade, type Facade, type Frame } from './cityKit';
import { archPath, box, cyl, onion, pierced, V } from './indiaKit';
import type { Footprint } from './scenery';
import { chainShaderPatch } from './shaderPatch';
import { venueOf } from './themes';
import { clothFlag } from './cloth';
import { buildForest, FOREST } from './forest';
import { palms } from './coastPalms';
import { sparkle, valleyFalls } from './sahyadriSpray';
import { signs } from './sahyadriSigns';
import { CANYON, HOLES, MALSHEJ, POOL, SPIRE, aare, beachAt, bowl, canyon, crag, malshej } from './sahyadriPlaces';
import { blossomCard, leafCard, boulders, breakers, crossCard, flowerCarpet, garlands, gurab, train } from './sahyadriSea';
import { fall, fallMaterial, flames, groundHoles, lake, mist, reflect, wetU } from './wet';

/**
 * Sahyadri Ghat Circuit (visual only): the Western Ghats in the monsoon. The first stretch, start line to turn one: a lake on the left, a Maratha fort gate over the road under its hill fort, lamp towers, a lakeside
 * temple, and the great basalt wall of the Ghats with its waterfalls straight ahead. All buildings are our own
 * designs in the Maratha style, not copies of real monuments.
 *
 * Three.js coordinates: x east, z south. The start straight runs west along z = 0 (track s = 700 - x).
 */
const GATE = 470, HILL = { x: 215, z: -345, r: 215 }, PLATEAU = { x: 70, z: -1150, r: 190 };
/** Places along the lap, by distance from the start line. */
const FLOWERS = { from: 2500, to: 3350 }, RIM = { from: 3390, to: 3925 }, SEA = { from: 4125, to: 4850 }, SEAFORT = { from: 4430, to: 4630 }, MARKET = { from: 5896, to: 6068, gate: 6084 }, VIADUCT = { x: 1721, z: -688, x0: 1502, x1: 1986 };
/** The causeway's centreline as z for a given x (it runs almost due east). */
const causeway = (x: number) => -831 - THREE.MathUtils.clamp((x - 960) / 800, 0, 1) * 19;
const ss = THREE.MathUtils.smoothstep;

function hash(i: number, j: number): number { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vn(x: number, z: number): number { const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), p = hash(i, j), q = hash(i + 1, j), r = hash(i, j + 1), s = hash(i + 1, j + 1); return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v; }
function fbm(x: number, z: number, o = 4): number { let s = 0, a = 0.5, t = 0; for (let i = 0; i < o; i++) { s += a * vn(x, z); t += a; const y = 0.8 * z * 2.03 - 0.6 * x * 2.03; x = 0.8 * x * 2.03 + 0.6 * z * 2.03 + 11.3; z = y; a *= 0.5; } return s / t; }
/** Lava steps: [where the cliff starts, how far it takes, how high it rises]. */
const steps = (t: number, list: [number, number, number][]) => list.reduce((h, [at, run, rise]) => h + rise * ss(t, at, at + run), 0);

/** Metres out from the lake shore (negative on land). */
const lakeDepth = (x: number, z: number) => Math.min(z - 27 - 9 * vn(x / 60, 3), x + 500 + 40 * vn(z / 50, 8), 660 - x, 430 + 50 * vn(x / 90, 5) - z);

/** Distance to the centreline to within a few centimetres, from points 2 m apart; anything beyond 60 m reads as far. */
function quickDistance(k: CityKit): (x: number, z: number) => number {
  const C = 30, cells = new Map<number, number[]>(), L = k.track.length;
  for (let s = 0; s < L; s += 2) { const p = k.track.poseAt(s, 0), i = Math.floor(p.x / C), j = Math.floor(-p.y / C); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const key = (i + a + 500) * 1000 + j + b + 500, l = cells.get(key); if (l) l.push(p.x, -p.y); else cells.set(key, [p.x, -p.y]); } }
  return (x, z) => { const l = cells.get((Math.floor(x / C) + 500) * 1000 + Math.floor(z / C) + 500); if (!l) return 1e4; let d = 1e8; for (let q = 0; q < l.length; q += 2) { const a = l[q] - x, b = l[q + 1] - z, e = a * a + b * b; if (e < d) d = e; } return Math.sqrt(d); };
}

class Ghats {
  private readonly pts: number[] = [];
  private readonly fortX: number;
  constructor(private readonly k: CityKit) { for (let s = 0; s < k.track.length; s += 8) { const p = k.track.poseAt(s, 0); this.pts.push(p.x, -p.y); } this.fortX = k.track.poseAt((SEAFORT.from + SEAFORT.to) / 2, 0).x; }
  private readonly near = new Map<string, number[]>();
  /** Distance to the road; anything beyond 175 m only has to read as far. */
  road(x: number, z: number): number {
    const i = Math.floor(x / 120), j = Math.floor(z / 120), key = `${i},${j}`; let l = this.near.get(key);
    if (!l) { l = []; const p = this.pts, cx = (i + 0.5) * 120, cz = (j + 0.5) * 120; for (let q = 0; q < p.length; q += 2) if (Math.hypot(p[q] - cx, p[q + 1] - cz) < 262) l.push(p[q], p[q + 1]); this.near.set(key, l); }
    let d = 1e8; for (let q = 0; q < l.length; q += 2) { const a = l[q] - x, b = l[q + 1] - z, e = a * a + b * b; if (e < d) d = e; } return Math.sqrt(d);
  }
  /** Metres offshore before the causeway and its fort are taken out; negative on land. */
  rawSea(x: number, z: number): number { return Math.min(-744 - z, x - 1012); }
  sea(x: number, z: number): number { const w = this.rawSea(x, z); if (w < -20) return w; const c = causeway(x), fort = Math.max(Math.abs(x - this.fortX) - 104, Math.abs(z - c + 72) - 146); return Math.min(w, this.road(x, z) - this.k.B - 1.6 - (z < c ? beachAt(x) : 0), fort); }
  /** 1 where the land falls away under the cloud, north of the rim. */
  bay(x: number, z: number): number { return ss(x, 300, 400) * (1 - ss(x, 900, 985)) * ss(z, -1330, -1180) * (1 - ss(z, -640, -600)); }
  height(x: number, z: number): number {
    const wet = Math.max(lakeDepth(x, z), this.rawSea(x, z)); if (wet > -6) return 0;
    const d = this.road(x, z); if (d < this.k.B + 8) return 0;
    const gully = Math.abs(2 * vn(x / 38 + 7, z / 38) - 1), rough = fbm(x / 75, z / 75);
    // The wall of the Ghats, west of turn one.
    const wt = -722 - x + 95 * (fbm(z / 120, 4.2) - 0.5) + 26 * (gully - 0.5) - Math.max(0, Math.abs(z + 40) - 620) * 0.6;
    const west = steps(wt, [[-46, 52, 26], [2, 15, 92], [40, 30, 14], [74, 14, 78], [118, 30, 16], [150, 16, 74], [230, 160, 70]]) * (0.86 + 0.28 * vn(z / 210, 1.7));
    // The fort hill: grassy skirts, two sheer bands, a flat top.
    const ht = HILL.r - Math.hypot((x - HILL.x) * 0.86, z - HILL.z) + 44 * (fbm(x / 95 + 5, z / 95) - 0.5) + 14 * (gully - 0.5);
    const hill = steps(ht, [[-6, 74, 44], [66, 9, 48], [84, 12, 6], [98, 7, 26]]);
    // Flat-topped ranges all round the horizon.
    const out = Math.hypot(Math.max(-640 - x, 0, x - 2060), Math.max(-820 - z, 0, z - 330)), m = fbm(x / 330 + 2.2, z / 330 + 9.1, 5);
    const mesa = ss(out, 70, 330) * (1 - 0.8 * ss(x, 420, 560) * (1 - ss(x, 1180, 1330)) * (1 - ss(z, -1000, -900))) * (steps((m - 0.40) * 900, [[0, 70, 52], [56, 26, 74], [104, 34, 16], [134, 22, 70], [180, 60, 34]]) + 14 * rough);
    const roll = ss(d, 55, 170) * 17 * Math.max(0, rough - 0.36) * 1.6;
    // The plateau fort north of the flowers, and the falls behind the viaduct.
    const pt = PLATEAU.r - Math.hypot((x - PLATEAU.x) * 0.8, z - PLATEAU.z) + 40 * (fbm(x / 90 + 15, z / 90) - 0.5) + 16 * (gully - 0.5), pu = (x - PLATEAU.x) * 0.92 + (z - PLATEAU.z) * 0.38, pv = (z - PLATEAU.z) * 0.92 - (x - PLATEAU.x) * 0.38,
      ridge = 150 - Math.hypot(Math.max(Math.abs(pu) - 150, 0), pv) + 10 * (fbm(x / 70, z / 70) - 0.5) + 8 * (gully - 0.5) + pt * 0, peak = 66 - Math.hypot((pu + 20) * 0.72, pv) + 14 * (gully - 0.5),
      plateau = steps(ridge, [[0, 84, 44], [84, 9, 52], [102, 7, 26]]) + steps(peak, [[0, 18, 14], [14, 7, 46], [26, 24, 8]]);
    const ft = Math.min((x - 1690) * 0.42 + (z + 452) * 0.907, (x - 1622) * 0.9, (2270 - x) * 0.9) + 34 * (fbm(x / 80, z / 80 + 9) - 0.5) + 16 * (gully - 0.5) - Math.max(0, z + 70) * 0.8, dudh = steps(ft, [[-26, 34, 12], [10, 9, 58], [30, 16, 9], [48, 11, 72], [76, 22, 12], [102, 13, 62], [140, 90, 40]]);
    const bump = Math.max(...[[1470, 54], [2020, 62]].map(([bx, br]) => 34 * ss(br - Math.hypot(x - bx, z - VIADUCT.z), 0, 26)));
    const pr = 118 - Math.hypot((x + 470) * 0.75, z + 1010) + 36 * (fbm(x / 80 + 3, z / 80) - 0.5) + 14 * (gully - 0.5), prabal = steps(pr, [[-60, 90, 60], [34, 9, 58], [48, 14, 10], [62, 8, 40]]);
    const h = Math.max(west, hill, mesa, plateau, dudh, bump, prabal, 0) + roll + (rough - 0.5) * 7 * Math.min(1, Math.max(west, hill, mesa, plateau, dudh) / 40);
    return Math.max(0, h) * ss(d, this.k.B + 8, this.k.B + 62) * ss(-wet, 6, 46) * (1 - this.bay(x, z)) * ss(Math.min(Math.hypot(x - POOL.x, z - POOL.z), 1e9) + 5 * (gully - 0.5), POOL.r + 9, POOL.r + 19);
  }
  build(): THREE.Group {
    const cell = 9, x0 = -1700, z0 = -2000, nx = 474, nz = 345, H = new Float32Array(nx * nz), g = new THREE.Group(), mat = ghatMaterial();
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = this.height(x0 + i * cell, z0 + j * cell);
    const at = (i: number, j: number) => H[Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))], T = 43, v = V(0, 0, 0);
    for (let tj = 0; tj < nz - 1; tj += T) for (let ti = 0; ti < nx - 1; ti += T) {
      const pos: number[] = [], nor: number[] = [], idx: number[] = [], id = new Map<number, number>();
      const vert = (i: number, j: number) => {
        const key = j * nx + i, had = id.get(key); if (had !== undefined) return had;
        v.set(at(i - 1, j) - at(i + 1, j), 2 * cell, at(i, j - 1) - at(i, j + 1)).normalize(); const h = H[key];
        id.set(key, pos.length / 3); pos.push(x0 + i * cell, h - 0.6 * (1 - ss(h, 0, 2)), z0 + j * cell); nor.push(v.x, v.y, v.z); return pos.length / 3 - 1;
      };
      for (let j = tj; j < Math.min(nz - 1, tj + T); j++) for (let i = ti; i < Math.min(nx - 1, ti + T); i++) {
        if (Math.max(at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)) < 0.05) continue;
        const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
        // Split along the flatter diagonal, so cliff edges run clean.
        if (Math.abs(at(i, j) - at(i + 1, j + 1)) < Math.abs(at(i + 1, j) - at(i, j + 1))) idx.push(a, c, d, a, d, b); else idx.push(a, c, b, b, c, d);
      }
      if (!idx.length) continue;
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setIndex(idx);
      const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.name = 'ghats'; g.add(m);
    }
    return g;
  }
}

/** Wet basalt in lava bands with grass on every ledge, all from the slope: no texture seams on cliffs. */
function ghatMaterial(ao = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  chainShaderPatch(m, ao ? 'ghats-ao' : 'ghats', (sh) => {
    if (ao) { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n attribute float aAo; varying float vAo;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vAo = aAo;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying float vAo;'); }
    sh.uniforms.uNoise = wetU.uNoise; sh.uniforms.uT = wetU.uT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWp, vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position; vWn = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWp, vWn; uniform sampler2D uNoise; uniform float uT; float gRock, gSeep;
        vec4 tri(vec3 p, vec3 w) { return texture2D(uNoise, p.zy) * w.x + texture2D(uNoise, p.xz) * w.y + texture2D(uNoise, p.xy) * w.z; }`)
      .replace('#include <map_fragment>', `
        vec3 wn = normalize(vWn), w = pow(abs(wn), vec3(4.0)); w /= w.x + w.y + w.z; vec3 wide = vec3(1.0, 2.6, 1.0);
        vec4 a = tri(vWp / 97.0, w), b = tri(vWp * wide / 34.0, w), c = tri(vWp * wide / 9.0, w), e = tri(vWp / 2.9, w);
        float band = texture2D(uNoise, vec2(vWp.y / 46.0 + (a.r - 0.5) * 0.10, 0.37)).g, slope = wn.y + (b.r - 0.5) * 0.34 + (c.g - 0.5) * 0.22;
        gRock = 1.0 - smoothstep(0.60, 0.74, slope);
        float ledge = smoothstep(0.60, 0.70, band * 0.55 + c.b * 0.45 + (a.b - 0.5) * 0.25); gRock *= 1.0 - 0.85 * ledge;
        vec3 rock = mix(vec3(0.020, 0.019, 0.020), vec3(0.105, 0.088, 0.072), band * 0.6 + (b.g - 0.5) * 0.9 + (c.r - 0.5) * 0.6 + 0.12); rock *= 0.55 + 0.9 * e.r;
        float wx = w.x / max(w.x + w.z, 1e-4), sx = wx > 0.5 ? vWp.z : vWp.x + 311.0; // run the water down the face, whichever way it looks
        gSeep = 0.0 * smoothstep(0.64, 0.74, texture2D(uNoise, vec2(sx / 57.0, vWp.y / 900.0)).b + (e.g - 0.5) * 0.10) * gRock * smoothstep(0.46, 0.62, texture2D(uNoise, vec2(sx / 530.0 + 0.3, vWp.y / 2100.0)).r); rock = mix(rock, vec3(0.36, 0.41, 0.44), gSeep * 0.5 * smoothstep(0.35, 0.65, texture2D(uNoise, vec2(sx / 6.0, vWp.y / 40.0 + uT * 0.12)).r));
        vec3 grass = mix(vec3(0.030, 0.075, 0.012), vec3(0.125, 0.205, 0.028), a.g * 0.65 + (b.b - 0.5) * 0.7 + 0.15) * (0.55 + 0.9 * e.b);
        grass = mix(grass, vec3(0.018, 0.045, 0.012) * (0.5 + e.r), smoothstep(0.52, 0.62, c.a * 0.6 + b.a * 0.4) * 0.75);
        diffuseColor.rgb = mix(grass, rock * ${ao ? '1.7 * vAo' : '1.0'}, gRock)${ao ? ' * vAo' : ''};`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = mix(1.0, ${ao ? '0.97' : 'mix(0.86, 0.6, gSeep)'}, gRock);`)
      .replace('#include <normal_fragment_maps>', `
        { float hgt = (c.r * 0.9 + b.g * 1.6) * mix(0.5, 2.6, gRock) + e.r * 0.28; vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1), far = 1.0 / (1.0 + length(vViewPosition) * 0.010);
          vec3 gr = sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2) * far; normal = normalize(abs(det) * normal - gr); }`);
  });
  return m;
}

/** Dressed black basalt: courses of worn blocks, moss in the joints, dark streaks of rain. */
function basalt(aniso: number): Facade {
  const f = facade(aniso, 311, 8, 8, [0xa39a90, 0x8c847c, 0xb4a898], 0, (c, _l, r, W, H) => {
    c.fillStyle = '#3a332b'; c.fillRect(0, 0, W, H);
    const rows = 11, h = H / rows;
    for (let j = 0; j < rows; j++) for (let x = -r.next() * 30; x < W;) {
      const w = 24 + r.next() * 30, v = 122 + r.next() * 74, warm = r.next() * 12; c.fillStyle = `rgb(${v + warm},${v + warm * 0.4},${v - 4})`; c.fillRect(x + 0.8, j * h + 0.8, w - 1.6, h - 1.6);
      c.fillStyle = 'rgba(255,240,220,0.13)'; c.fillRect(x + 1, j * h + 1, w - 2, 1.4); c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(x + 1, (j + 1) * h - 3, w - 2, 2);
      for (let i = 0; i < 12; i++) { c.fillStyle = r.next() < 0.5 ? 'rgba(20,16,12,0.3)' : 'rgba(210,196,176,0.13)'; c.fillRect(x + 2 + r.next() * (w - 5), j * h + 2 + r.next() * (h - 5), 1 + r.next() * 3, 1 + r.next() * 2); }
      x += w;
    }
    for (let i = 0; i < 150; i++) { c.fillStyle = `rgba(${50 + r.next() * 40},${84 + r.next() * 40},26,${0.16 + r.next() * 0.34})`; c.beginPath(); c.ellipse(r.next() * W, Math.round(r.next() * rows) * h, 2 + r.next() * 9, 1 + r.next() * 2.6, 0, 0, 7); c.fill(); }
  });
  for (const m of [...f.mats, (f.mats[0].userData.tint as { mat: THREE.MeshStandardMaterial }).mat]) { m.roughness = 0.58; m.envMapIntensity = 0.9; m.normalScale.set(1.5, 1.5); }
  return f;
}

export function buildSahyadri(track: TrackModel, footprints: Footprint[], aniso: number): THREE.Group {
  const fire: number[] = [], k = new CityKit(track, footprints, aniso, 1674), B = k.B, sky = venueOf('sahyadri').sky, rng = k.rng, t0 = performance.now(); groundHoles.glsl = HOLES;
  k.halo = { size: 3.4, opacity: 0.34, colour: 0xff9a48 }; k.bakeReach = 15;
  const burn = (f: Frame, x: number, y: number, z: number, h: number) => { const p = V(x, y, z).applyMatrix4(f); fire.push(p.x, p.y, p.z, h); };
  wetU.uSun.value.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - sky.elevation), THREE.MathUtils.degToRad(sky.azimuth)); wetU.uSunC.value.set(sky.sun); wetU.uHaze.value.set(sky.haze); wetU.uFogR.value.set(sky.fogNear, sky.fogFar);
  const ghats = new Ghats(k), land = ghats.build(); reflect(land);
  k.distance = quickDistance(k); // tens of thousands of plants ask for it
  const S = basalt(aniso), stone = S.mats[0], stone2 = S.mats[1], pale = S.mats[2], trim = k.paint(0x6e655b, 0.82), wood = k.paint(0x3a2114, 0.85), iron = k.paint(0x26262a, 0.5, 0.7), tile = k.paint(0x6d2f1f, 0.85), gold = k.paint(0xe0a83a, 0.4, 0.8), ember = k.paint(0xffc46a, 0.5, 0, 3), white = k.paint(0xd8cfbd, 0.9);
  // Blocks and drums carry the masonry at one size everywhere.
  const scaleUv = (g: THREE.BufferGeometry, u: number, v: number) => { const a = g.getAttribute('uv'); for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * u, a.getY(i) * v); return g; };
  const seg = (v: number) => Math.max(1, Math.min(12, Math.round(v / 3)));
  const block = (w: number, h: number, d: number) => { const nx = seg(w), ny = seg(h), nz = seg(d), side = (nz + 1) * (ny + 1), cap = (nx + 1) * (nz + 1), g = new THREE.BoxGeometry(w, h, d, nx, ny, nz), a = g.getAttribute('uv'); for (let i = 0; i < a.count; i++) { const q = i < 2 * side ? 0 : i < 2 * side + 2 * cap ? 2 : 4, [u, v] = q < 2 ? [d, h] : q < 4 ? [w, d] : [w, h]; a.setXY(i, a.getX(i) * u / 8, a.getY(i) * v / 8); } return g; };
  const drum = (r0: number, r1: number, h: number, n = 28) => scaleUv(new THREE.CylinderGeometry(r0, r1, h, n, seg(h)), Math.max(1, Math.round(2 * Math.PI * r1 / 8)), h / 8);
  // Maratha merlon: a broad leaf with a pointed tip.
  const leaf = (() => { const s = new THREE.Shape(); s.moveTo(-0.85, 0); s.lineTo(-0.85, 0.85); s.quadraticCurveTo(-0.85, 1.55, 0, 2.15); s.quadraticCurveTo(0.85, 1.55, 0.85, 0.85); s.lineTo(0.85, 0); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: 0.8, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -0.4); return scaleUv(g, 0.125, 0.125); })();
  const crownRound = (f: Frame, x: number, y: number, z: number, r: number, step = 2.15, a0 = 0, a1 = Math.PI * 2) => { const n = Math.round((a1 - a0) * r / step); for (let i = 0; i < n; i++) { const a = a0 + (i + 0.5) / n * (a1 - a0); k.put(stone2, leaf, f, x + Math.sin(a) * r, y, z + Math.cos(a) * r, a); } };
  const crownLine = (f: Frame, x0: number, x1: number, y: number, z: number, step = 2.15) => { const n = Math.max(1, Math.round((x1 - x0) / step)); for (let i = 0; i < n; i++) k.put(stone2, leaf, f, x0 + (i + 0.5) / n * (x1 - x0), y, z); };
  const flags: [THREE.Vector3, number][] = []; // only two on the whole stretch: over the gate and on the hill fort
  const flag = (f: Frame, x: number, y: number, z: number, pole: number, size: number) => {
    k.put(wood, cyl(0.05 * size ** 0.5, 0.09 * size ** 0.5, pole, 7), f, x, y + pole / 2, z); k.put(gold, onion(0.12 * size ** 0.5, 1.2, 8), f, x, y + pole, z);
    const p = V(x, y + pole - 0.2, z).applyMatrix4(f); flags.push([p, size]);
  };
  const torch = (f: Frame, x: number, y: number, z: number, post = 0) => {
    if (post) { k.put(iron, cyl(0.06, 0.09, post, 6), f, x, y - post / 2, z); k.put(iron, cyl(0.42, 0.2, 0.4, 10), f, x, y, z); }
    else { k.put(iron, box(0.12, 0.12, 0.9), f, x, y - 0.3, z - 0.45); k.put(iron, cyl(0.36, 0.16, 0.4, 8), f, x, y, z); }
    burn(f, x, y + 0.15, z, 1.5); k.light(f, x, y + 0.7, z);
  };
  const bastion = (f: Frame, x: number, z: number, r: number, h: number, low = 0, guns = 0) => {
    k.put(stone, drum(r, r * 1.16, h - low, 30), f, x, (h + low) / 2, z);
    k.put(trim, cyl(r * 1.06, r * 1.0, 0.7, 30), f, x, h - 0.1, z); k.put(trim, cyl(r * 1.09, r * 1.11, 0.5, 30), f, x, h * 0.42, z);
    crownRound(f, x, h + 0.2, z, r * 0.98);
    for (let i = 0; i < guns; i++) { const a = (i - (guns - 1) / 2) * 0.7; k.put(iron, cyl(0.26, 0.42, 3.4, 10).rotateX(Math.PI / 2), f, x + Math.sin(a) * (r + 0.3), h + 0.75, z + Math.cos(a) * (r + 0.3), a); }
  };

  /* ---- the gate */
  const pose = track.poseAt(GATE, 0), G = k.at(pose.x, -pose.y, Math.atan2(-Math.cos(pose.heading), Math.sin(pose.heading)));
  const gatehouse = (G: Frame, name: string, drums: boolean, zenda: boolean) => {
    const O = B + 1, H = 25, R = 10.5, bx = O + R - 1.2; // half opening, wall height, bastion radius and offset
    for (const z of [5.2, -5.2]) k.put(stone, scaleUv(pierced(bx * 2, H + 0.4, 1.6, [archPath(0, O * 2, 19.9)]), 0.125, 0.125), G, 0, -0.4, z); // sunk, so its foot does not show as a strip on the road
    // Passage between the two faces: side walls, a ribbed vault, open doors with spikes.
    for (const s of [-1, 1]) { k.put(stone2, block(1, 12.4, 10), G, s * (O + 0.4), 6.2, 0); for (let i = 0; i < 5; i++) torch(G, s * (O - 0.75), 6.4, -4 + i * 2 - (s > 0 ? 0 : 0), 0); }
    const vault: THREE.Vector3[] = []; const [, up, down] = archPath(0, O * 2 + 0.3, 19.6).curves; for (let i = 0; i <= 14; i++) { const q = i < 7 ? up.getPoint(i / 7) : down.getPoint((i - 7) / 7); vault.push(V(q.x, q.y, 0)); } // only the curved top: the outline also runs along the ground
    for (let i = 0; i < 14; i++) k.rod(stone2, G, V(vault[i].x, vault[i].y + 0.3, 0), V(vault[i + 1].x, vault[i + 1].y + 0.3, 0), 0.4, 4);
    k.put(stone2, block(O * 2 + 2, 3.4, 10), G, 0, 22.6, 0);
    for (const s of [-1, 1]) {
      bastion(G, s * bx, 3, R, H + 3, 0, 3);
      // Niche with a lotus on each face, and carved lotus wheels in the corners of the arch.
      for (const [x, y, r] of [[s * (O - 3.4), 18.6, 1.7]] as const) { k.put(pale, new THREE.TorusGeometry(r, 0.18, 6, 24), G, x, y, 6.05); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; k.put(pale, new THREE.SphereGeometry(0.42, 7, 5).scale(0.62, 1.35, 0.35).rotateZ(-a), G, x + Math.sin(a) * r * 0.55, y + Math.cos(a) * r * 0.55, 6.08); } k.put(gold, new THREE.SphereGeometry(0.34, 10, 6).scale(1, 1, 0.5), G, x, y, 6.15); }
      const door = 7.2, D = k.at(0, 0); D.copy(G).multiply(new THREE.Matrix4().makeRotationY(s * (Math.PI / 2 - 0.16)).setPosition(s * (O - 0.35), 0, 6.4 + door / 2 - 3.4));
      k.put(wood, box(door, 11, 0.5), D, 0, 5.5, 0); for (let y = 1; y < 11; y += 1.65) { k.put(iron, box(door, 0.22, 0.6), D, 0, y, 0); for (let x = -3; x <= 3; x += 1) k.put(iron, new THREE.ConeGeometry(0.15, 0.7, 5).rotateX(-s * Math.PI / 2), D, x, y + 0.8, -s * 0.55); }
    }
    // Moulded frame round the arch and a carved name board.
    const rim = archPath(0, O * 2 + 1.4, 20.4).getPoints(12); for (let i = 1; i + 2 < rim.length; i++) k.rod(pale, G, V(rim[i].x, rim[i].y, 6.05), V(rim[i + 1].x, rim[i + 1].y, 6.05), 0.38, 6);
    for (const y of [21.6, H]) k.put(trim, box(bx * 2 - R * 1.5, 0.55, 12.6), G, 0, y, 0);
    if (name) {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 160; const c = cv.getContext('2d');
    if (c) { c.fillStyle = '#1d1712'; c.fillRect(0, 0, 1024, 160); c.strokeStyle = '#c8963c'; c.lineWidth = 7; c.strokeRect(9, 9, 1006, 142); c.font = 'bold 104px "Nirmala UI", "Noto Sans Devanagari", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#f0bf5a'; c.fillText(name, 512, 88); }
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = aniso;
    k.put(new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.55 }), new THREE.PlaneGeometry(14, 2.2), G, 0, 23.4, 6.36);
    }
    // Drum house over the gate: carved wooden posts under a double tiled roof.
    crownLine(G, -bx + R, bx - R, H + 0.2, 5.6); crownLine(G, -bx + R, bx - R, H + 0.2, -5.6);
    if (drums) {
    k.put(trim, box(19, 1.2, 9.4), G, 0, H + 0.6, 0);
    for (let i = 0; i < 7; i++) for (const z of [-3.8, 3.8]) { const x = -8.4 + i * 2.8; k.put(wood, box(0.42, 4.6, 0.42), G, x, H + 3.5, z); k.put(wood, box(1.5, 0.35, 0.36), G, x, H + 5.4, z); if (i < 6) { k.put(wood, box(2.5, 0.12, 0.12), G, x + 1.4, H + 2.3, z); k.light(G, x + 1.4, H + 4.6, z * 0.6); k.put(ember, new THREE.SphereGeometry(0.16, 6, 5), G, x + 1.4, H + 4.6, z * 0.9, 0, false); } }
    const roof = (w: number, d: number, y: number, h: number, top: number) => k.put(tile, new THREE.CylinderGeometry(top, 1, 1, 4, 5).rotateY(Math.PI / 4).scale(w / Math.SQRT2, h, d / Math.SQRT2), G, 0, y + h / 2, 0);
    roof(23, 13, H + 5.6, 2.3, 0.66); k.put(wood, box(12.6, 1.5, 6.2), G, 0, H + 8.4, 0); roof(16, 9, H + 9, 3, 0.18);
    for (const x of [-1.6, 0, 1.6]) k.put(gold, onion(0.42, 1.3, 10), G, x, H + 11.9, 0);
    }
    if (zenda) flag(G, 0, H + 12, 0, 9, 4.4);
  };
  const mahaDarwaja = (G: Frame, H: number, R: number, set: number, zenda: boolean) => {
    const O = B + 1, bx = O + R - 1.5; k.put(stone, scaleUv(pierced(bx * 2, H - 2.6, 4.5, [archPath(0, O * 2, H - 6.6)]), 0.125, 0.125), G, 0, -0.4, -set); crownLine(G, -O - 2, O + 2, H - 3, -set + 1.6); k.put(trim, box(O * 2 + 6, 0.5, 5), G, 0, H - 3.2, -set);
    const rim = archPath(0, O * 2 + 1.2, H - 6.2).getPoints(12); for (let i = 1; i + 2 < rim.length; i++) k.rod(pale, G, V(rim[i].x, rim[i].y, -set + 2.4), V(rim[i + 1].x, rim[i + 1].y, -set + 2.4), 0.42, 6);
    for (const s of [-1, 1]) { k.put(pale, new THREE.TorusGeometry(1.2, 0.2, 6, 24), G, s * (O - 3), H - 6.2, -set + 2.4); k.put(pale, new THREE.SphereGeometry(0.6, 10, 6).scale(1, 1, 0.5), G, s * (O - 3), H - 6.2, -set + 2.4);
      k.put(stone, drum(R, R * 1.24, H + 5, 36), G, s * bx, (H - 5) / 2, 1); k.put(trim, cyl(R * 1.03, R * 1.0, 0.6, 36), G, s * bx, H - 0.1, 1); k.put(trim, cyl(R * 1.10, R * 1.11, 0.45, 36), G, s * bx, H * 0.62, 1); crownRound(G, s * bx, H + 0.2, 1, R * 0.97);
      for (let row = 0; row < 2; row++) for (let i = 0; i < 9; i++) { const a = -1.35 + i * 0.34 + row * 0.17; k.put(iron, box(0.32, 1.1, 0.3), G, s * bx + Math.sin(a) * R * (1.02 + 0.05 * row), H - 3.4 - row * 4.2, 1 + Math.cos(a) * R * (1.02 + 0.05 * row), a, false); } torch(G, s * (O - 0.4), 6, -set + 3.6, 0); }
    if (zenda) flag(G, -bx, H, 1, 9, 4);
  };
  mahaDarwaja(G, 22, 13, 5, true); for (const x of [-9, 9]) torch(G, B + 1 + 13 - 1.5 - 4.6 + x * 0.86, 4.6, 17.2 - (x > 0 ? 0.6 : 1.6), 4.6);

  /* ---- fort walls: down into the lake, up the hill, and round its rim */
  const rampart = (pts: [number, number][], H: number, thick: number, every: number, r: number) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [xa, za] = pts[i], [xb, zb] = pts[i + 1], L = Math.hypot(xb - xa, zb - za), ya = ghats.height(xa, za), yb = ghats.height(xb, zb), lo = Math.min(ya, yb) - 5, top = (ya + yb) / 2 + H, f = k.at((xa + xb) / 2, (za + zb) / 2, Math.atan2(-(zb - za), xb - xa));
      k.put(stone, block(L + thick * 0.4, top - lo, thick), f, 0, (top + lo) / 2, 0); crownLine(f, -L / 2, L / 2, top, thick / 2 - 0.5); crownLine(f, -L / 2, L / 2, top, -thick / 2 + 0.5);
      if (i % every === 0) bastion(k.at(xa, za), 0, 0, r, ya + H + 3, ya - 7);
    }
  };
  const line = (x0: number, z0: number, x1: number, z1: number, n: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n]);
  rampart(line(pose.x - 2, 33, pose.x - 2, 74, 4), 14, 4.5, 9, 5); bastion(k.at(pose.x - 2, 78), 0, 0, 9, 19, -2, 3);
  rampart(line(pose.x - 2, -33, pose.x - 14, -128, 9), 12, 4.5, 4, 6);
  const rimPts: [number, number][] = [];
  for (let i = 0; i <= 74; i++) { const a = i / 74 * Math.PI * 2; let r = 250; while (r > 40 && ghats.height(HILL.x + Math.sin(a) * r / 0.86, HILL.z + Math.cos(a) * r) < 117) r -= 3; r -= 5; rimPts.push([HILL.x + Math.sin(a) * r / 0.86, HILL.z + Math.cos(a) * r]); }
  rampart(rimPts, 9, 4, 7, 6.5);
  const top = (x: number, z: number) => k.at(x, z).setPosition(x, ghats.height(x, z), z);
  flag(top(HILL.x + 20, HILL.z + 60), 0, 0, 0, 34, 11);
  { // the palace on the summit: a pillared hall and granaries
    const P = top(HILL.x - 20, HILL.z + 30); k.put(stone, block(46, 9, 22), P, 0, 4, 0); k.put(tile, new THREE.CylinderGeometry(0.5, 1, 1, 4).rotateY(Math.PI / 4).scale(50 / Math.SQRT2, 8, 26 / Math.SQRT2), P, 0, 12.4, 0); for (let i = 0; i < 9; i++) k.put(ember, box(1.6, 3, 0.2), P, -20 + i * 5, 4.5, 11.1, 0, false);
    k.put(stone2, block(16, 13, 16), P, 44, 5, 8); k.put(white, onion(6, 1.1, 18), P, 44, 11.5, 8);
  }

  /* ---- lamp towers (deepmala), flanking the road and by the temple */
  const deepmala = (f: Frame, x: number, z: number, h: number, y = 0) => {
    for (let i = 0; i < 3; i++) k.put(stone2, drum(h * (0.235 - i * 0.04), h * (0.245 - i * 0.04), h * 0.05, 8), f, x, y + h * (0.025 + i * 0.05), z);
    k.put(stone, drum(h * 0.05, h * 0.115, h * 0.8, 20), f, x, y + h * 0.55, z);
    for (let j = 0; j < 10; j++) { const v = y + h * (0.23 + j * 0.075), r = h * (0.112 - 0.0058 * j); k.put(trim, cyl(r * 1.1, r * 1.05, h * 0.012, 20), f, x, v - h * 0.012, z); for (let i = 0; i < 10; i++) { const a = (i + (j % 2) / 2) / 10 * Math.PI * 2, R = r + h * 0.035, px = x + Math.sin(a) * R, pz = z + Math.cos(a) * R; k.put(stone2, box(h * 0.022, h * 0.016, h * 0.06), f, x + Math.sin(a) * (r + h * 0.012), v, z + Math.cos(a) * (r + h * 0.012), a, false); burn(f, px, v + h * 0.008, pz, h * 0.05); if ((i + j * 3) % 5 === 0) k.light(f, px, v + h * 0.026, pz); } }
    k.put(gold, onion(h * 0.045, 1.4, 12), f, x, y + h * 0.95, z);
  };
  // Fire bowls along both sides, their light running down the wet road.
  for (let s = 180; s < 1130; s += 32) for (const side of [1, -1] as const) if (Math.abs(s - GATE) > 24 && (side > 0 || s > 345)) torch(k.frame(s, side, B + 1.4), 0, 3.1, 0, 3.1);

  /* ---- temple on its own steps in the lake */
  {
    const T = k.at(382, 52, Math.PI); // front towards the road (north)
    for (let i = 0; i < 9; i++) k.put(i % 2 ? stone : stone2, block(40 + i * 2.6, 0.5, 30 + i * 2.6), T, 0, 3.4 - i * 0.45, 0);
    k.put(stone, block(30, 1.4, 20), T, 0, 4.3, 0);
    // Pillared porch.
    for (const x of [-6, -2, 2, 6]) for (const z of [2.5, 8]) { k.put(pale, drum(0.55, 0.62, 4.4, 8), T, x, 7.2, z); k.put(trim, box(1.7, 0.4, 1.7), T, x, 5.2, z); k.put(trim, box(1.9, 0.5, 1.9), T, x, 9.5, z); }
    k.put(stone2, block(15.5, 0.9, 9), T, 0, 10.2, 5.2); k.put(trim, box(17, 0.35, 10.6), T, 0, 10.8, 5.2); k.put(stone2, new THREE.CylinderGeometry(0.42, 1, 1, 4, 4).rotateY(Math.PI / 4).scale(15 / Math.SQRT2, 3, 9 / Math.SQRT2), T, 0, 12.4, 5.2);
    for (const x of [-4, 0, 4]) { k.put(gold, new THREE.SphereGeometry(0.4, 10, 8).scale(1, 0.9, 1), T, x, 8.7, 8); k.light(T, x, 7.8, 6); }
    // Sanctum and star-shaped spire with its ribs and rows of small towers.
    k.put(stone, block(11, 7, 9), T, 0, 8.5, -4.6); k.put(ember, box(2.4, 4, 0.2), T, 0, 7, 0.05, 0, false);
    for (let i = 0; i < 11; i++) { const r = 6.1 * (1 - (i / 11) ** 1.7 * 0.8), y = 12.2 + i * 1.18; k.put(i % 2 ? pale : stone2, drum(r * 0.94, r, 0.95, 16), T, 0, y, -4.6); k.put(trim, cyl(r * 1.02, r * 0.94, 0.24, 16), T, 0, y + 0.58, -4.6, 0, false); if (i < 8) for (let a = 0; a < 8; a++) { const q = (a + 0.5) / 8 * Math.PI * 2; k.put(pale, onion(0.42, 1.5, 7), T, Math.sin(q) * r, y - 0.2, -4.6 + Math.cos(q) * r, 0, false); } }
    k.put(trim, new THREE.SphereGeometry(1.9, 18, 8).scale(1, 0.42, 1), T, 0, 25.4, -4.6); k.put(gold, onion(0.85, 1.4, 14), T, 0, 26, -4.6);
    deepmala(T, -14, 5, 12, 3.6); deepmala(T, 14, 5, 12, 3.6);
    for (let i = 0; i < 9; i++) torch(T, -20 + i * 5, 4.4, 15.4, 0.9);
    k.put(stone, block(9, 1.2, 26), T, 0, 0.6, 26); // causeway to the road
  }

  /* ---- pit garages as a low fort arcade: two arched bays per team box, torches between them */
  if (track.pit) { const pit = track.pit, step = pit.def.boxSpacing, n = pit.def.boxCount, wrap = (s: number) => ((s % track.length) + track.length) % track.length;
    for (let i = 0; i < n; i++) { const f = k.frame(wrap(pit.boxS(i)), -1, pit.garageRight);
      k.put(stone, scaleUv(pierced(step, 7, 1.4, [archPath(-step / 4, 7.4, 5.4), archPath(step / 4, 7.4, 5.4)]), 0.125, 0.125), f, 0, 0, -0.75);
      k.put(stone2, block(step, 7, 1), f, 0, 3.5, -9); k.put(trim, box(step, 0.1, 9), f, 0, 0.03, -4.6); k.put(stone2, block(1.4, 7, 8), f, 0, 3.5, -5); k.put(trim, box(step, 0.6, 10.2), f, 0, 7.2, -4.9); crownLine(f, -step / 2, step / 2, 7.4, -0.7);
      for (const x of [-step / 4, step / 4]) { k.put(wood, box(5.4, 4.2, 0.3), f, x, 2.1, -8.35); for (const y of [0.9, 2.1, 3.3]) k.put(iron, box(5.4, 0.16, 0.4), f, x, y, -8.3); k.light(f, x, 4.6, -5); k.put(ember, new THREE.SphereGeometry(0.17, 7, 5), f, x, 4.6, -5, 0, false); }
      torch(f, 0, 4.6, 0.5, 0); }
    for (const e of [-0.5, n - 0.5]) bastion(k.frame(wrap(pit.boxS(0) + e * step), -1, pit.garageRight + 5), 0, 0, 5.4, 11);
  }

  /* ==== the rest of the lap (all original designs in the Maratha style) */
  const fr = (s: number): Frame => { const p = track.poseAt(s, 0); return k.at(p.x, -p.y, Math.atan2(-Math.cos(p.heading), Math.sin(p.heading))); }; // +z towards the oncoming car, x across the road
  const xz = (s: number, lat: number) => { const p = track.poseAt(s, lat); return [p.x, -p.y] as [number, number]; };

  /* ---- ghat of watchtowers: signal towers on the ridges, a wall and bastions round the hairpins */
  for (const [x, z] of [[-792, -300], [-800, -470], [-770, -640], [-560, -760], [-350, -900]]) { const h = ghats.height(x, z), f = k.at(x, z); if (h < 4) continue; k.put(stone, drum(3.6, 4.8, 15, 18), f, 0, h + 5, 0); k.put(trim, cyl(4.3, 3.9, 0.7, 18), f, 0, h + 12.3, 0); crownRound(f, 0, h + 12.6, 0, 3.7, 1.9); k.put(iron, cyl(1.5, 0.7, 1.1, 10), f, 0, h + 14, 0); for (const [a, b, c] of [[0, 0, 4.6], [0.7, 0.3, 3.2], [-0.6, -0.4, 3.4]]) burn(f, a, h + 14.4, b, c); k.light(f, 0, h + 15.5, 0); }
  for (const [s, side] of [[1974, 1], [2332, -1]] as const) { const p: [number, number][] = []; for (let i = -5; i <= 5; i++) p.push(xz(s + i * 9, (side as number) * (B + 7))); rampart(p, 5.5, 2.4, 5, 4.2); for (let i = -4; i <= 4; i += 2) torch(k.frame(s + i * 11, side as 1 | -1, B + 1.4), 0, 3.1, 0, 3.1); }

  /* ---- plateau fort above the flowers */
  { const at = (u: number, v: number): [number, number] => [PLATEAU.x + u * 0.929 - v * 0.384, PLATEAU.z + v * 0.929 + u * 0.384];
    const wall: [number, number][] = []; for (let i = 0; i <= 44; i++) { const a = i / 44 * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); wall.push(at(Math.sign(c) * 150 * Math.min(1, Math.abs(c) * 1.5) + c * 26, q * 29)); } rampart(wall, 10, 4, 3, 7);
    const bk: [number, number][] = []; for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI * 2; bk.push(at(-20 + Math.cos(a) * 32, Math.sin(a) * 23)); } rampart(bk, 9, 3, 3, 5);
    const [px, pz] = at(-20, 0), P = top(px, pz); k.put(stone, block(24, 14, 14), P, 0, 6, 0); k.put(tile, new THREE.CylinderGeometry(0.5, 1, 1, 4).rotateY(Math.PI / 4).scale(28 / Math.SQRT2, 6, 18 / Math.SQRT2), P, 0, 16, 0); }

  /* ---- the rim: a low fort wall is all that stands before the cloud */
  /* ---- sea fort on the causeway */
  const SHORE: [number, number][] = [], palmAt: [number, number, number, number][] = [];
  { mahaDarwaja(fr(SEAFORT.from), 13.5, 7.5, 3, true); mahaDarwaja(fr(SEAFORT.to), 13.5, 7.5, 3, false);
    // Low walls folding in and out along the rock, a round bastion on every fold.
    const N = 214, S1 = 74, zig = (n: number, i: number) => (i % 2 ? n : -n);
    const runs: [number, number][][] = [];
    for (const [s0, d] of [[SEAFORT.from, -1], [SEAFORT.to, 1]] as const) for (const [from, to] of [[24, N], [-24, -S1]] as const) { const p: [number, number][] = [], n = Math.max(2, Math.round(Math.abs(to - from) / 21)); for (let i = 0; i <= n; i++) p.push(xz(s0 + d * (i === 0 ? 0 : 5 + zig(6.5, i)), from + (to - from) * i / n)); runs.push(p); }
    for (const lat of [N, -S1]) { const p: [number, number][] = []; for (let i = 0; i <= 9; i++) p.push(xz(SEAFORT.from + (SEAFORT.to - SEAFORT.from) * i / 9, lat + Math.sign(lat) * (i === 0 || i === 9 ? 0 : zig(6, i)))); runs.push(p); }
    for (const p of runs) { rampart(p, 9.5, 4, 2, 6.2); for (let i = 0; i + 1 < p.length; i++) for (let t = 0; t < 1; t += 0.3) SHORE.push([p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t]); }
    const c = xz((SEAFORT.from + SEAFORT.to) / 2, (N - S1) / 2); k.put(k.paint(0x33491d, 0.95), box(SEAFORT.to - SEAFORT.from - 4, 5, N + S1 - 14), k.at(c[0], c[1]), 0, -2.62, 0);
    // The temple of the fort among its coconut palms.
    { const [x, z] = xz(SEAFORT.from + 120, 60), T = k.at(x, z); k.put(stone, block(14, 5, 10), T, 0, 2.5, 0); k.put(tile, new THREE.CylinderGeometry(0.4, 1, 1, 4).rotateY(Math.PI / 4).scale(18 / Math.SQRT2, 3.4, 14 / Math.SQRT2), T, 0, 6.7, 0); k.put(white, onion(2.6, 1.7, 14), T, 0, 8, 0); }
    for (let i = 0; i < 130; i++) { const s = SEAFORT.from + 14 + rng.next() * (SEAFORT.to - SEAFORT.from - 28), lat = i % 4 ? 20 + rng.next() * (N - 34) : -20 - rng.next() * (S1 - 32), [x, z] = xz(s, lat); palmAt.push([x, z, 0, 13 + rng.next() * 8]); }
    for (let i = 0; i < 120; i++) { const x = 1040 + rng.next() * 900, z = -738 + rng.next() * 60; if (k.distance(x, z) > B + 8) palmAt.push([x, z, 0, 11 + rng.next() * 8]); } }
  for (let i = 0; i < 34; i++) { const s = 4135 + rng.next() * 235, [x, z] = xz(s, B + 3 + rng.next() * 7); palmAt.push([x, z, -1.6, 10 + rng.next() * 7]); }
  for (let s = 1256; s < 1344; s += 4) for (const side of [1, -1] as const) k.put(stone2, block(side > 0 ? 5.4 : 3.6, 3.4, 1.4), k.frame(s, side, B + 0.95), 0, -1.75, 0);
  // The causeway: a stone embankment standing in the water.
  for (let s = SEA.from - 12; s < SEA.to + 26; s += 6) for (const side of [1, -1] as const) if (!(side > 0 && s < 4392)) k.put(stone2, block(6.4, 5.4, 1.5), k.frame(s, side, B + 0.95), 0, -2.72, 0);

  /* ---- the old railway viaduct in front of the great falls */
  { const f = k.at(VIADUCT.x, VIADUCT.z), W = VIADUCT.x1 - VIADUCT.x0, mid = (VIADUCT.x0 + VIADUCT.x1) / 2 - VIADUCT.x, holes: THREE.Path[] = [archPath(-mid, 33, 14.6)], piers = [-16.5, 16.5];
    for (const d of [-1, 1]) for (let x = d * (16.5 + 3.6 + 11.5); Math.abs(x) < W; x += d * 26.6) { if (Math.abs(x - mid) > W / 2 - 14) break; holes.push(archPath(x - mid, 23, 13.4)); piers.push(x + d * 11.5); }
    k.put(stone, scaleUv(pierced(W, 18, 6.4, holes), 0.125, 0.125), f, mid, 0, 0);
    for (const y of [17.1, 18.1]) k.put(trim, box(W, 0.45, 7.4), f, mid, y, 0);
    for (const z of [-3.4, 3.4]) { k.put(stone2, box(W, 1.1, 0.5), f, mid, 18.8, z); for (let x = -W / 2 + 4; x < W / 2; x += 8) k.put(trim, box(0.8, 1.7, 0.8), f, mid + x, 19, z); }
    for (const x of piers) for (const z of [-3.7, 3.7]) k.put(stone2, block(3.4, 12.6, 1.2), f, x + Math.sign(x) * 1.8, 6.3, z);
    for (const z of [-0.8, 0.8]) k.put(iron, box(W, 0.16, 0.1), f, mid, 18.55, z);
    for (const x of [VIADUCT.x0, VIADUCT.x1]) { const e = k.at(x, VIADUCT.z); k.put(stone, block(7, 32, 17), e, 0, 13, 0); k.put(trim, box(8, 0.8, 18), e, 0, 29.2, 0); k.put(iron, box(7.3, 6.8, 5), e, 0, 21.6, 0); } }

  /* ---- market street */
  const strings: [THREE.Vector3, THREE.Vector3, number][] = [];
  { const bay = 8.4, brass = k.paint(0x7a5218, 0.3, 0.85), clay = k.paint(0x4a2415, 0.9), sack = k.paint(0x54452e, 0.95), glow = k.paint(0xe08a3a, 0.9, 0, 0.38), bolts = [0x4e1219, 0x7a4714, 0x17383b, 0x57223c, 0x86621f, 0x1d2947].map((c) => k.paint(c, 0.95)), pot = new THREE.LatheGeometry([[0.02, 0], [0.24, 0.02], [0.4, 0.2], [0.42, 0.38], [0.28, 0.58], [0.17, 0.66], [0.24, 0.76]].map(([a, b]) => new THREE.Vector2(a, b)), 14);
    const roof = box(bay + 0.2, 0.22, 8.2).rotateX(0.34), clayTile = k.paint(0x6a3020, 0.75), rib = new THREE.CylinderGeometry(0.15, 0.15, 8.3, 4, 1, true).rotateX(Math.PI / 2 + 0.34);
    for (let s = MARKET.from; s + bay < MARKET.to; s += bay) for (const side of [1, -1] as const) { const f = k.frame(s + bay / 2, side, B + 1.2), a = Math.floor(rng.next() * 6);
      k.put(stone2, block(bay, 1.15, 7), f, 0, 0.55, -3.6); k.put(trim, box(bay, 0.16, 7.3), f, 0, 1.16, -3.6); k.put(stone, block(bay, 8.4, 0.9), f, 0, 4.2, -7.4); if (Math.round((s - MARKET.from) / bay) % 5 === 0) k.put(stone2, block(0.7, 3.6, 6), f, -bay / 2, 2.6, -4.2);
      k.put(clayTile, roof, f, 0, 5.9, -3.3); for (let i = 0; i < 22; i++) k.put(clayTile, rib, f, -bay / 2 + 0.2 + i * 0.382, 6.04, -3.3, 0, false); for (let i = 0; i < 9; i++) k.put(wood, box(0.12, 0.16, 8).rotateX(0.34), f, -bay / 2 + 0.5 + i * 0.93, 5.72, -3.3, 0, false);
      for (const x of [-bay / 2 + 0.3, 0, bay / 2 - 0.3]) { k.put(wood, box(0.32, 3.5, 0.32), f, x, 2.9, -0.5); k.put(wood, box(1.2, 0.26, 0.3), f, x, 4.5, -0.5, 0, false); k.put(trim, box(0.55, 0.4, 0.55), f, x, 1.4, -0.5, 0, false); } k.put(wood, box(bay, 0.3, 0.3), f, 0, 4.72, -0.5);
      k.put(glow, box(bay - 1.4, 3, 0.1), f, 0, 2.9, -6.9, 0, false); for (let j = 0; j < 3; j++) k.put(wood, box(bay - 1.2, 0.1, 0.8), f, 0, 1.9 + j * 0.9, -6.4, 0, false);
      const goods = (s / bay + (side > 0 ? 0 : 2)) % 4 | 0;
      if (goods === 0) for (let i = 0; i < 16; i++) k.put(brass, pot, f, -3.4 + (i % 8) * 0.95 + rng.next() * 0.15, i < 8 ? 1.25 : 1.96 + 0.9 * (i % 2), i < 8 ? -1.5 - rng.next() * 0.8 : -6.4, 0, false);
      else if (goods === 1) for (let i = 0; i < 27; i++) k.put(bolts[(a + i * 5) % 6], new THREE.CylinderGeometry(0.17, 0.17, 1.5, 9).rotateX(Math.PI / 2), f, -3.3 + (i % 9) * 0.8, i < 9 ? 1.42 : 2.14 + 0.9 * ((i / 9 | 0) - 1), i < 9 ? -1.9 : -6.3, 0, false);
      else if (goods === 2) for (let i = 0; i < 9; i++) { k.put(sack, new THREE.SphereGeometry(0.5, 10, 7).scale(1, 0.9, 0.9), f, -3.3 + i * 0.82, 1.6, -1.6 - (i % 2) * 0.8, 0, false); k.put([bolts[1], bolts[4], clay][i % 3], new THREE.ConeGeometry(0.34, 0.3, 10), f, -3.3 + i * 0.82, 2.12, -1.6 - (i % 2) * 0.8, 0, false); }
      else for (let i = 0; i < 18; i++) k.put(clay, pot, f, -3.3 + (i % 9) * 0.82, i < 9 ? 1.25 : 1.96, i < 9 ? -1.5 - rng.next() : -6.4, 0, false);
      for (const x of [-bay / 4, bay / 4]) { k.put(brass, cyl(0.03, 0.03, 1, 5), f, x, 4.2, -1.1, 0, false); k.put(brass, cyl(0.22, 0.1, 0.16, 10), f, x, 3.66, -1.1, 0, false); burn(f, x, 3.7, -1.1, 0.42); k.light(f, x, 3.9, -1.1); }
      strings.push([V(-bay / 2, 4.55, -0.25).applyMatrix4(f), V(0, 4.55, -0.25).applyMatrix4(f), 0.4], [V(0, 4.55, -0.25).applyMatrix4(f), V(bay / 2, 4.55, -0.25).applyMatrix4(f), 0.4]); }
    for (let s = MARKET.from + 12; s < MARKET.to - 10; s += 34) { const a = V(0, 8.2, -7).applyMatrix4(k.frame(s, 1, B + 1.2)), b = V(0, 8.2, -7).applyMatrix4(k.frame(s, -1, B + 1.2)); strings.push([a, b, 1.5]); }
    gatehouse(fr(MARKET.gate), '॥ महादरवाजा ॥', true, true); for (const side of [1, -1] as const) deepmala(k.frame(MARKET.gate - 13, side, B + 5), 0, 0, 13); }

  const NOISE = { fbm: (x: number, z: number) => fbm(x + 400, z + 400), vn: (x: number, z: number) => vn(x + 400, z + 400), mat: () => ghatMaterial(true) }, PLACES = new THREE.Group();
  PLACES.add(canyon(k, NOISE), aare(k, NOISE), malshej(k, NOISE));
  // Kalavantin: a needle with a broken crown and a stair cut up its face.
  { const [x, z] = [SPIRE.x, SPIRE.z], H = 262; PLACES.add(crag(NOISE, x, z, H, 150, [[0, 1.05], [0.16, 0.76], [0.34, 0.5], [0.4, 0.37], [0.5, 0.33], [0.62, 0.295], [0.66, 0.25], [0.8, 0.22], [0.83, 0.2], [0.85, 0.135], [0.93, 0.125], [0.985, 0.1], [1, 0]], 0.8, 0.4, 2)); PLACES.add(crag(NOISE, x + 62, z - 12, 158, 70, [[0, 1.1], [0.4, 0.55], [0.75, 0.32], [0.9, 0.2], [1, 0]], 0.8, 0, 5)); }
  const g = k.finish(); g.name = 'sahyadri'; g.add(PLACES); land.name = 'hills'; g.add(signs(k, NOISE, PLACES, land)); g.add(sparkle());
  for (const [p, size] of flags) g.add(clothFlag(p, size));

  /* ---- waterfalls */
  const falls: THREE.BufferGeometry[] = [], fog: number[][] = [];
  // The Sea of Milk: one great fall in three leaps with threads beside it.
  { const nx = -0.42, nz = -0.907, X0 = 1748, Z0 = -452; // strands that wander, meet half way down and fall on as one
    const strand = (u0: number, u1: number, bend: number, w: number, top: number, low: number, ph: number) => { const path: THREE.Vector3[] = []; let y = 1e9;
      const spot = (r: number, u: number) => [X0 + u * 0.907 - nx * r, Z0 - u * 0.42 - nz * r] as const; let r = 190; while (r > 0) { const [x, z] = spot(r, u0); if (ghats.height(x, z) <= top) break; r -= 2; }
      for (; r > -90; r -= 1) { const t = Math.max(0, Math.min(1, (top - Math.min(y, top)) / (top - low))), u = u0 + (u1 - u0) * t ** 1.25 + bend * Math.sin(t * 7 + ph) * (1 - t * 0.5), [x, z] = spot(r, u), h = ghats.height(x, z); y = Math.min(y - 0.02, h + 2.4); if (y < low) break; const l = path[path.length - 1], p = V(x + nx * 1.6, y, z + nz * 1.6); if (!l || l.y - y > 3.5 || l.distanceTo(p) > 5) path.push(p); }
      if (path.length > 2) falls.push(fall(path, V(-nz, 0, nx), w, rng.next() * 9)); };
    strand(-6, 0, 8, 50, 236, 80, 0.4); strand(-58, -20, 7, 36, 226, 80, 2); strand(56, 22, 9, 34, 230, 80, 4); strand(-30, -10, 5, 22, 160, 80, 5.2);
    strand(0, 6, 8, 96, 100, 5, 0.6); strand(-24, -52, 6, 44, 90, 5, 3); strand(28, 58, 6, 38, 88, 5, 1.4); }
  for (let i = 0; i < 10; i++) fog.push([1690 + rng.next() * 110, 6 + rng.next() * 26, -502 + rng.next() * 40, 120 + rng.next() * 80, 18 + rng.next() * 22, 0.42]);
  // Cloud standing between the sea and the falls, so they appear only past the railway bridge.
  for (let i = 0; i < 74; i++) fog.push([1360 + rng.next() * 960, 34 + rng.next() * 190, -668 + rng.next() * 26, 150 + rng.next() * 90, 60 + rng.next() * 40, 0.62]);
  // The Naneghat trick: the monsoon wind lifts a fall off its lip and throws it back over the ridge.
  { const lip = V(-770, 0, -395); while (ghats.height(lip.x - 4, lip.z) > ghats.height(lip.x, lip.z) + 0.8 && lip.x > -880) lip.x -= 4; lip.y = ghats.height(lip.x, lip.z) + 1; for (const [dz, w] of [[0, 15], [7, 9], [-8, 8]]) { const path: THREE.Vector3[] = []; for (let i = 0; i <= 16; i++) { const t = i / 16; path.push(V(lip.x + 9 * Math.sin(t * 2.4) - 62 * t * t, lip.y + 58 * Math.sin(t * 1.9) * (1 + dz * 0.01), lip.z + dz + 14 * t * t)); } falls.push(fall(path, V(0, 0, 1), w, -5 - rng.next())); } for (let i = 0; i < 4; i++) fog.push([lip.x - 20 - i * 15, lip.y + 44 + i * 6, lip.z + 4 + i * 4, 60 + i * 12, 34, 0.5]); }
  { PLACES.add(bowl(NOISE, POOL, (x, z) => ghats.height(x, z), (x, z) => k.distance(x, z) > B + 1.5));
    const ux = -Math.cos(POOL.turn), uz = -Math.sin(POOL.turn);
    for (const [o0, o1, w, d0] of [[-3, 0, 17, 0], [1, 1, 10, 1.5], [17, 19, 3.4, 1]]) { const path: THREE.Vector3[] = []; for (let i = 0; i <= 30; i++) { const t = i / 30, R = POOL.r * 1.02 - d0 - 9 * Math.sqrt(t), o = o0 + (o1 - o0) * Math.min(1, t * 2.6); path.push(V(POOL.x + ux * R - uz * o, 88 * (1 - t) + POOL.y + 0.2, POOL.z + uz * R + ux * o)); } falls.push(fall(path, V(-uz, 0, ux), w, rng.next() * 9)); } }
  for (const [path, side, w] of valleyFalls()) falls.push(fall(path, side, w, rng.next() * 9));
  for (let i = 0; i < 26; i++) fog.push([500 + rng.next() * 300, -72 + rng.next() * 34, -1010 + rng.next() * 270, 70 + rng.next() * 70, 14 + rng.next() * 16, 0.5]);
  if (falls.length) { const fm = fallMaterial(); for (const f of falls) { const o = new THREE.Mesh(f, fm); o.name = 'waterfall'; o.renderOrder = 2; g.add(o); } }
  g.add(flames(fire));
  reflect(g);

  /* ---- lake */
  { const X: number[] = [], Z: number[] = []; for (let x = -540; x <= 700; x += 10) X.push(x); for (let z = 22; z <= 70; z += 4) Z.push(z); for (let z = 80; z <= 500; z += 14) Z.push(z);
    const pos: number[] = [], d: number[] = [], idx: number[] = []; for (const z of Z) for (const x of X) { pos.push(x, 0.09, z); d.push(lakeDepth(x, z)); }
    for (let j = 0; j + 1 < Z.length; j++) for (let i = 0; i + 1 < X.length; i++) { const a = j * X.length + i; idx.push(a, a + X.length, a + 1, a + 1, a + X.length, a + X.length + 1); }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('aD', new THREE.Float32BufferAttribute(d, 1)); q.setIndex(idx); g.add(lake(q)); }


  /* ---- Devkund's pool: blue-green, ringed with boulders and fern */
  { const pos: number[] = [], d: number[] = [], idx: number[] = [], N = 60, Rr = [0, 0.3, 0.55, 0.75, 0.9, 1, 1.08]; for (const q of Rr) for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2; pos.push(POOL.x + Math.cos(a) * POOL.r * q, 0, POOL.z + Math.sin(a) * POOL.r * q); d.push((1.05 - q) * POOL.r * 1.3 + 4); }
    for (let j = 0; j + 1 < Rr.length; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; idx.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1); }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('aD', new THREE.Float32BufferAttribute(d, 1)); q.setIndex(idx); { const o = lake(q, 0x0fa9ad, 0x7feedb); o.position.y = POOL.y; g.add(o); }
    for (const side of [1, -1] as const) { const S0 = 1128, S1 = side > 0 ? 1262 : 1346, LL = [0.4, 2, 5, 9, 14, 20, 27, 34], pos: number[] = [], d: number[] = [], idx: number[] = []; let n = 0;
      for (let s = S0; s <= S1; s += 3, n++) for (const l of LL) { const p = track.poseAt(s, side * (B + l)), e = Math.min(s - S0, S1 - s) * 0.5; pos.push(p.x, 0.08, -p.y); d.push(k.distance(p.x, -p.y) < B + 0.3 ? -20 : Math.min(5 + l * 0.9, e, (31 - l) * 0.9)); }
      for (let i = 0; i + 1 < n; i++) for (let j = 0; j + 1 < LL.length; j++) { const q = i * LL.length + j; idx.push(q, q + 1, q + LL.length, q + 1, q + LL.length + 1, q + LL.length); }
      const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); w.setAttribute('aD', new THREE.Float32BufferAttribute(d, 1)); w.setIndex(idx); const o = lake(w, 0x0fa9ad, 0x7feedb); (o.material as THREE.ShaderMaterial).side = THREE.DoubleSide; g.add(o); }
    const rk: number[][] = []; for (let i = 0; i < 170; i++) { const a = rng.next() * 6.283, open = Math.cos(a - POOL.turn) > 0.35, R = POOL.r * (1.0 + rng.next() * 0.1); if (k.distance(POOL.x + Math.cos(a) * R, POOL.z + Math.sin(a) * R) > B + 4) rk.push([POOL.x + Math.cos(a) * R, POOL.y + (open ? 0.1 : 0.5), POOL.z + Math.sin(a) * R, open ? 0.5 + rng.next() * 0.9 : 1 + rng.next() ** 2 * 3.4]); } g.add(boulders(rk, rng));
    const u = [-Math.cos(POOL.turn), -Math.sin(POOL.turn)]; fog.push([POOL.x + u[0] * 30, POOL.y + 5, POOL.z + u[1] * 30, 34, 15, 0.42], [POOL.x + u[0] * 24, POOL.y + 2.5, POOL.z + u[1] * 24, 46, 8, 0.36]); }

  /* ---- the open sea, its rocks, breaking swell and ships at anchor */
  { const X: number[] = [], off = [0, 1.5, 3, 5, 8, 12, 17, 23, 30, 38, 47, 57, 68, 80, 94, 110, 130, 155, 190, 240, 310, 420, 560, 760, 1050, 1500]; for (let x = 940; x < 1960; x += 9) X.push(x); for (let x = 1960; x <= 4200; x += 90) X.push(x);
    const line2 = X.map((x) => causeway(x)), R = [...off.map((d) => -13 - d).reverse(), -6, 6, ...off.filter((d) => d < 160).map((d) => 13 + d)], pos: number[] = [], d: number[] = [], idx: number[] = [];
    for (const r of R) X.forEach((x, i) => { const z = line2[i] + r; pos.push(x, 0.09, z); d.push(ghats.sea(x, z)); });
    for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i + 1 < X.length; i++) { const a = j * X.length + i; if (Math.max(d[a], d[a + 1], d[a + X.length], d[a + X.length + 1]) < -14) continue; idx.push(a, a + X.length, a + 1, a + 1, a + X.length, a + X.length + 1); }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('aD', new THREE.Float32BufferAttribute(d, 1)); q.setIndex(idx); { const o = lake(q, 0x0d4658, 0x3a8f88, true); o.position.y = -4.5; g.add(o); }
    const rock: number[][] = [], surf: number[][] = [], put = (x: number, z: number, y: number, size: number) => rock.push([x, y, z, size]);
    for (let s = SEA.from - 6; s < SEA.to + 24; s += 2) for (const side of [1, -1] as const) { if ((s > SEAFORT.from - 8 && s < SEAFORT.to + 8) || (side > 0 && s < 4392) || (side < 0 && s < 4350)) continue; for (const [lat, y, size] of [[B + 2.6, -3.4, 1.4], [B + 5, -4.4, 1.7]]) { const [x, z] = xz(s + rng.next() * 1.6, side * (lat + rng.next() * 1.4)); if (ghats.rawSea(x, z) > 0) put(x, z, y, size * (0.75 + rng.next() * 0.6)); } if (s % 26 < 2) { const [x, z] = xz(s + rng.next() * 9, side * (B + 7.5)); if (ghats.rawSea(x, z) > 8) surf.push([x, -4.2, z, 5 + rng.next() * 4]); } }
    for (let x = 1012; x < 2300; x += 3.2) for (const [dz, y] of [[0, -0.6], [-3, -2.4], [-6.5, -4]]) if (k.distance(x, -744 + dz) > B + 3) put(x + rng.next() * 3, -744 + dz - rng.next() * 2, y, 1.9 + rng.next() * 1.5);
    for (let z = -744; z > -1500; z -= 3.2) for (const [dx, y] of [[0, -0.6], [3, -2.4], [6.5, -4]]) if (k.distance(1012 + dx, z) > B + 3) put(1012 + dx + rng.next() * 2, z, y, 1.9 + rng.next() * 1.5);
    for (const [x, z] of SHORE) for (let q = 0; q < 2; q++) { put(x + (rng.next() - 0.5) * 9, z + (rng.next() - 0.5) * 9, -4.4, 1.8 + rng.next() * 2); if (rng.next() < 0.1) surf.push([x, -4.2, z, 6 + rng.next() * 5]); }
    g.add(boulders(rock, rng), breakers(surf));
    for (const [x, z, yaw, size, seed] of [[1120, -985, 0.35, 1.0, 1], [1150, -1090, 0.2, 1.15, 4], [1610, -930, 2.7, 1.05, 2.3], [1660, -1080, 0.5, 1.2, 5.1], [1150, -775, 2.9, 0.6, 3.4]]) { const o = gurab(x, z, yaw, size, seed); o.position.y = -4.4; g.add(o); }
    for (let i = 0; i < 5; i++) fog.push([1050 + i * 400, 6, -1750 - rng.next() * 500, 520, 26 + rng.next() * 22, 0.4]); }

  /* ---- sea of cloud below the rim */
  /* ---- flower fields */
  { const j0 = (lat: number) => lat < B; const L = [track.def.width / 2 + 1.3, B - 0.4, B + 1, B + 4, B + 9, B + 16, B + 25, B + 36, B + 48], step = 7, n = Math.round((FLOWERS.to - FLOWERS.from) / step); for (const side of [1, -1] as const) { const pos: number[] = [], uv: number[] = [], e: number[] = [], idx: number[] = [];
      for (let i = 0; i <= n; i++) for (const lat of L) { const s = FLOWERS.from + i * step, [x, z] = xz(s, side * lat); pos.push(x, Math.max(0, ghats.height(x, z)) + 0.045, z); uv.push(x / 7, z / 7); e.push(ss(Math.min(s - FLOWERS.from, FLOWERS.to - s), 0, 60) * (1 - ss(lat, B + 26, B + 48) * 0.7) * (j0(lat) ? 0.55 : k.distance(x, z) < B - 0.6 ? 0 : 1)); }
      for (let i = 0; i < n; i++) for (let j = 0; j + 1 < L.length; j++) { const a = i * L.length + j; if (side > 0) idx.push(a, a + L.length, a + 1, a + 1, a + L.length, a + L.length + 1); else idx.push(a, a + 1, a + L.length, a + 1, a + L.length + 1, a + L.length); }
      const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); q.setAttribute('aE', new THREE.Float32BufferAttribute(e, 1)); q.setIndex(idx); q.computeVertexNormals(); { const nn = q.getAttribute('normal'); for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0); } g.add(flowerCarpet(q, rng)); }
    const mats = ([0, 1, 2] as const).map((c) => blossomCard(c, rng)), geo = crossCard(3, 0.62), up2 = V(0, 1, 0), q = new THREE.Quaternion();
    for (let s0 = FLOWERS.from; s0 < FLOWERS.to; s0 += 60) for (const side of [1, -1] as const) { const [cx, cz] = xz(s0 + 30, side * 20), list: THREE.Matrix4[][] = [[], [], []];
      for (let i = 0; i < 1500; i++) { const s = s0 + rng.next() * 60, verge = i < 330, lat = verge ? track.def.width / 2 + 1.7 + rng.next() ** 0.7 * (B - track.def.width / 2 - 2.3) : B + 0.5 + rng.next() ** 1.7 * 38, [x, z] = xz(s, side * lat); if (k.distance(x, z) < (verge ? track.def.width / 2 + 1.5 : B + 0.3) || rng.next() > ss(Math.min(s - FLOWERS.from, FLOWERS.to - s), 0, 70)) continue; const t = fbm(x / 60 + 3, z / 60 + 8, 3), c = t < 0.46 ? 0 : t < 0.56 ? 1 : 2, h = verge ? 0.2 + rng.next() * 0.2 : 0.6 + rng.next() * 0.55; list[rng.next() < 0.12 ? (c + 1) % 3 : c].push(new THREE.Matrix4().compose(V(x - cx, Math.max(0, ghats.height(x, z)) - 0.02, z - cz), q.setFromAxisAngle(up2, rng.next() * 6.3), V(h * 1.3, h, h * 1.3))); }
      const c = new THREE.Group(); list.forEach((a, i) => { if (!a.length) return; const o = new THREE.InstancedMesh(geo, mats[i], a.length); a.forEach((m, j) => o.setMatrixAt(j, m)); o.computeBoundingSphere(); o.receiveShadow = true; c.add(o); }); const lod = new THREE.LOD(); lod.position.set(cx, 0, cz); lod.addLevel(c, 0); lod.addLevel(new THREE.Object3D(), 235); g.add(lod); } }

  g.add(train(VIADUCT.x0, VIADUCT.x1, 18.6, VIADUCT.z), garlands(strings, rng), palms(palmAt, rng));

  /* ---- mist on the lake, along the wall and round the fort hill */
  for (let i = 0; i < 16; i++) fog.push([-420 + rng.next() * 950, 4 + rng.next() * 5, 190 + rng.next() * 240, 150 + rng.next() * 120, 13 + rng.next() * 12, 0.42]);
  for (let i = 0; i < 16; i++) fog.push([-700 + rng.next() * 60, 55 + rng.next() * 190, -430 + i * 56, 170 + rng.next() * 130, 34 + rng.next() * 34, 0.55]);
  for (let i = 0; i < 9; i++) { const a = -1.9 + i * 0.45; fog.push([HILL.x + Math.sin(a) * 205, 48 + rng.next() * 34, HILL.z + Math.cos(a) * 190, 130, 24 + rng.next() * 16, 0.42]); }
  for (let i = 0; i < 40; i++) fog.push([470 + rng.next() * 350, -46 + rng.next() * 30, -1090 + rng.next() * 370, 110 + rng.next() * 120, 12 + rng.next() * 16, 0.5]);
  for (let i = 0; i < 6; i++) fog.push([SPIRE.x - 160 + i * 70, 70 + rng.next() * 50, SPIRE.z + 40 - rng.next() * 60, 190, 26, 0.5]);
  g.add(mist(fog));

  /* ---- planting */
  const woodLine: THREE.Vector2[] = []; for (let s = FOREST.from; s <= FOREST.to; s += 15) { const p = track.poseAt(s, 0); woodLine.push(new THREE.Vector2(p.x, -p.y)); }
  const inWood = (x: number, z: number) => woodLine.some((p) => Math.hypot(p.x - x, p.y - z) < 72);
  const bush: THREE.Vector4[] = [];
  for (let i = 0; i < 60000 && bush.length < 3600; i++) { const x = -1000 + rng.next() * 3000, z = -1300 + rng.next() * 1790, h = ghats.height(x, z); if (h < 1.5 || h > 200 || fbm(x / 60, z / 60, 2) < 0.46 || k.distance(x, z) < B + 14 || inWood(x, z) || Math.hypot(x - POOL.x, z - POOL.z) < 62) continue; if (Math.abs(ghats.height(x + 5, z) - h) + Math.abs(ghats.height(x, z + 5) - h) > 6.5) continue; const r = 1.8 + rng.next() * 3.4; bush.push(new THREE.Vector4(x, h + r * 0.25, z, r)); }
  const plantable = (s: number, side: 1 | -1) => !(side < 0 && s > 1400 && s < 1470) && !(side < 0 && s > 5330 && s < 5384) && !(s > 1110 && s < 1400) && !(s > CANYON.from - 25 && s < CANYON.to + 8) && !(side > 0 && s > 1190 && s < 1405) && !(s > MALSHEJ.from - 20 && s < MALSHEJ.to + 30) && (side > 0 ? s < 120 || s > 1190 : Math.abs(s - GATE) > 85 && s > 280 && s < track.length - 325) && !(s > FLOWERS.from - 40 && s < FLOWERS.to) && !(side > 0 && s > RIM.from - 60 && s < RIM.to + 60) && !(s > SEA.from - 70 && s < 5110) && !(side > 0 && s < 5390 && s > 5100) && !(s > MARKET.from - 30 && s < 6160)
    && !([[1974, 1], [2332, -1]].some(([a, b]) => b === side && Math.abs(s - a) < 60));
  const gates = [GATE, SEAFORT.from, SEAFORT.to, MARKET.gate];
  g.add(grass(k, (s, side, lat) => (lat > B - 1 && s > 1120 && s < (side > 0 ? 1400 : 1350)) || (s > SEA.from - 6 && s < SEA.to + 16) || (lat > B - 2.4 && s > FOREST.from && s < FOREST.to) || (side < 0 && track.pit !== null && (s < 262 || s > track.length - 305)) || (side > 0 && lat > B - 1 && ((s > 1195 && s < 1405) || (s > 3380 && s < 3935) )) || (lat > B - 0.6 && s > CANYON.from - 4 && s < CANYON.to + 4) || (lat > B - 1 && (gates.some((a) => Math.abs(s - a) < 9) || (s > SEA.from - 12 && s < SEA.to + 22) || (s > MARKET.from - 4 && s < MARKET.gate) || (side > 0 && s > RIM.from - 5 && s < RIM.to + 5) || (s > FLOWERS.from + 30 && s < FLOWERS.to - 30)))));
  g.add(buildForest(k, (x, z) => ghats.height(x, z), (s, side) => plantable(s, side), bush));
  g.add(land);
  console.info(`sahyadri built in ${(performance.now() - t0).toFixed(0)} ms`);
  // Nearly everything here stands still: work its place out once, then only follow the ships and the train.
  const moving: THREE.Object3D[] = []; g.traverse((o) => { if (o.name === 'gurab' || o.name === 'train') moving.push(o); });
  const place = g.updateMatrixWorld.bind(g); let placed = false;
  g.updateMatrixWorld = () => { if (!placed) { placed = true; place(true); } else for (const m of moving) if (m.visible) m.updateMatrixWorld(); };
  return g;
}

/** Monsoon grass all round the lap: short wet turf inside the walls, long seeding grass and wild flowers behind them. */
function grass(k: CityKit, bare: (s: number, side: 1 | -1, lat: number) => boolean): THREE.Group {
  const r = k.rng, out = new THREE.Group(), L = k.track.length, half = k.track.def.width / 2; out.name = 'grass';
  const card = (n: number, lo: number, hi: number, bend: number, wide: number, extra: number, root = 1) => {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const c = cv.getContext('2d');
    if (c) for (let i = 0; i < n; i++) {
      const x = 14 + r.next() * 484, h = lo + r.next() ** 1.3 * (hi - lo), b = (r.next() - 0.5) * bend, v = r.next(), back = i / n, w = wide * (0.7 + r.next() * 0.6);
      const f = c.createLinearGradient(0, 256, 0, 256 - h), l = 0.55 + back * 0.55; f.addColorStop(0, `rgb(${22 * root * l},${36 * root * l},${10 * root * l})`); f.addColorStop(0.45, `rgb(${58 * l},${96 * l},${22 * l})`); f.addColorStop(1, v < 0.06 ? `rgb(${172 * l},${156 * l},${92 * l})` : `rgb(${(92 + v * 48) * l},${(140 + v * 40) * l},${(34 + v * 22) * l})`);
      c.fillStyle = f; c.beginPath(); c.moveTo(x - w, 256); c.quadraticCurveTo(x - w * 0.3, 256 - h * 0.6, x + b, 256 - h); c.quadraticCurveTo(x + w * 0.9, 256 - h * 0.55, x + w, 256); c.fill();
      if (v < extra) { c.fillStyle = 'rgba(176,152,104,0.95)'; for (let j = 0; j < 9; j++) { c.beginPath(); c.ellipse(x + b * (1 - j * 0.03) + (j % 2 ? 2.2 : -2.2), 256 - h + j * 4.2, 1.5, 3.4, j % 2 ? 0.5 : -0.5, 0, 7); c.fill(); } }
    }
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    return map;
  };
  const material = (map: THREE.Texture, far: number, sway: number) => {
    const mat = new THREE.MeshLambertMaterial({ map, alphaTest: 0.36, side: THREE.DoubleSide, emissive: 0x9fbf5a, emissiveMap: map, emissiveIntensity: 0.10 });
    chainShaderPatch(mat, `monsoon-grass-${far}`, (sh) => { sh.uniforms.uT = wetU.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n uniform float uT;')
      .replace('#include <begin_vertex>', `vec3 transformed = position; vec3 gAt = (modelMatrix * instanceMatrix[3]).xyz; float fade = 1.0 - smoothstep(${(far * 0.62).toFixed(1)}, ${far.toFixed(1)}, distance(gAt.xz, cameraPosition.xz)); transformed.y *= fade;
        float gust = sin(uT * 1.7 + gAt.x * 0.09 + gAt.z * 0.13) * 0.6 + sin(uT * 3.9 + gAt.x * 0.6 + gAt.z * 0.31) * 0.28 + 0.45; transformed.x += gust * position.y * position.y * ${sway.toFixed(2)};`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);'); leafCard(sh); });
    return mat;
  };
  const cross = (n: number, w: number) => { const pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = []; for (let a = 0; a < n; a++) { const t = a * Math.PI / n, x = Math.cos(t) * w, z = Math.sin(t) * w, b = pos.length / 3; pos.push(-x, 0, -z, x, 0, z, x, 1, z, -x, 1, -z); uv.push(0, 0, 1, 0, 1, 1, 0, 1); for (let i = 0; i < 4; i++) nor.push(0, 1, 0); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g; };
  const turf = material(card(260, 70, 225, 70, 3.0, 0, 2.3), 105, 0.05), tall = material(card(190, 90, 250, 110, 2.6, 0.13), 190, 0.30), low = cross(2, 0.62), high = cross(3, 0.95), q = new THREE.Quaternion(), up = V(0, 1, 0), tint = new THREE.Color();
  const kerbed = (s: number, side: 1 | -1) => { const i = Math.round(s / k.track.segmentLength) % k.track.path.count; return (k.track.kerbMask[i] & (side > 0 ? 1 : 2)) !== 0; };
  for (let s0 = 0; s0 < L; s0 += 50) for (const side of [1, -1] as const) {
    const c0 = k.track.poseAt((s0 + 25) % L, side * 10), O = V(c0.x, 0, -c0.y), a: THREE.Matrix4[] = [], b: THREE.Matrix4[] = [];
    // Only a chunk near a bend or another stretch of road needs the slow clearance test.
    let tight = false; for (let s = 0; s < L && !tight; s += 10) { const p = k.track.poseAt(s, 0), far = Math.hypot(p.x - c0.x, p.y - c0.y); if (far > 75) continue; const along = Math.abs(((s - s0 - 25 + 1.5 * L) % L) - L / 2); tight = along > 85 || Math.abs(k.track.path.curvature[Math.round(s / k.track.segmentLength) % k.track.path.count]) > 0.012; }
    const add = (list: THREE.Matrix4[], at: number, lat: number, w: number, h: number, clear: number) => { const s = at % L; if (bare(s, side, lat)) return; const p = k.track.poseAt(s, side * lat); if (tight && k.distance(p.x, -p.y) < clear) return; list.push(new THREE.Matrix4().compose(V(p.x - O.x, -0.02, -p.y - O.z), q.setFromAxisAngle(up, r.next() * 6.3), V(w, h, w))); };
    for (let i = 0; i < 620; i++) { const at = s0 + r.next() * 50, inner = half + (kerbed(at % L, side) ? 4.6 : 0.75), lat = inner + r.next() * (k.B - 0.35 - inner), edge = Math.min(1, (lat - inner) / 1.2); add(a, at, lat, 0.75 + r.next() * 0.5, (0.07 + r.next() * 0.13) * (0.55 + 0.45 * edge) + (lat > k.B - 1.1 ? 0.12 : 0), inner - 0.2); }
    for (let i = 0; i < 430; i++) { const foot = r.next() < 0.3, lat = foot ? k.B + 0.35 + r.next() * 0.9 : k.B + 0.6 + r.next() ** 1.5 * 24, h = 0.55 + r.next() ** 1.6 * 0.95; add(b, s0 + r.next() * 50, lat, h * 1.15, h, k.B + 0.2); }
    for (const [list, geo, mat, far] of [[a, low, turf, 135], [b, high, tall, 225]] as const) { if (!list.length) continue;
      const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((x, i) => { m.setMatrixAt(i, x); const v = 0.72 + r.next() * 0.42; m.setColorAt(i, tint.setRGB(v * (list === b ? 0.62 + r.next() * 0.2 : 0.86 + r.next() * 0.26), v * (list === b ? 0.84 : 1), v * (0.8 + r.next() * 0.2))); }); m.computeBoundingSphere(); m.receiveShadow = true; m.name = 'grass';
      const lod = new THREE.LOD(); lod.position.copy(O); lod.addLevel(m, 0); lod.addLevel(new THREE.Object3D(), far); out.add(lod); }
  }
  return out;
}
