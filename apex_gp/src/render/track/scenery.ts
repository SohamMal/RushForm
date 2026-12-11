import * as THREE from 'three';
import { Rng } from '../../sim/math/rng';
import { createProjection, type TrackModel } from '../../sim/track/trackModel';
import { SweepBuilder, type ProfilePt } from './sweep';
import { broadleafCrown, coniferCrown, treeMaterials } from './trees';
import { boardTexture, crowdTexture, garageTexture } from './trackTextures';
import { buildTreeAO, type AoRun } from './groundAO';

/** Footprint reserved by a structure, so trees are not planted through it. */
export interface Footprint { s0: number; s1: number; side: 1 | -1; latMax: number }

const proj = createProjection();

/** Longest sub-run of [s0, s1] whose footprint (lat range on `side`) stays clear of every part of the circuit. */
function clearRun(track: TrackModel, s0: number, s1: number, side: 1 | -1, latIn: number, latOut: number, clearance: number): [number, number] | null {
  let best: [number, number] | null = null, runStart = -1;
  const step = 4;
  for (let s = s0; s <= s1 + 1e-6; s += step) {
    let ok = true;
    for (const lat of [latIn, (latIn + latOut) / 2, latOut]) {
      const p = track.poseAt(s, side * lat);
      track.project(p.x, p.y, proj);
      if (Math.abs(proj.lateral) < clearance) { ok = false; break; }
    }
    if (ok && runStart < 0) runStart = s;
    if ((!ok || s + step > s1 + 1e-6) && runStart >= 0) {
      const end = ok ? s : s - step;
      if (!best || end - runStart > best[1] - best[0]) best = [runStart, end];
      runStart = -1;
    }
  }
  return best && best[1] - best[0] >= 24 ? best : null;
}

interface StandSpec { s0: number; s1: number; side: 1 | -1; rows: number; gap: number }

/**
 * Grandstands: concrete front wall, stepped seating covered in crowd, back wall, cantilever roof on
 * columns, closed ends. Swept along the track so curved stands follow the corner.
 */
export function buildStands(track: TrackModel, specs: StandSpec[], aniso: number, out: Footprint[], ao: AoRun[] = []): THREE.Group {
  const B = track.def.barrierOffset;
  const crowd = new SweepBuilder(track), concrete = new SweepBuilder(track), roof = new SweepBuilder(track);
  const columns: [number, number, number, number][] = []; // x, z, height, heading
  const H = 0.45, D = 0.85, Y0 = 1.6;
  for (const sp of specs) {
    const g0 = B + sp.gap, depth = sp.rows * D, top = Y0 + sp.rows * H, roofY = top + 3.2;
    const run = clearRun(track, sp.s0, sp.s1, sp.side, g0 - 2, g0 + depth + 1, B + 1.5);
    if (!run) continue;
    const [s0, s1] = run;
    const seats: ProfilePt[] = [{ lat: g0, y: Y0, v: 0 }];
    for (let k = 0; k < sp.rows; k++) {
      seats.push({ lat: g0 + k * D, y: Y0 + (k + 1) * H, v: k + 0.5 });
      seats.push({ lat: g0 + (k + 1) * D, y: Y0 + (k + 1) * H, v: k + 1 });
    }
    crowd.add(s0, s1, sp.side, seats, 12);
    const back = g0 + depth;
    concrete.add(s0, s1, sp.side, [{ lat: g0, y: 0, v: 0 }, { lat: g0, y: Y0, v: 1 }], 6);
    concrete.add(s0, s1, sp.side, [{ lat: back, y: top, v: 0 }, { lat: back, y: roofY, v: 1 }, { lat: back + 0.3, y: roofY, v: 0 }, { lat: back + 0.3, y: 0, v: 1 }], 6);
    roof.add(s0, s1, sp.side, [{ lat: g0 - 1.8, y: roofY + 0.25, v: 0 }, { lat: back + 0.3, y: roofY, v: 1 }], 10);
    const poly: [number, number][] = [[g0, 0], [g0, Y0]];
    for (let k = 0; k < sp.rows; k++) { poly.push([g0 + k * D, Y0 + (k + 1) * H], [g0 + (k + 1) * D, Y0 + (k + 1) * H]); }
    poly.push([back, roofY], [back + 0.3, roofY], [back + 0.3, 0]);
    for (const s of [s0, s1]) concrete.cap(s, sp.side, poly, [back + 0.3, 0]);
    for (let s = s0 + 2; s < s1; s += 12) {
      const p = track.poseAt(s, sp.side * (g0 - 1.4));
      columns.push([p.x, -p.y, roofY, p.heading]);
    }
    out.push({ s0, s1, side: sp.side, latMax: back + 2 });
    ao.push({ s0, s1, side: sp.side, latAt: g0, latFar: g0 - 1.8 }, { s0, s1, side: sp.side, latAt: back + 0.3, latFar: back + 2.3 });
  }
  const grp = new THREE.Group();
  if (crowd.empty) return grp;
  const crowdMap = crowdTexture(aniso);
  const parts: [SweepBuilder, THREE.Material][] = [
    [crowd, new THREE.MeshStandardMaterial({ map: crowdMap, roughness: 0.9 })],
    [concrete, new THREE.MeshStandardMaterial({ color: 0xb4b8ba, roughness: 0.85, side: THREE.DoubleSide })],
    [roof, new THREE.MeshStandardMaterial({ color: 0xe9ecee, roughness: 0.45, metalness: 0.3, side: THREE.DoubleSide })],
  ];
  for (const [b, m] of parts) {
    const mesh = new THREE.Mesh(b.build(), m);
    mesh.castShadow = true; mesh.receiveShadow = true;
    grp.add(mesh);
  }
  const colMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 1, 0.3), new THREE.MeshStandardMaterial({ color: 0x8d949a, roughness: 0.5, metalness: 0.5 }), columns.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  columns.forEach(([x, z, h, hd], i) => {
    q.setFromAxisAngle(up, hd);
    m4.compose(new THREE.Vector3(x, h / 2, z), q, new THREE.Vector3(1, h, 1));
    colMesh.setMatrixAt(i, m4);
  });
  colMesh.castShadow = true;
  grp.add(colMesh);
  return grp;
}

