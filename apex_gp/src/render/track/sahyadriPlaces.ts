import * as THREE from 'three';
import type { CityKit } from './cityKit';
import { reflect, wetHooks } from './wet';

/**
 * Famous places of the Sahyadri and the Konkan as they are met on the lap (visual only): Devkund, Kalavantin Durg,
 * Malshej Ghat, Sandhan Valley and Aare-Ware. Rock is built as fine sheets, carved by noise, with its own shading.
 */
export const CANYON = { from: 3946, to: 4120 }, POOL = { x: -608, z: 7, r: 51, y: -1.5, turn: -0.79 }, SPIRE = { x: -668, z: -850 }, MALSHEJ = { from: 3440, to: 3905 };
const ss = THREE.MathUtils.smoothstep, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** The edge of the Malshej drop, x and z, just outside the road's posts. */
const VALLEY: [number, number][] = [[446, -741], [488, -697], [529, -658], [577, -635], [634, -628], [693, -624], [746, -634], [793, -662], [829, -704], [840, -721]];
/** GLSL for the flat ground: leaves it out where the sea, Devkund's pool and the Malshej valley lie below it. */
export const HOLES = `if (gp.y < -744.5 && gp.x > 1012.5) discard;
  { vec2 q = gp - vec2(${POOL.x.toFixed(1)}, ${POOL.z.toFixed(1)}); if (length(q) < ${(POOL.r + 6).toFixed(1)} && dot(q, vec2(0.70, -0.71)) < 34.0) discard; }
  { float rz = ${VALLEY[0][1].toFixed(1)}; ${VALLEY.slice(1).map(([x, z], i) => { const [a, b] = VALLEY[i]; return `if (gp.x > ${a.toFixed(1)}) rz = mix(${b.toFixed(1)}, ${z.toFixed(1)}, clamp((gp.x - ${a.toFixed(1)}) / ${(x - a).toFixed(1)}, 0.0, 1.0));`; }).join(' ')} if (gp.x > 450.0 && gp.x < 836.0 && gp.y < rz - 1.5 && gp.y > -1116.0) discard; }`;
type Noise = (x: number, z: number) => number;
export interface Ground { fbm: Noise; vn: Noise; mat: () => THREE.MeshStandardMaterial }

function shaded(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  m.side = THREE.DoubleSide; return m;
}
function sheet(P: THREE.Vector3[][], ao: number[][], mat: THREE.Material, flip: boolean): THREE.Mesh {
  const pos: number[] = [], a: number[] = [], idx: number[] = [], w = P[0].length; P.forEach((r, i) => r.forEach((p, j) => { pos.push(p.x, p.y, p.z); a.push(ao[i][j]); }));
  for (let i = 0; i + 1 < P.length; i++) for (let j = 0; j + 1 < w; j++) { const q = i * w + j; if (flip) idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1); else idx.push(q, q + 1, q + w, q + 1, q + w + 1, q + w); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aAo', new THREE.Float32BufferAttribute(a, 1)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.name = 'rock-sheet'; return reflect(m);
}

