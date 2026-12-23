import { buildEmbankments } from './track/embankment';
import { buildVenue } from './track/venue';
import { venueOf } from './track/themes';
import { showPlaces } from './track/countries';
import { groundTexture } from './track/ground';
import { monsoonGround, reflect, wetRoad, WetWorld } from './track/wet';
import * as THREE from 'three';
import { createProjection, type TrackModel } from '../sim/track/trackModel';
import { chainShaderPatch } from './track/shaderPatch';
import { airU } from './track/realKit';
import { wetPatch } from './track/marineDrive';
import { MUMBAI_NIGHT, cityGloss } from './track/mumbaiNight';
import { asphaltTextures, gravelTexture, kerbTexture } from './textures';
import { buildBoards, buildGantry, buildTrees, type Footprint } from './track/scenery';
import { buildPitLane } from './track/pitLaneView';
import { buildGrandstands, type StandSpec } from './track/stands';
import { buildTrackside } from './track/trackside';
import { forestSkyline } from './track/trees';
import { buildGroundAO, type AoRun } from './track/groundAO';
import { maskRuns, SweepBuilder } from './track/sweep';
import { buildTrackWear } from './track/trackWear';
import { buildVerge, GRASS_TINT } from './track/verge';
import { Terrain } from './track/terrain';
import { buildHillForest } from './track/hillForest';
import { buildRunoff } from './track/runoff';
import { fenceTexture, lawnTexture, parapetTexture, tyreWallTexture, wallTexture, setVenueName } from './track/trackTextures';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Barrier wall height, debris-fence height and how far its canted top leans over the track (m). */
const ADVERT_WALL = 1.25, FENCE_H = 4.6, FENCE_LEAN = 0.55;

/**
 * Builds the visual circuit from the SAME TrackModel the physics uses, so what you see is what
 * the tyres feel: kerbs, gravel and the barrier line come from the physics masks and offsets.
 * Scenery (stands, pits, trees, boards) is placed by arc length and clearance checks in
 * `track/scenery.ts`. Draw calls stay low: one mesh per material, instanced repeats.
 */
interface Ribbon { pos: number[]; uv: number[]; idx: number[] }

function ribbon(): Ribbon { return { pos: [], uv: [], idx: [] }; }

function finish(r: Ribbon, upFacing = true): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(r.pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(r.uv, 2));
  g.setIndex(r.idx);
  g.computeVertexNormals();
  if (upFacing) {
    // Ensure upward normals (winding check on the first vertex normal).
    const n = g.getAttribute('normal');
    if (n.count && n.getY(0) < 0) {
      const idx = r.idx;
      for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
      g.setIndex(idx);
      g.computeVertexNormals();
    }
  }
  g.computeBoundingSphere();
  return g;
}

/** Strip between two lateral offsets at height y, over samples where include(i) is true. */
function strip(track: TrackModel, latA: number, latB: number, y: number, uRepeat: number, include: (i: number) => boolean, vA = 0, vB = 1): Ribbon {
  const p = track.path, n = p.count, r = ribbon();
  const segLen = track.length / n;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (!include(i)) continue;
    const base = r.pos.length / 3;
    for (const k of [i, j]) {
      const nx = -p.ty[k], ny = p.tx[k];
      for (const [lat, v] of [[latA, vA], [latB, vB]] as const) {
        const x = p.x[k] + nx * lat, yy = p.y[k] + ny * lat;
        r.pos.push(x, y, -yy);
        const sAlong = (k === j && j === 0 ? n : k) * segLen;
        r.uv.push(sAlong / uRepeat, v);
      }
    }
    r.idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  return r;
}

export class TrackView {
  private readonly road: THREE.MeshStandardMaterial;
  private lastWater = 0;
  /** Roughness of the dry road: lower at night, where the floodlights shine on it. */
  private dryRough = 1;
  setWater(water: number) {
    if (water === this.lastWater) return;
    this.lastWater = water;
    this.road.roughness = this.dryRough * (1 - water * 0.7);
    this.road.color.setScalar(1 - water * 0.36);
  }
  readonly group = new THREE.Group();
  readonly terrain: Terrain;
  /** Mirror and tyre spray of a monsoon venue; null on dry circuits. */
  readonly wet: WetWorld | null;
  /** Follow the camera with the terrain's LOD rings. */
  update(camX: number, camZ: number) { this.terrain.update(camX, camZ); }
  /** Parts of the scenery drawn only from their own stretch of the lap (see countries.ts). */
  readonly places: THREE.Object3D[] = [];
  /** Scenery to get ready while driving, before it comes into view: the places, or all of Sahyadri (drawn as one piece). */
  readonly ahead: THREE.Object3D[] = [];
  /** Show the scenery that belongs to track position `s`. */
  setPlace(s: number, length: number) { if (this.places.length) showPlaces(this.places, s, length); }