/** Pit lane (asphalt behind the right-hand barrier) and the two-storey pit building with garages. */
export function buildPits(track: TrackModel, s0: number, s1: number, side: 1 | -1, roadMat: THREE.Material, aniso: number, out: Footprint[], ao: AoRun[] = []): THREE.Group {
  const B = track.def.barrierOffset, f = B + 13;
  const lane = new SweepBuilder(track).add(s0 - 60, s1 + 80, side, [{ lat: B + 0.35, y: 0.004, v: 0 }, { lat: f, y: 0.004, v: 1 }], 14, 3);
  if (track.def.id === 'monza') {
    for (const [from, to] of [[s0 - 60, s0], [s1 + 20, s1 + 80]]) {
      lane.add(from, to, side, [{ lat: track.def.width / 2, y: 0.006, v: 0 }, { lat: B + 0.35, y: 0.006, v: 1 }], 14, 3);
    }
  }
  const garages = new SweepBuilder(track).add(s0, s1, side, [{ lat: f, y: 0, v: 0 }, { lat: f, y: 7.5, v: 1 }], 72, 3);
  const shell = new SweepBuilder(track)
    .add(s0, s1, side, [{ lat: f - 2.5, y: 7.5, v: 0 }, { lat: f + 3, y: 7.5, v: 1 }], 8, 3)
    .add(s0, s1, side, [{ lat: f + 3, y: 12.5, v: 0 }, { lat: f + 18, y: 12.5, v: 1 }, { lat: f + 18, y: 0, v: 0 }], 8, 3);
  const poly: [number, number][] = [[f, 0], [f, 7.5], [f + 3, 7.5], [f + 3, 12.5], [f + 18, 12.5], [f + 18, 0]];
  for (const s of [s0, s1]) shell.cap(s, side, poly, [f + 18, 0]);
  const glass = new SweepBuilder(track).add(s0, s1, side, [{ lat: f + 3, y: 7.5, v: 0 }, { lat: f + 3, y: 12.5, v: 1 }], 8, 3);
  // Pit wall line on the lane: a white stripe 4 m from the barrier.
  const line = new SweepBuilder(track).add(s0 - 60, s1 + 80, side, [{ lat: B + 4, y: 0.01, v: 0 }, { lat: B + 4.2, y: 0.01, v: 1 }], 10, 3);
  out.push({ s0: s0 - 60, s1: s1 + 80, side, latMax: f + 22 });
  ao.push({ s0, s1, side, latAt: f, latFar: f - 2 }, { s0, s1, side, latAt: f + 18, latFar: f + 20.5 });

  const grp = new THREE.Group();
  const add = (b: SweepBuilder, m: THREE.Material, cast = true) => {
    const mesh = new THREE.Mesh(b.build(), m);
    mesh.castShadow = cast; mesh.receiveShadow = true;
    grp.add(mesh);
  };
  add(lane, roadMat, false);
  add(line, new THREE.MeshStandardMaterial({ color: 0xf0f0ea, roughness: 0.7 }), false);
  add(garages, new THREE.MeshStandardMaterial({ map: garageTexture(aniso), roughness: 0.6 }));
  add(shell, new THREE.MeshStandardMaterial({ color: 0xe4e7ea, roughness: 0.7, side: THREE.DoubleSide }));
  add(glass, new THREE.MeshStandardMaterial({ color: 0x1d3446, roughness: 0.08, metalness: 0.85 }));
  return grp;
}