/** A slot between two walls of layered basalt, leaning in until only a strip of sky is left. */
export function walls(k: CityKit, n: Ground, from: number, to: number, sides: (1 | -1)[], high: number, over: number, soft: number): THREE.Group {
  const out = new THREE.Group(), mat = shaded(n.mat()), B = k.B;
  for (const side of sides) { const P: THREE.Vector3[][] = [], A: number[][] = [];
    for (let s = from; s <= to; s += 1.3) { const e = Math.min(s - from, to - s), up = ss(e + 5 * (n.vn(s / 6, side * 9) - 0.5), -3, soft), H = Math.max(1, (high + 16 * (n.fbm(s / 34 + side * 7, 2.5) - 0.5) + 9 * (n.vn(s / 9, side * 3) - 0.5)) * up), row: THREE.Vector3[] = [], ao: number[] = [];
      const put = (lat: number, y: number, a: number) => { const p = k.track.poseAt(s, side * lat); row.push(V(p.x, y, -p.y)); ao.push(a); };
      for (let j = 0; j <= 58; j++) { const y = -0.5 + (H + 0.5) * j / 58, t = y / 60, big = n.fbm(s / 21 + side * 31, y / 30) - 0.5, crack = Math.abs(2 * n.vn(s / 7.5 + side * 13, y / 60) - 1), bed = n.vn(3 + side * 5, y / 3.4 + 0.5 * n.vn(s / 30, 1)) - 0.5, fine = n.fbm(s / 3.1, y / 2.1 + side * 4) - 0.5;
        const lat = B + 3.4 + 7 * big + 2.8 * bed + 1.5 * fine + 3.4 * Math.max(0, 0.32 - crack) * 3 - (5.8 + over) * ss(t, 0.1, 0.8) + 3 * ss(t, 0.8, 1.05) + 2.2 * ss(2.5 - y, 0, 3) * -0.6 + 9 * (1 - ss(e, 0, 13));
        put(Math.max(B + 0.9 - (y > 9 ? (5 + over) * ss(y, 9, 30) : 0), lat), y, (1.25 + 0.9 * Math.max(0, t)) * (0.5 + 0.5 * ss(crack, 0.02, 0.3)) * (0.7 + 0.6 * (bed + 0.5))); }
      const inner = side < 0 ? 0.72 : 1; for (const [d, f] of [[4, 1.02], [9, 1.0], [16, 0.9], [26, 0.7], [38, 0.42], [52, 0.12], [60, -0.05]]) put(B + 2 + d * inner + 11 * (1 - ss(e, 0, 13)), H * f + 5 * (n.fbm(s / 12, d / 9) - 0.5) * up * (f > 0 ? 1 : 0), 1); P.push(row); A.push(ao); }
    out.add(sheet(P, A, mat, side > 0)); }
  return out;
}
export function canyon(k: CityKit, n: Ground): THREE.Group {
  const { from, to } = CANYON, out = walls(k, n, from, to, [1, -1], 56, 0, 15);
  // The light goes as the walls close in, and comes back at the mouth.
  const line: THREE.Vector2[] = []; for (let s = from + 16; s <= to - 16; s += 6) { const p = k.track.poseAt(s, 0); line.push(new THREE.Vector2(p.x, -p.y)); }
  const base = new Map<THREE.Light, number>(); let env = -1, last = 0;
  wetHooks.push((_r, scene, cam) => { let d = 1e9; for (const p of line) d = Math.min(d, Math.hypot(p.x - cam.position.x, p.y - cam.position.z)); const t = ss(-d, -20, -4) * (cam.position.y < 30 ? 1 : 0); if (env < 0) { env = scene.environmentIntensity; scene.traverse((o) => { const l = o as THREE.Light; if (l.isLight) base.set(l, l.intensity); }); } if (t === last) return; last = t; for (const [l, i] of base) if (!(l as THREE.DirectionalLight).isDirectionalLight) l.intensity = i * (1 + 0.25 * t); scene.environmentIntensity = env * (1 + 0.1 * t); });
  return out;
}

/** A free-standing rock: `prof` gives radius for height 0..1, the noise carves it. */
export function crag(n: Ground, x: number, z: number, H: number, R: number, prof: [number, number][], squash = 1, turn = 0, seed = 1): THREE.Mesh {
  const P: THREE.Vector3[][] = [], A: number[][] = [], N = 120, M = 96, r0 = (t: number) => { let i = 0; while (i + 2 < prof.length && prof[i + 1][0] < t) i++; const [a, b] = prof[i], [c, d] = prof[i + 1]; return b + (d - b) * Math.min(1, Math.max(0, (t - a) / (c - a))); };
  for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, row: THREE.Vector3[] = [], ao: number[] = [], cx = Math.cos(a), cz = Math.sin(a);
    for (let j = 0; j <= M; j++) { const t = j / M, y = t * H, rib = Math.abs(2 * n.vn(cx * 2.6 + seed * 9 + 20, cz * 2.6 + t * 1.2 + 20) - 1), big = n.fbm(cx * 1.3 + seed * 5 + 9, cz * 1.3 + t * 2.4 + 9) - 0.5, bed = n.vn(seed, y / (H / 26)) - 0.5, r = Math.max(0, r0(t) * R * (1 + 0.62 * big + 0.24 * (rib - 0.5) + 0.12 * bed + 0.16 * (n.fbm(cx * 6 + seed + 30, cz * 6 + t * 13 + 30) - 0.5)) * (t > 0.995 ? 0 : 1));
      const X = cx * r, Z = cz * r * squash, c = Math.cos(turn), q = Math.sin(turn); row.push(V(x + X * c - Z * q, y - 2 + (t > 0.9 ? 0.03 * H * (n.vn(cx * 2 + 5, cz * 2 + 5) - 0.5) : 0), z + X * q + Z * c)); ao.push((0.62 + 0.38 * ss(rib, 0.05, 0.4)) * (0.85 + 0.3 * (bed + 0.5))); } P.push(row); A.push(ao); }
  return sheet(P, A, shaded(n.mat()), true);
}

