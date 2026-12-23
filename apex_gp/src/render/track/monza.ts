import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../../sim/math/rng';
import { createProjection, type TrackModel } from '../../sim/track/trackModel';
import type { Footprint } from './scenery';

/**
 * Monza-only scenery (visual only; nothing here touches the physics): the old banked oval crossing
 * the Serraglio straight, the podium reaching out from the pit building and a timing tower. Positions are arc lengths on monza.json.
 */
const BANKING_S = 3480, PODIUM_S = 34, TOWER_S = 150;

/** Weathered concrete: slab joints, rain streaks, moss. */
function concreteTexture(aniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  const rng = new Rng(1955);
  ctx.fillStyle = '#a39b8d'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5000; i++) {
    const v = 90 + rng.next() * 110;
    ctx.fillStyle = `rgba(${v},${v - 6},${v - 18},0.28)`;
    ctx.fillRect(rng.next() * 512, rng.next() * 512, 2 + rng.next() * 9, 2 + rng.next() * 6);
  }
  for (let i = 0; i < 70; i++) { ctx.fillStyle = `rgba(45,38,30,${0.06 + rng.next() * 0.14})`; ctx.fillRect(rng.next() * 512, rng.next() * 200, 2 + rng.next() * 7, 80 + rng.next() * 320); }
  for (let i = 0; i < 240; i++) { ctx.fillStyle = 'rgba(78,96,48,0.3)'; ctx.beginPath(); ctx.arc(rng.next() * 512, 440 + rng.next() * 72, 2 + rng.next() * 9, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(40,34,28,0.55)';
  for (let x = 0; x < 512; x += 128) ctx.fillRect(x, 0, 3, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

/** Quad strip between two polylines of equal length; u runs in metres/8 along the first. */
function band(a: THREE.Vector3[], b: THREE.Vector3[], mat: THREE.Material): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let u = 0;
  a.forEach((p, i) => {
    if (i) u += p.distanceTo(a[i - 1]) / 8;
    pos.push(p.x, p.y, p.z, b[i].x, b[i].y, b[i].z);
    uv.push(u, 0, u, Math.max(0.15, p.distanceTo(b[i]) / 8));
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

/**
 * The old banking: a wide concrete slab, higher on its outer edge, carried level over the road and
 * falling back to the ground on both sides.
 */
function buildBanking(track: TrackModel, aniso: number, out: Footprint[]): THREE.Group {
  const g = new THREE.Group();
  g.name = 'monza-banking';
  const B = track.def.barrierOffset, proj = createProjection();
  const tex = concreteTexture(aniso);
  const concrete = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ map: tex, color: 0x6f6a63, roughness: 0.95, side: THREE.DoubleSide });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8a8d8f, roughness: 0.5, metalness: 0.6 });
  const span = B + 4, reach = 90, deckY = 6.6, thick = 1.3, rise = 4.2, near = -10, far = 10;
  const at = (lat: number, ds: number, y: number) => { const p = track.poseAt(BANKING_S + ds, lat); return new THREE.Vector3(p.x, y, -p.y); };
  const lats: number[] = [];
  for (let l = -reach; l <= reach; l += 4) {
    // Stop before the slab would run into another part of the circuit.
    const p = track.poseAt(BANKING_S, l);
    if (Math.abs(l) <= span + 4 || Math.abs(track.project(p.x, p.y, proj).lateral) > B + 3) lats.push(l);
  }
  const height = (l: number) => deckY * (1 - THREE.MathUtils.smoothstep(Math.abs(l), span + 4, reach));
  const line = (ds: number, dy: (l: number) => number) => lats.map((l) => at(l, ds, Math.max(0, dy(l))));
  const lowTop = (l: number) => height(l) + thick * Math.min(1, height(l));
  const highTop = (l: number) => lowTop(l) + rise * (height(l) / deckY);
  g.add(band(line(near, lowTop), line(far, highTop), concrete));                 // banked road surface
  g.add(band(line(near, height), line(near, lowTop), concrete));                 // front face
  g.add(band(line(far, (l) => highTop(l) - thick), line(far, highTop), concrete)); // back face
  g.add(band(line(near, height), line(far, (l) => highTop(l) - thick), dark));   // underside
  // Solid earth-and-concrete flanks outside the fences, so the slab does not float.
  for (const side of [-1, 1]) {
    const flank = lats.filter((l) => l * side > span);
    for (const [ds, top] of [[near, height], [far, (l: number) => highTop(l) - thick]] as const) {
      g.add(band(flank.map((l) => at(l, ds, 0)), flank.map((l) => at(l, ds, top(l))), dark));
    }
  }
  // Piers beside the road and guard rails on both edges of the slab.
  const pier = new THREE.BoxGeometry(1, 1, 1);
  const box = (lat: number, ds: number, y0: number, y1: number, w: number, d: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(pier, mat);
    m.scale.set(d, y1 - y0, w);
    m.position.copy(at(lat, ds, (y0 + y1) / 2));
    m.rotation.y = track.poseAt(BANKING_S + ds, 0).heading;
    m.castShadow = true;
    g.add(m);
  };
  for (const side of [-1, 1]) for (const ds of [near + 0.8, 0, far - 0.8]) box(side * (B + 1.6), ds, 0, deckY + (ds - near) / (far - near) * rise, 1.6, 1.4, concrete);
  for (const l of lats) {
    if (l % 8 !== 2 && l % 8 !== -6) continue;
    box(l, near, lowTop(l), lowTop(l) + 1.1, 0.16, 0.16, steel);
    box(l, far, highTop(l), highTop(l) + 1.1, 0.16, 0.16, steel);
  }
  for (const [ds, top] of [[near, lowTop], [far, highTop]] as const) g.add(band(line(ds, (l) => top(l) + 0.85), line(ds, (l) => top(l) + 1.1), steel));
  for (const side of [-1, 1] as const) out.push({ s0: BANKING_S - 26, s1: BANKING_S + 26, side, latMax: reach + 4 });
  return g;
}

function nameBoard(text: string, w: number, h: number, bg: string, fg: string): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = Math.round(1024 * h / w);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = fg; ctx.font = `italic 900 ${c.height * 0.6}px Arial Black, Arial, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, c.width / 2, c.height / 2 + 4, c.width - 30);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, side: THREE.DoubleSide }));
}

/** The podium: a round terrace on an arm from the pit building, hanging over the start straight. */
function buildPodium(track: TrackModel): THREE.Group {
  const g = new THREE.Group();
  g.name = 'monza-podium';
  const roof = track.pit ? track.pit.garageRight : track.def.barrierOffset + 13;
  const pose = track.poseAt(PODIUM_S, 0);
  // Local frame: +x along the track, +z towards the right-hand (pit) side.
  g.position.set(pose.x, 0, -pose.y);
  g.rotation.y = pose.heading;
  const white = new THREE.MeshStandardMaterial({ color: 0xeceae4, roughness: 0.55 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x7b828a, roughness: 0.35, metalness: 0.75 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x22405a, roughness: 0.1, metalness: 0.8 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const Y = 10.4, tip = 3, len = roof + 6 - tip, mid = tip + len / 2;
  add(new THREE.BoxGeometry(5, 0.7, len), white, 0, Y, mid);                         // walkway arm
  add(new THREE.CylinderGeometry(5.6, 4.2, 1.1, 40), white, 0, Y, tip);              // round terrace
  add(new THREE.CylinderGeometry(5.62, 5.62, 1.15, 40, 1, true), glass, 0, Y + 1.15, tip).material = new THREE.MeshStandardMaterial({ color: 0x9fc4dc, transparent: true, opacity: 0.35, roughness: 0.1, side: THREE.DoubleSide });
  for (const [k, colour] of [0x1f8a45, 0xf1efe8, 0xc8202b].entries()) {
    add(new THREE.CylinderGeometry(5.7, 5.7, 0.16, 40, 1, true), new THREE.MeshStandardMaterial({ color: colour, roughness: 0.6, side: THREE.DoubleSide }), 0, Y - 0.32 + k * 0.17, tip);
  }
  for (const x of [-2.45, 2.45]) {
    add(new THREE.BoxGeometry(0.12, 0.12, len), steel, x, Y + 1.45, mid);            // handrails
    for (let z = tip + 4; z <= roof + 4; z += 2) add(new THREE.BoxGeometry(0.08, 1.1, 0.08), steel, x, Y + 0.9, z);
  }
  // Mast and cables holding the terrace, rising from the pit building.
  add(new THREE.CylinderGeometry(0.3, 0.45, 22, 10), steel, 0, 11, roof + 8);
  for (const z of [tip, mid]) {
    const from = new THREE.Vector3(0, 21.6, roof + 8), to = new THREE.Vector3(0, Y + 0.3, z), d = to.clone().sub(from);
    const cable = add(new THREE.CylinderGeometry(0.07, 0.07, d.length(), 6), steel, 0, 0, 0);
    cable.position.copy(from.add(to).multiplyScalar(0.5));
    cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  }
  const sign = nameBoard('PARCO REALE', 9, 1.3, '#f1efe8', '#c8202b');
  sign.position.set(-2.62, Y - 0.1, mid); sign.rotation.y = -Math.PI / 2;
  g.add(sign);
  return g;
}

/** Tall timing tower behind the far end of the pit building. */
function buildTower(track: TrackModel): THREE.Group {
  const g = new THREE.Group();
  g.name = 'monza-tower';
  const lat = -((track.pit ? track.pit.garageRight : track.def.barrierOffset + 13) + 4);
  const pose = track.poseAt(TOWER_S, lat);
  g.position.set(pose.x, 0, -pose.y);
  g.rotation.y = pose.heading;
  const body = new THREE.Mesh(new THREE.BoxGeometry(3, 34, 3), new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.5, metalness: 0.4 }));
  body.position.y = 17; body.castShadow = true;
  g.add(body);
  for (let k = 0; k < 10; k++) {
    const row = nameBoard(`${k + 1}`, 2.7, 0.8, k === 0 ? '#c8202b' : '#0e1116', '#f1efe8');
    row.position.set(-1.53, 31 - k * 1.15, 0); row.rotation.y = -Math.PI / 2;
    g.add(row);
  }
  return g;
}

export function buildMonzaScenery(track: TrackModel, footprints: Footprint[], aniso: number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'monza-scenery';
  g.add(buildBanking(track, aniso, footprints), buildPodium(track), buildTower(track));
  return mergeByMaterial(g);
}

/**
 * Nothing here moves, so parts that look alike are drawn together: about 20 draw calls instead of over
 * 100, which weak computers feel. The picture is unchanged.
 */
function mergeByMaterial(source: THREE.Group): THREE.Group {
  source.updateMatrixWorld(true);
  const batches = new Map<string, { first: THREE.Mesh; parts: THREE.BufferGeometry[] }>();
  source.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const key = `${(o.material as THREE.Material).uuid},${o.castShadow},${o.receiveShadow}`;
    let batch = batches.get(key);
    if (!batch) batches.set(key, (batch = { first: o, parts: [] }));
    batch.parts.push((o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld));
  });
  const out = new THREE.Group();
  out.name = source.name;
  for (const { first, parts } of batches.values()) {
    const geometry = mergeGeometries(parts);
    if (!geometry) return source; // parts that cannot be joined: draw them one by one, as before
    const m = new THREE.Mesh(geometry, first.material);
    m.castShadow = first.castShadow;
    m.receiveShadow = first.receiveShadow;
    out.add(m);
  }
  return out;
}
