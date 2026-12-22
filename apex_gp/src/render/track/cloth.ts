import * as THREE from 'three';
import { reflect, wetHooks } from './wet';

const NX = 20, NY = 11, STEP = 1 / 60;

/**
 * A saffron flag (bhagwa) as real cloth: a net of points held at the pole, pulled by gravity and pushed by a gusty
 * wind in proportion to how squarely each patch faces it. So it swells, folds, drops in a lull and snaps in a gust.
 */
export function clothFlag(at: THREE.Vector3, height: number, wind = new THREE.Vector2(0.86, 0.5)): THREE.Mesh {
  const L = height * 1.5, n = NX * NY, P = new Float32Array(n * 3), O = new Float32Array(n * 3), N = new Float32Array(n * 3), id = (i: number, j: number) => j * NX + i;
  wind.normalize();
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { // the fly end is cut into two points
    const u = i / (NX - 1), t = j / (NY - 1) * 2 - 1, len = L * (0.6 + 0.4 * Math.abs(t)), k = id(i, j) * 3;
    P[k] = u * len * wind.x; P[k + 1] = -(t + 1) / 2 * height * (1 - 0.1 * u) - u * height * 0.12; P[k + 2] = u * len * wind.y + Math.sin(u * 5 + j * 0.3) * 0.04 * height * u;
  }
  O.set(P);
  const links: [number, number, number, number][] = [], link = (a: number, b: number, s: number) => { links.push([a * 3, b * 3, Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]), s]); };
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    if (i + 1 < NX) link(id(i, j), id(i + 1, j), 1); if (j + 1 < NY) link(id(i, j), id(i, j + 1), 1);
    if (i + 1 < NX && j + 1 < NY) { link(id(i, j), id(i + 1, j + 1), 0.35); link(id(i + 1, j), id(i, j + 1), 0.35); }
    if (i + 2 < NX) link(id(i, j), id(i + 2, j), 0.05); if (j + 2 < NY) link(id(i, j), id(i, j + 2), 0.09);
  }
  // Flat lists for the solver: both ends, rest length, and how far each end gives way (points on the pole do not).
  const held = (k: number) => (k / 3) % NX === 0, used = links.filter(([p, q]) => !(held(p) && held(q)));
  const A = Int32Array.from(used, (l) => l[0]), E = Int32Array.from(used, (l) => l[1]), R = Float64Array.from(used, (l) => l[2]), SA = Float64Array.from(used, (l) => (held(l[0]) ? 0 : held(l[1]) ? 1 : 0.5) * l[3]), SB = Float64Array.from(used, (l) => (held(l[1]) ? 0 : held(l[0]) ? 1 : 0.5) * l[3]);
  const idx: number[] = [], uv = new Float32Array(n * 2);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { uv[id(i, j) * 2] = i / (NX - 1); uv[id(i, j) * 2 + 1] = 1 - j / (NY - 1); if (i + 1 < NX && j + 1 < NY) idx.push(id(i, j), id(i, j + 1), id(i + 1, j), id(i + 1, j), id(i, j + 1), id(i + 1, j + 1)); }
  const g = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage), nor = new THREE.BufferAttribute(N, 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', pos); g.setAttribute('normal', nor); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  // Wet cotton: matt, a little light through it, seams and rain-dark patches.
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d');
  if (c) { c.fillStyle = '#d2590f'; c.fillRect(0, 0, 128, 128); for (let i = 0; i < 128; i += 2) { c.fillStyle = `rgba(90,30,0,${0.05 + (i % 6 ? 0 : 0.05)})`; c.fillRect(i, 0, 1, 128); c.fillRect(0, i, 128, 1); } for (let i = 0; i < 40; i++) { const x = (i * 53) % 128, y = (i * 91) % 128, r = 8 + (i * 7) % 22, q = c.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, i % 3 ? 'rgba(120,40,4,0.13)' : 'rgba(255,170,80,0.10)'); q.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = q; c.fillRect(0, 0, 128, 128); } c.fillStyle = 'rgba(110,38,4,0.55)'; c.fillRect(0, 0, 5, 128); c.fillRect(0, 0, 128, 2); c.fillRect(0, 126, 128, 2); }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 0.92, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.1 }));
  mesh.position.copy(at); mesh.name = 'cloth-flag'; mesh.castShadow = true; mesh.frustumCulled = false;

  const seed = at.x * 0.37 + at.z * 0.21, F = new Float32Array(n * 3); let time = 0, last = -1;
  const step = () => {
    time += STEP; const s = time + seed;
    const gust = 0.62 + 0.24 * Math.sin(s * 0.43) + 0.2 * Math.sin(s * 1.07 + 1.3) + 0.12 * Math.sin(s * 2.3 + 0.4), veer = 0.3 * Math.sin(s * 0.31 + 2) + 0.16 * Math.sin(s * 0.83), W = 8.5 * Math.max(0.18, gust);
    const wx = (wind.x * Math.cos(veer) - wind.y * Math.sin(veer)) * W, wz = (wind.y * Math.cos(veer) + wind.x * Math.sin(veer)) * W;
    F.fill(0);
    for (let q = 0; q < idx.length; q += 3) {
      const a = idx[q] * 3, b = idx[q + 1] * 3, d = idx[q + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
      // eddies shed along the cloth, carried downwind
      const down = P[a] * wind.x + P[a + 2] * wind.y, ed = Math.sin(down / height * 4.2 - s * 5.1 + P[a + 1] / height * 1.7) * 0.34 + Math.sin(down / height * 7.7 - s * 8.3 - P[a + 1] / height * 2.9) * 0.16;
      const rx = wx - wind.y * ed * W - (P[a] - O[a]) / STEP, ry = 0.35 * ed * W - (P[a + 1] - O[a + 1]) / STEP, rz = wz + wind.x * ed * W - (P[a + 2] - O[a + 2]) / STEP;
      const f = (rx * nx + ry * ny + rz * nz) * 1.55; const fx = nx * f, fy = ny * f, fz = nz * f; F[a] += fx; F[a + 1] += fy; F[a + 2] += fz; F[b] += fx; F[b + 1] += fy; F[b + 2] += fz; F[d] += fx; F[d + 1] += fy; F[d + 2] += fz;
    }
    for (let j = 0; j < NY; j++) for (let i = 1; i < NX; i++) {
      const k = id(i, j) * 3, drag = 0.012; // skin friction draws the cloth downwind
      for (let m = 0; m < 3; m++) { const v = P[k + m] - O[k + m], a = F[k + m] / 3 + (m === 1 ? -9.81 : (m ? wz : wx) * 0.55); O[k + m] = P[k + m]; P[k + m] += v * (1 - drag) + a * STEP * STEP; }
    }
    for (let it = 0; it < 7; it++) for (let q = 0; q < A.length; q++) {
      const a = A[q], b = E[q], x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6, e = (l - R[q]) / l, ea = e * SA[q], eb = e * SB[q];
      P[a] += x * ea; P[a + 1] += y * ea; P[a + 2] += z * ea; P[b] -= x * eb; P[b + 1] -= y * eb; P[b + 2] -= z * eb;
    }
  };
  for (let i = 0; i < 80; i++) step(); // settled before anyone looks
  g.computeVertexNormals();
  wetHooks.push((_r, _s, cam, now) => {
    // Far off or behind the driver it holds still; the wind picks up again a moment before it can be made out.
    const dx = mesh.position.x - cam.position.x, dz = mesh.position.z - cam.position.z, e = cam.matrixWorld.elements;
    if (dx * dx + dz * dz > 420 ** 2 || dx * -e[8] + dz * -e[10] < -15) return;
    if (last < 0 || now - last > 0.25) last = now - STEP;
    let k = 0; while (now - last >= STEP && k++ < 4) { step(); last += STEP; } if (k) { pos.needsUpdate = true; g.computeVertexNormals(); nor.needsUpdate = true; }
  });
  return reflect(mesh);
}