/** A horseshoe of wet rock round the pool, joined to the hillside behind it. */
export function bowl(n: Ground, at: { x: number; z: number; r: number; y: number; turn: number }, height: (x: number, z: number) => number, offRoad: (x: number, z: number) => boolean): THREE.Mesh {
  const P: THREE.Vector3[][] = [], A: number[][] = [], N = 150, a0 = 1.3, a1 = Math.PI * 2 - 1.3, bank: THREE.Vector3[][] = [], ba: number[][] = [];
  for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 2, row: THREE.Vector3[] = []; for (const [q, y] of [[0.94, at.y - 1.6], [1, at.y - 0.2], [1.04, at.y * 0.55], [1.08, at.y * 0.2], [1.125, 0.05], [1.16, 0.1]]) { const R = at.r * q + 1.4 * (n.fbm(a * 9, q * 30) - 0.5); row.push(V(at.x + Math.cos(a) * R, offRoad(at.x + Math.cos(a) * R, at.z + Math.sin(a) * R) ? y : -4, at.z + Math.sin(a) * R)); } bank.push(row); ba.push(row.map(() => 1.2)); }
  for (let i = 0; i <= N; i++) { const a = a0 + (a1 - a0) * i / N, cx = Math.cos(a + at.turn), cz = Math.sin(a + at.turn), e = Math.min(i, N - i) / N, notch = Math.exp(-(((a - Math.PI) / 0.2) ** 2)), H = (14 + 84 * ss(e, 0, 0.2) + 16 * (n.fbm(a * 3, 4) - 0.5)) - 7 * notch, row: THREE.Vector3[] = [], ao: number[] = [];
    for (let j = 0; j <= 64; j++) { const t = j / 64, y = at.y - 1 + t * (H + 1 - at.y), big = n.fbm(a * 4.2, y / 34) - 0.5, crack = Math.abs(2 * n.vn(a * 9, y / 70) - 1), bed = n.vn(2, y / 5) - 0.5, r = at.r * 1.1 + 9 * big + 2.6 * bed + 5 * Math.max(0, 0.3 - crack) * 2 + 2.4 * (n.fbm(a * 24, y / 3) - 0.5) - 4 * ss(t, 0.35, 0.95) + 5 * ss(0.12 - t, 0, 0.12); row.push(V(at.x + cx * r, y, at.z + cz * r)); ao.push((1.15 + 0.5 * t) * (0.55 + 0.45 * ss(crack, 0.02, 0.3)) * (0.75 + 0.5 * (bed + 0.5))); }
    for (const [d, f] of [[4, 0], [10, 0.1], [18, 0.35], [28, 0.7], [40, 1], [54, 1]]) { const r = at.r * 1.1 + d, X = at.x + cx * r, Z = at.z + cz * r; row.push(V(X, H * (1 - f) + (height(X, Z) - 1.5) * f + 3 * (n.fbm(a * 9, d / 6) - 0.5), Z)); ao.push(1); } P.push(row); A.push(ao); }
  const o = sheet(P, A, shaded(n.mat()), false); o.add(sheet(bank, ba, shaded(n.mat()), true)); return o;
}