/** Start gantry spanning the track and pit wall, with five red-light pods facing the grid. */
export function buildGantry(track: TrackModel, s: number): THREE.Group {
  const B = track.def.barrierOffset, sf = track.poseAt(s, 0);
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0x2a3440, roughness: 0.4, metalness: 0.7 });
  for (const lat of [B + 0.8, -B - 0.8]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.7, 8, 0.7), steel);
    post.position.set(0, 4, -lat); post.castShadow = true;
    g.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 2 * B + 2.4), steel);
  beam.position.set(0, 8, 0); beam.castShadow = true; g.add(beam);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.5, 5.2), new THREE.MeshStandardMaterial({ color: 0x0d0f12, roughness: 0.5 }));
  panel.position.set(0, 6.8, 0); g.add(panel);
  const lampGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.06, 18).rotateZ(Math.PI / 2);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x2a0303, emissive: 0x160000, roughness: 0.6 });
  const lamps = new THREE.InstancedMesh(lampGeo, lampMat, 20);
  const m4 = new THREE.Matrix4();
  let i = 0;
  for (let pod = 0; pod < 5; pod++) {
    for (let row = 0; row < 4; row++) {
      m4.makeTranslation(-0.27, 6.25 + row * 0.38, (pod - 2) * 0.95);
      lamps.setMatrixAt(i++, m4);
    }
  }
  g.add(lamps);
  g.position.set(sf.x, 0, -sf.y);
  g.rotation.y = sf.heading;
  return g;
}

/** 150 / 100 / 50 m boards before each heavy braking zone, mounted in front of the outside wall. */
export function buildBoards(track: TrackModel, corners: { s: number; side: 1 | -1 }[], aniso: number): THREE.Group {
  const B = track.def.barrierOffset, g = new THREE.Group();
  const faces = new Map<number, THREE.Material>();
  const backMat = new THREE.MeshStandardMaterial({ color: 0x30363c, roughness: 0.6 });
  const faceGeo = new THREE.PlaneGeometry(1.6, 1.0), backGeo = new THREE.BoxGeometry(1.64, 1.04, 0.06), postGeo = new THREE.BoxGeometry(0.1, 1.4, 0.1);
  for (const c of corners) {
    for (const d of [150, 100, 50]) {
      let mat = faces.get(d);
      if (!mat) { mat = new THREE.MeshStandardMaterial({ map: boardTexture(aniso, String(d)), roughness: 0.6 }); faces.set(d, mat); }
      const p = track.poseAt(c.s - d, c.side * (B - 0.5));
      const b = new THREE.Group();
      const face = new THREE.Mesh(faceGeo, mat); face.position.set(0, 1.9, 0.04);
      const back = new THREE.Mesh(backGeo, backMat); back.position.set(0, 1.9, 0);
      const post = new THREE.Mesh(postGeo, backMat); post.position.set(0, 0.7, 0);
      back.castShadow = true;
      b.add(face, back, post);
      b.position.set(p.x, 0, -p.y);
      b.rotation.y = p.heading - Math.PI / 2;
      g.add(b);
    }
  }
  return g;
}