  constructor(track: TrackModel, anisotropy: number) {
    const def = track.def, half = def.width / 2, B = def.barrierOffset, L = track.length;
    const g = this.group, WALL_H = venueOf(def.id).parapet ? 0.8 : ADVERT_WALL;
    setVenueName(def.name); // before any board or banner texture is drawn

    // Ground: mown parkland.
    const venue = venueOf(def.id);
    const ground = groundTexture(venue.ground, anisotropy, venue.night ? 0.34 : 1);
    this.wet = venue.wet ? new WetWorld() : null;
    const lawn = ground?.map ?? lawnTexture(anisotropy);
    const tint = ground?.tint ?? (venue.wet ? GRASS_TINT.clone().multiply(new THREE.Color(0.42, 0.80, 0.36)) : venue.street ? GRASS_TINT.clone().lerp(new THREE.Color(0xa89a74), 0.45) : GRASS_TINT); // winter lawns are dull
    lawn.repeat.set(720, 720);
    // 9 km square: its edge lies beyond the fog's far distance, so it never shows as a line.
    const c = new THREE.Box3().setFromArray(Array.from({ length: track.path.count }, (_, i) => [track.path.x[i], 0, -track.path.y[i]]).flat()).getCenter(new THREE.Vector3());
    // Circuit reach from its centre: the flat disc of the terrain (and the tree skyline) is sized from it.
    let reach = 0;
    for (let i = 0; i < track.path.count; i++) reach = Math.max(reach, Math.hypot(track.path.x[i] - c.x, -track.path.y[i] - c.z));
    // Clipmap heightmap terrain: flat (y = 0) past the skyline ring, hills rising behind it.
    this.terrain = new Terrain({ cx: c.x, cz: c.z, flatRadius: reach + 280, rampLength: 400, maxHeight: venue.hills }, lawn, tint);
    g.add(this.terrain.group);
    // Trackside grass inside the barriers: mowing stripes along the track, dry patches, worn edge.
    const verge = buildVerge(track, lawn, tint, venue.ground === 'city');
    g.add(verge);
    if (venue.wet) { monsoonGround(verge.material as THREE.MeshStandardMaterial, 'vVergeWorld', 'vAcross'); for (const m of this.terrain.group.children) monsoonGround((m as THREE.Mesh).material as THREE.MeshStandardMaterial, 'vMapUv * 12.5'); }

    // Road surface (the asphalt texture carries the white edge lines at the track limits).
    const asphalt = asphaltTextures(anisotropy);
    const roadMat = new THREE.MeshStandardMaterial({ map: asphalt.map, roughnessMap: asphalt.rough, normalMap: asphalt.normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 1, metalness: 0 });
    this.road = roadMat;
    if (venue.wet) wetRoad(roadMat);
    if (def.id === 'mumbai') { cityGloss(roadMat); roadMat.normalScale.setScalar(0.28); }
    if (def.id === 'mumbai') chainShaderPatch(roadMat, 'city-road', (sh) => {
      sh.uniforms.uNoise = airU.uNoise;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vWp; uniform sampler2D uNoise; float gDamp;').replace('#include <map_fragment>', `#include <map_fragment>
        { vec4 a = texture2D(uNoise, vWp.xz / 37.0), b = texture2D(uNoise, vWp.xz / 7.3), c = texture2D(uNoise, vWp.xz / 90.0); float line = smoothstep(0.30, 0.45, diffuseColor.r);
          vec3 tar = diffuseColor.rgb * (0.95 + 0.9 * a.r + 0.45 * (b.g - 0.5)) + vec3(0.016, 0.013, 0.010) * c.g; float crack = smoothstep(0.010, 0.0, abs(b.a - 0.5)) * smoothstep(0.60, 0.74, c.b) / (1.0 + length(vViewPosition) / 14.0); tar *= 1.0 - 0.55 * crack;
          float patch_ = smoothstep(0.60, 0.61, c.a * 0.8 + a.a * 0.2); tar = mix(tar, tar * vec3(0.62, 0.64, 0.68), patch_ * 0.7); gDamp = smoothstep(0.60, 0.72, c.r * 0.7 + a.b * 0.3); tar *= (1.0 - 0.35 * gDamp) * ${MUMBAI_NIGHT ? '1.0' : 'vec3(1.32, 1.50, 1.72)'};
          diffuseColor.rgb = mix(tar, diffuseColor.rgb * (0.7 + 0.4 * b.r), line); }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor${MUMBAI_NIGHT ? ' * 0.72' : ''}, ${MUMBAI_NIGHT ? '0.36' : '0.55'}, gDamp * 0.7);`);
      if (!MUMBAI_NIGHT) wetPatch(sh, 'uv.x * 14.0', -500, 99999, 1);
    });
    if (venue.night) { this.dryRough = 0.62; roadMat.roughness = 0.62; }
    const road = new THREE.Mesh(finish(strip(track, half + 0.4, -half - 0.4, 0, 14, () => true)), roadMat);
    road.receiveShadow = true;
    g.add(road);
    // Rubbered racing line, braking streaks and repaired patches.
    if (!venue.wet) g.add(buildTrackWear(track, anisotropy));

    // Kerbs where the physics kerb mask is set: a low rounded profile (red/white, 1.5 m stripes as in
    // the reference shots; the texture has four stripes per tile).
    const kerbs = new SweepBuilder(track), w = def.kerb.width;
    const kerbProfile = [
      { lat: half, y: 0.004, v: 0 }, { lat: half + 0.22, y: 0.05, v: 0.2 },
      { lat: half + w - 0.18, y: 0.05, v: 0.85 }, { lat: half + w, y: 0.004, v: 1 },
    ];
    for (const [side, bit] of [[1, 1], [-1, 2]] as const) {
      for (const [s0, s1] of maskRuns(track, track.kerbMask, bit)) kerbs.add(s0, s1, side, kerbProfile, 6, 1);
    }
    const kerbTex = kerbTexture(anisotropy);
    const kerbMesh = new THREE.Mesh(kerbs.build(), new THREE.MeshStandardMaterial({ map: kerbTex.map, normalMap: kerbTex.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.6 }));
    if (venue.wet) wetRoad(kerbMesh.material as THREE.MeshStandardMaterial, 0.25);
    kerbMesh.receiveShadow = true;
    g.add(kerbMesh);

    // Gravel traps (physics gravel mask). Every quad faces up, so folds inside tight corners stay invisible.
    const gravel = new SweepBuilder(track), G0 = track.gravelInner; // behind the paved apron, if any
    for (const [side, bit] of [[1, 1], [-1, 2]] as const) {
      for (const [s0, s1] of maskRuns(track, track.gravelMask, bit)) {
        gravel.add(s0, s1, side, [{ lat: G0, y: 0.01, v: 0 }, { lat: B - 0.5, y: 0.01, v: (B - 0.5 - G0) / 6 }], 6, 2);
      }
    }
    const gravelMesh = new THREE.Mesh(gravel.build(), new THREE.MeshStandardMaterial({ map: gravelTexture(anisotropy), roughness: 1 }));
    gravelMesh.receiveShadow = true;
    g.add(gravelMesh);
    // Paved, painted run-off behind the kerbs (physics runoff mask: kerb and no gravel trap).
    const runoff = buildRunoff(track, anisotropy);
    if (runoff) g.add(runoff);

    // Barriers at the physics barrier offset: concrete wall with advertising, catch fence above,
    // and a tyre-wall facing where a gravel trap runs into the wall.
    const lowEdge = (s: number): boolean => (venue.lowEdge ?? []).some(([p, q]) => s >= p && s <= q);
    const wall = new SweepBuilder(track), fence = new SweepBuilder(track), tyres = new SweepBuilder(track), kerb = new SweepBuilder(track), railPosts: THREE.Matrix4[] = [];
    for (const side of (venue.noBarriers ? [] : [1, -1]) as (1 | -1)[]) {
      // Wall 1.25 m and debris fence to 4.6 m with a top section canted 0.55 m over the track, as in
      // the reference shots (visual only: the physics barrier line is unchanged).
      // The pit lane replaces the barrier between its entry and exit roads (its walls are in buildPitLane).
      const pit = side === -1 ? track.pit : null;
      for (const [from, to] of pit ? [[pit.def.exitS, L + pit.def.entryS]] : [[0, L]]) {
        const rails = (venue.railings ?? []).filter((v) => v[2] === side && v[0] < to && v[1] > from).sort((a, b) => a[0] - b[0]);
        let w0 = from;
        for (const [a, b] of [...rails, [to, to]]) {
          if (a > w0) {
            wall.add(w0, a, side, [{ lat: B, y: 0, v: 0 }, { lat: B, y: WALL_H, v: 1 }], 22.5, 2, true);
            wall.add(w0, a, side, [{ lat: B, y: WALL_H, v: 0.99 }, { lat: B + 0.3, y: WALL_H, v: 0.99 }, { lat: B + 0.3, y: 0, v: 0.99 }], 22.5, 2, true);
          }
          w0 = Math.max(w0, b);
        }
        for (const [a, b] of rails) {
          kerb.add(a, b, side, [{ lat: B, y: 0, v: 0 }, { lat: B, y: 0.34, v: 0 }, { lat: B + 0.35, y: 0.34, v: 0 }, { lat: B + 0.35, y: 0, v: 0 }], 10, 4, true);
          for (const y of lowEdge(a) ? [] : venue.wet ? [0.72] : [0.66, 0.92, 1.18]) kerb.add(a, b, side, [{ lat: B + 0.12, y: y - 0.035, v: 0 }, { lat: B + 0.1, y, v: 0 }, { lat: B + 0.14, y: y + 0.035, v: 0 }, { lat: B + 0.2, y, v: 0 }], 10, 4, true);
          for (let s = a; s < b; s += venue.wet ? 6 : 3) { if (lowEdge(s)) continue; const p = track.poseAt(s, side * (B + 0.15)); railPosts.push(new THREE.Matrix4().makeRotationY(p.heading).setPosition(p.x, venue.wet ? 0.47 : 0.62, -p.y)); }
        }
        // Open sea and harbour views keep the wall but not the fence.
        const open = (venue.openViews ?? []).filter((v) => v[2] === side && v[0] < to && v[1] > from).sort((a, b) => a[0] - b[0]);
        const fenced: [number, number][] = [];
        let at = from;
        for (const v of open) { if (v[0] > at) fenced.push([at, v[0]]); at = Math.max(at, v[1]); }
        if (at < to) fenced.push([at, to]);
        for (const [a, b] of fenced) fence.add(a, b, side, [{ lat: B + 0.15, y: WALL_H, v: 0 }, { lat: B + 0.15, y: FENCE_H, v: FENCE_H - WALL_H }, { lat: B + 0.15 - FENCE_LEAN, y: FENCE_H + 0.65, v: FENCE_H - WALL_H + 0.85 }], 1, 2, true);
      }
    }
    for (const z of venue.noBarriers ? [] : def.gravelZones) {
      const s1 = z.to >= z.from ? z.to : z.to + L;
      for (const side of z.side === 'both' ? [1, -1] as const : z.side === 'left' ? [1] as const : [-1] as const) {
        tyres.add(z.from, s1, side, [{ lat: B - 0.03, y: 0, v: 0 }, { lat: B - 0.03, y: 1.1, v: 1 }, { lat: B + 0.01, y: 1.1, v: 1 }], 2.4, 2, true);
      }
    }
    const wallMesh = new THREE.Mesh(wall.build(), new THREE.MeshStandardMaterial({ map: venue.parapet ? parapetTexture(anisotropy) : wallTexture(anisotropy), roughness: venue.parapet ? 0.5 : 0.8 }));
    wallMesh.castShadow = true; wallMesh.receiveShadow = true;
    const fenceMesh = new THREE.Mesh(fence.build(), new THREE.MeshStandardMaterial({ map: fenceTexture(anisotropy), color: def.id === 'mumbai' && MUMBAI_NIGHT ? 0x3c3e42 : def.id === 'mumbai' ? 0x77736c : 0xffffff, ...(def.id === 'mumbai' ? { transparent: true, opacity: 0.42, alphaTest: 0.12, depthWrite: false } : { alphaTest: 0.4 }), side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6 }));
    const tyreMesh = new THREE.Mesh(tyres.build(), new THREE.MeshStandardMaterial({ map: tyreWallTexture(anisotropy), roughness: 0.9 }));
    tyreMesh.receiveShadow = true;
    g.add(wallMesh, fenceMesh, tyreMesh);
    if (this.wet) { reflect(wallMesh); g.add(this.wet.spray.mesh); }
    if (railPosts.length) {
      const pale = new THREE.MeshStandardMaterial({ color: venue.wet ? 0x4c443a : 0xdcd6c6, roughness: venue.wet ? 0.85 : 0.75, side: THREE.DoubleSide });
      const rp = new THREE.InstancedMesh(venue.wet ? new THREE.BoxGeometry(0.34, 0.95, 0.34) : new THREE.BoxGeometry(0.1, 1.2, 0.1), pale, railPosts.length);
      railPosts.forEach((m, i) => rp.setMatrixAt(i, m));
      const km = new THREE.Mesh(kerb.build(), pale); km.receiveShadow = true;
      if (this.wet) { reflect(rp); reflect(km); }
      g.add(rp, km);
    }
    // Fence posts every 5 m: upright to the fence height, then bent over the track with the canted top.
    const postsPerSide = venue.noBarriers ? 0 : Math.floor(L / 5);
    const lean = Math.hypot(FENCE_LEAN, 0.65);
    const postGeo = mergeGeometries([
      new THREE.CylinderGeometry(0.05, 0.06, FENCE_H, 6).translate(0, FENCE_H / 2, 0),
      new THREE.CylinderGeometry(0.045, 0.05, lean, 6).rotateX(Math.atan2(FENCE_LEAN, 0.65)).translate(0, FENCE_H + 0.325, FENCE_LEAN / 2),
    ]);
    const posts = new THREE.InstancedMesh(postGeo, new THREE.MeshStandardMaterial({ color: 0x8a9097, roughness: 0.4, metalness: 0.7 }), postsPerSide * 2);
    const m4 = new THREE.Matrix4(), pr = createProjection(), pq = new THREE.Quaternion(), yUp = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    let np = 0;
    for (const side of [1, -1]) for (let k = 0; k < postsPerSide; k++) {
      if (side === -1 && track.pit) {
        const d = track.pit.rel(k * 5);
        if (d > track.pit.def.entryS && d < track.pit.def.exitS) continue;
      }
      if (venue.openViews?.some((v) => v[2] === side && k * 5 > v[0] && k * 5 < v[1])) continue;
      const p = track.poseAt(k * 5, side * (B + 0.2));
      if (Math.abs(track.project(p.x, p.y, pr).lateral) < B - 0.5) continue; // folded inside a tight corner
      pq.setFromAxisAngle(yUp, p.heading + (side > 0 ? 0 : Math.PI)); // local +z towards the track
      posts.setMatrixAt(np++, m4.compose(new THREE.Vector3(p.x, 0, -p.y), pq, one));
    }
    posts.count = np;
    g.add(posts);

    // Start/finish chequer and sector lines.
    const chequer = document.createElement('canvas');
    chequer.width = 256; chequer.height = 32;
    const cx = chequer.getContext('2d', { willReadFrequently: true });
    if (cx) for (let i = 0; i < 32; i++) for (let k = 0; k < 4; k++) { cx.fillStyle = (i + k) % 2 ? '#111' : '#f4f4f4'; cx.fillRect(i * 8, k * 8, 8, 8); }
    const cTex = new THREE.CanvasTexture(chequer); cTex.colorSpace = THREE.SRGBColorSpace;
    const lineAt = (s: number, mat: THREE.Material, depth: number) => {
      const pose = track.poseAt(s, 0);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(def.width + 0.8, depth), mat);
      // Lay flat, then yaw so the plane's X axis runs across the track (left normal).
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
      const yawQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pose.heading + Math.PI / 2);
      m.quaternion.copy(yawQ.multiply(q));
      m.position.set(pose.x, 0.02, -pose.y);
      m.receiveShadow = true;
      g.add(m);
    };
    lineAt(0, new THREE.MeshStandardMaterial({ map: cTex, roughness: 0.7 }), 1.4);
    const sectorMat = new THREE.MeshStandardMaterial({ color: 0xd7ff3f, roughness: 0.7 });
    for (const s of def.sectorS) lineAt(s, sectorMat, 0.3);

    // Structures. Main straight: pits on the right before the line, main grandstand opposite.
    const footprints: Footprint[] = [];
    // Ground darkening at the foot of the barrier walls (both faces) and of the structures below.
    const ao: AoRun[] = [];
    for (const side of [1, -1] as const) {
      ao.push({ s0: 0, s1: L, side, latAt: B, latFar: B - 2.4, clip: true }, { s0: 0, s1: L, side, latAt: B + 0.3, latFar: B + 2.4, clip: true });
    }
    // Where the grid waits round the corner from the line, the lights hang in front of the grid instead.
    g.add(buildGantry(track, def.gridOffset > 100 ? 14 - def.gridOffset : 0));
    const pitLane = buildPitLane(track, roadMat, anisotropy, footprints, ao);
    if (pitLane) g.add(pitLane);
    // Sahyadri builds its own stone pit arcade: drop the modern garages and the advertising on the walls.
    if (pitLane && venue.wet) for (const o of [...pitLane.children]) {
      if (o.name.startsWith('pit-garage')) pitLane.remove(o);
      else if (o.name === 'pit-wall' || o.name === 'pit-outer-wall') { ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).dispose(); (o as THREE.Mesh).material = new THREE.MeshStandardMaterial({ color: 0x5f574f, roughness: 0.8, side: THREE.DoubleSide }); reflect(o); }
    }
    // Street circuits show the city instead: one short stand before the line.
    const stands: StandSpec[] = venue.ground === 'city' || venue.street ? [def.gridOffset > 100 ? { s0: -def.gridOffset - 40, s1: 30 - def.gridOffset, side: 1 as const, rows: 16, gap: 4, roof: true } : { s0: -190, s1: 20, side: 1 as const, rows: 16, gap: 4, roof: true }] : [
      { s0: venue.mainStand?.[0] ?? -260, s1: venue.mainStand?.[1] ?? 260, side: 1 as const, rows: 22, gap: 5, roof: true },
      { s0: 60, s1: 300, side: -1 as const, rows: 14, gap: 4, roof: true, seat: 1 },
    ];
    // A stand behind every gravel trap (outside of the braking zones and big corners).
    for (const z of def.gravelZones) {
      const s1 = z.to >= z.from ? z.to : z.to + L;
      const sides = z.side === 'both' ? [1, -1] as const : z.side === 'left' ? [1] as const : [-1] as const;
      for (const side of sides) stands.push({ s0: z.from, s1: Math.min(s1, z.from + 180), side, rows: 14, gap: 8, seat: 2 });
    }
    // No stand on the pit side where the pit lane runs: the garages stand there.
    const lane = track.pit?.def;
    const clear = !lane ? stands : stands.filter((st) => st.side !== -1 || (() => {
      const rel = (s: number) => (s > L / 2 ? s - L : s);
      const a = rel(st.s0), b = a + (((st.s1 - st.s0) % L) + L) % L;
      return b < lane.entryS || a > lane.exitS;
    })());
    const wild = venue.wild, kept = wild ? clear.filter((st) => st.s1 < wild[0] || st.s0 > wild[1]) : clear; // no stands in natural scenery
    // Sahyadri is wild country: only the road, no spectators, marshal posts, screens or bridges.
    if (!venue.wet) g.add(buildGrandstands(track, kept, anisotropy, footprints, ao, venue.crowd));
    const braking = this.brakingZones(track);
    if (!venue.wet) g.add(buildTrackside(track, braking, footprints, ao, anisotropy, venue.noBarriers, venue.wild));
    const banks = def.id === 'monza' ? buildEmbankments(track, braking, footprints) : null;
    if (banks) g.add(banks.mesh);
    g.add(buildVenue(track, venue, footprints, anisotropy));
    g.add(buildGroundAO(track, ao));
    g.add(buildBoards(track, braking, anisotropy));
    if (venue.parkland) g.add(buildTrees(track, venue.parkland, footprints, anisotropy, banks?.groundHeight));
    // Distant woodland ring, 250 m beyond the farthest point of the circuit from its centre.
    if (venue.hillForest) g.add(buildHillForest(this.terrain, venue.hillForest, anisotropy));
    g.traverse((o) => { if (o.userData.place) this.places.push(o); });
    this.ahead.push(...(this.places.length ? this.places : def.id === 'sahyadri' ? [g] : []));
    if (venue.treeline) g.add(forestSkyline(c.x, c.z, reach + 250, anisotropy, (x, z) => this.terrain.heightAt(x, z)));
  }

  /** Corner entries after a long straight, with the outside of the corner (where the boards stand). */
  private brakingZones(track: TrackModel): { s: number; side: 1 | -1 }[] {
    const p = track.path, n = p.count, seg = track.segmentLength, out: { s: number; side: 1 | -1 }[] = [];
    let straight = 0;
    for (let k = 0; k < 2 * n; k++) {
      const i = k % n, c = p.curvature[i];
      if (Math.abs(c) < 0.006) { straight += seg; continue; }
      if (straight > 320 && k >= n) {
        // Look ahead for the dominant turn direction over the next 40 m.
        let sum = 0;
        for (let d = 0; d < 40 / seg; d++) sum += p.curvature[(i + d) % n];
        out.push({ s: track.sampleS(i), side: sum < 0 ? 1 : -1 });
      }
      straight = 0;
    }
    return out;
  }
}