/** Aare-Ware: how wide the sand is on the sea side at x. */
export const beachAt = (x: number) => { const t = (x - 1002) / 300; return t > 0 && t < 1 ? 58 * Math.sin(Math.PI * t) ** 0.7 : 0; };
function beach(k: CityKit, n: Ground, S0: number, S1: number, dry: number, damp: number): THREE.Mesh {
  const B = k.B, P: THREE.Vector3[][] = [], C: number[] = [];
  const Q = [0, 0.06, 0.14, 0.24, 0.36, 0.48, 0.6, 0.7, 0.8, 0.88, 0.95, 1, 1.08, 1.25, 1.5];
  for (let s = S0; s <= S1; s += 2.5) { const x0 = k.track.poseAt(s, 0).x, w = Math.max(0.5, beachAt(x0) + 3 * (n.vn(s / 24, 3) - 0.5)), row: THREE.Vector3[] = []; for (const q of Q) { const lat = B + 1.3 + w * q, p = k.track.poseAt(s, lat), y = -0.7 - 3.7 * Math.min(1, q) ** 0.8 - 2.6 * Math.max(0, q - 1) * 2 + 0.7 * (n.fbm(p.x / 7, p.y / 7) - 0.5) * ss(1 - q, 0.05, 0.5); row.push(V(p.x, y, -p.y)); const wet = ss(q, 0.6, 0.9), v = 0.9 + 0.22 * (n.fbm(p.x / 5, p.y / 5) - 0.5), a = new THREE.Color(dry), b = new THREE.Color(damp); a.lerp(b, wet).multiplyScalar(v); C.push(a.r, a.g, a.b); } P.push(row); }
  const m = sheet(P, P.map((r) => r.map(() => 1)), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }), false); m.geometry.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return m;
}
/** A green hillside coming down to the right of the road. */
function hillside(k: CityKit, n: Ground, S0: number, S1: number, high: number, inn: number, outt: number): THREE.Mesh {
  const B = k.B, H: THREE.Vector3[][] = [], A: number[][] = []; for (let s = S0; s <= S1; s += 2.4) { const e = ss(s, S0 - 8, S0 + inn) * (1 - ss(s, S1 - outt, S1)), top = (high + 14 * (n.fbm(s / 50, 8) - 0.5)) * e, row: THREE.Vector3[] = [], ao: number[] = []; for (const [d, f] of [[0, -0.1], [0.6, 0.03], [2, 0.1], [4, 0.17], [6.5, 0.23], [10, 0.3], [15, 0.42], [21, 0.56], [28, 0.7], [36, 0.83], [45, 0.94], [55, 1], [66, 0.97], [78, 0.8], [92, 0.5], [108, 0.15], [120, -0.1]]) { const nz = n.fbm(s / 14, d / 11) - 0.5, p = k.track.poseAt(s, -(B + 2 + d + (d > 0.5 && d < 60 ? 3 * nz : 0))); row.push(V(p.x, top * f - 1.2 + (d > 1 ? 6 * nz * e : 0), -p.y)); ao.push(d < 6 ? 0.9 : 1.1); } H.push(row); A.push(ao); }
  return sheet(H, A, shaded(n.mat()), false);
}

export function aare(k: CityKit, n: Ground): THREE.Group { return new THREE.Group().add(beach(k, n, 4112, 4412, 0xc9a877, 0x6b573f), hillside(k, n, 4108, 4372, 38, 14, 82)); }

/** Malshej: the road clings to a cliff; on the other side the ground drops away into a deep green valley. */
export function malshej(k: CityKit, n: Ground): THREE.Group {
  const out = walls(k, n, MALSHEJ.from, MALSHEJ.to, [-1], 62, 3.5, 34), Z = VALLEY, rz = (x: number) => { for (let i = 0; i + 1 < Z.length; i++) if (x <= Z[i + 1][0]) return Z[i][1] + (Z[i + 1][1] - Z[i][1]) * Math.max(0, (x - Z[i][0]) / (Z[i + 1][0] - Z[i][0])); return Z[Z.length - 1][1]; };
  const P: THREE.Vector3[][] = [], A: number[][] = []; for (let i = 0; i <= 98; i++) { const x = 446 + i * 4, top = rz(x), row: THREE.Vector3[] = [], ao: number[] = []; for (let j = 0; j <= 110; j++) { const q = j / 110, z = top - (top + 1120) * (q < 0.2 ? q * 0.3 : 0.06 + (q - 0.2) / 0.8 * 0.94), near = ss(top - z + 5 * (n.fbm(x / 9, z / 9) - 0.5) * ss(top - z, 0, 4), 0.5, 22), spur = (t: number) => 0.45 + 1.1 * Math.abs(2 * n.vn(t / 21, 4) - 1) + 0.3 * n.vn(t / 7, 9), d = 60, east = ss((838 - x) / spur(z), 0, 88) * 0.93 + 0.07 * ss(838 - x, 0, 6), west = ss((x - 446) / spur(z + 300), 0, 70), north = ss((z + 1120) / spur(x), 0, 150), dn = near * east * west * north; row.push(V(x, dn * (-138 + 16 * Math.round(3 * n.fbm(x / 60 + 3, z / 40 + 7)) / 3 * ss(d, 60, 110) + 12 * n.fbm(x / 24, z / 24)) + 0.02, z)); ao.push(0.9); } P.push(row); A.push(ao); }
  out.add(sheet(P, A, shaded(n.mat()), true));
  for (const [x, z, H, R, q] of [[556, -706, 150, 17, 12], [688, -690, 166, 19, 3], [742, -728, 184, 24, 6], [640, -742, 178, 24, 8], [716, -812, 206, 30, 10], [786, -836, 190, 25, 14], [600, -850, 190, 34, 5]]) { const o = crag(n, x, z, H, R, [[0, 1.8], [0.3, 1.2], [0.55, 0.95], [0.7, 0.9], [0.84, 0.72], [0.93, 0.66], [0.975, 0.5], [0.99, 0.3], [1, 0]], 0.66 + 0.09 * (q % 4), q, q); o.position.y = -134; out.add(o); }
  return out;
}