/**
 * Parkland trees: broadleaf (three crown shapes) and conifer (two), instanced, with per-tree tint and
 * size. Crowns are shaded in their vertex colours (src/render/track/trees.ts). Avoids the reserved
 * footprints.
 */
export function buildTrees(track: TrackModel, count: number, footprints: Footprint[], aniso = 8, groundHeight?: (x: number, z: number) => number): THREE.Group {
  const B = track.def.barrierOffset, rng = new Rng(4242);
  const trunkGeo = new THREE.CylinderGeometry(0.17, 0.33, 1, 7).translate(0, 0.5, 0);
  const { leaf: leafMat, needle: needleMat } = treeMaterials(aniso);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: 1 }), count);
  const broadKinds = [11, 23, 37].map((seed) => new THREE.InstancedMesh(broadleafCrown(seed), leafMat, count));
  const coneKinds = [5, 17].map((seed) => new THREE.InstancedMesh(coniferCrown(seed), needleMat, count));
  const used = new Map<THREE.InstancedMesh, number>();
  const put = (mesh: THREE.InstancedMesh, m: THREE.Matrix4, c: THREE.Color) => {
    const i = used.get(mesh) ?? 0;
    mesh.setMatrixAt(i, m); mesh.setColorAt(i, c);
    used.set(mesh, i + 1);
  };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  let nt = 0;
  const aoBlobs: [number, number, number][] = [];
  const blocked = (s: number, lat: number) => footprints.some((f) => {
    const side = lat > 0 ? 1 : -1;
    return side === f.side && Math.abs(lat) < f.latMax + 4 && track.wrapS(s - f.s0) <= f.s1 - f.s0;
  });
  for (let tries = 0; tries < count * 12 && nt < count; tries++) {
    const s = rng.next() * track.length, side = rng.next() < 0.5 ? 1 : -1;
    const lat = side * (B + 9 + Math.pow(rng.next(), 0.7) * 110);
    const pp = track.poseAt(s, lat);
    track.project(pp.x, pp.y, proj);
    if (Math.abs(proj.lateral) < B + 8 || blocked(proj.s, proj.lateral)) continue;
    const k = 0.75 + rng.next() * 0.7, conifer = rng.next() < 0.3;
    q.setFromAxisAngle(up, rng.next() * 6.28);
    const baseY = groundHeight?.(pp.x, -pp.y) ?? 0;
    const trunkH = conifer ? 2.2 * k : 3.4 * k;
    sc.set(k, trunkH, k); pos.set(pp.x, baseY, -pp.y); m4.compose(pos, q, sc); trunks.setMatrixAt(nt++, m4);
    if (baseY < 0.01) aoBlobs.push([pp.x, -pp.y, (conifer ? 2.2 : 3.2) * k]); // a little wider than the crown
    if (conifer) {
      sc.set(2.4 * k, 9 * k * (0.85 + rng.next() * 0.4), 2.4 * k); pos.set(pp.x, baseY + 1.4 * k, -pp.y);
      m4.compose(pos, q, sc);
      put(coneKinds[Math.floor(rng.next() * coneKinds.length)], m4, col.setHSL(0.37 + rng.next() * 0.05, 0.4, 0.3 + rng.next() * 0.08));
    } else {
      const r = 2.0 * k;
      sc.set(r * (0.9 + rng.next() * 0.25), r * (1.0 + rng.next() * 0.35), r * (0.9 + rng.next() * 0.25));
      pos.set(pp.x, baseY + trunkH * 0.5, -pp.y); m4.compose(pos, q, sc); // crown hangs low over a short bare trunk
      put(broadKinds[Math.floor(rng.next() * broadKinds.length)], m4, col.setHSL(0.22 + rng.next() * 0.08, 0.36 + rng.next() * 0.16, 0.42 + rng.next() * 0.1));
    }
  }
  trunks.count = nt;
  const g = new THREE.Group();
  g.name = 'trees';
  g.add(trunks, buildTreeAO(aoBlobs));
  for (const mesh of [...broadKinds, ...coneKinds]) {
    mesh.count = used.get(mesh) ?? 0;
    mesh.castShadow = true; mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}
