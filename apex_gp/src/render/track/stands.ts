import * as THREE from 'three';
import { Rng } from '../../sim/math/rng';
import { createProjection, type TrackModel } from '../../sim/track/trackModel';
import { buildCrowd, buildFlags, type Seat } from './crowd';
import { broadleafCrown, treeMaterials } from './trees';
import type { AoRun } from './groundAO';
import type { Footprint } from './scenery';
import { venueName } from './trackTextures';
import { SweepBuilder, type ProfilePt } from './sweep';

/**
 * Grandstands after the F1 25 reference shots (docs/graphics/reference): big, steep, tiered stands
 * split into blocks by stair aisles, full of individual spectators (crowd.ts), the larger ones under
 * a cantilever roof on slim columns with rafters visible underneath.
 *
 * Swept along the track (SweepBuilder), so curved stands follow the corner. Aisles sit at fixed
 * arc-length spacing, so the seat texture (u = s / BLOCK) and the crowd (no seats in an aisle) agree.
 * Draw calls: seats, concrete, roof, steel (instanced columns + rafters), crowd, flags.
 */

export interface StandSpec { s0: number; s1: number; side: 1 | -1; rows: number; gap: number; roof?: boolean; seat?: number }

/** Row rise and depth (m): ~32°, steeper than before, as in the reference. */
const H = 0.5, D = 0.8;
/** Height of the first row above the ground (front wall), m. */
const Y0 = 2.0;
/** Block length between aisle centres (m) and aisle width (m). */
const BLOCK = 24, AISLE = 1.4;
/** Seat spacing along a row (m). */
const SEAT = 0.5;

const proj = createProjection();

/** Longest sub-run of [s0, s1] whose footprint stays clear of every part of the circuit. */
function clearRun(track: TrackModel, s0: number, s1: number, side: 1 | -1, latIn: number, latOut: number, clearance: number): [number, number] | null {
  let best: [number, number] | null = null, runStart = -Infinity;
  const step = 4;
  for (let s = s0; s <= s1 + 1e-6; s += step) {
    let ok = true;
    for (const lat of [latIn, (latIn + latOut) / 2, latOut]) {
      const p = track.poseAt(s, side * lat);
      track.project(p.x, p.y, proj);
      if (Math.abs(proj.lateral) < clearance) { ok = false; break; }
    }
    if (ok && runStart === -Infinity) runStart = s;
    if ((!ok || s + step > s1 + 1e-6) && runStart !== -Infinity) {
      const end = ok ? s : s - step;
      if (!best || end - runStart > best[1] - best[0]) best = [runStart, end];
      runStart = -Infinity;
    }
  }
  return best && best[1] - best[0] >= 24 ? best : null;
}

/** Whether arc length s lies in an aisle. Texture u = side * s / BLOCK; the aisle is u-fraction [0, AISLE/BLOCK). */
function inAisle(s: number, side: 1 | -1): boolean {
  const m = ((s % BLOCK) + BLOCK) % BLOCK;
  return side > 0 ? m < AISLE : m > BLOCK - AISLE || m === 0;
}

/**
 * One seating row per v unit (v 0–0.5 riser, 0.5–1 tread), one block per u unit with the aisle at
 * the start: concrete steps with a yellow nosing. Seats are coloured plastic (one colour per stand,
 * chosen by the texture row: canvas holds 4 colour variants stacked, picked via the material offset).
 */
function seatTexture(aniso: number): THREE.CanvasTexture {
  const W = 2048, RH = 64, c = document.createElement('canvas');
  c.width = W; c.height = RH * 4;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  const rng = new Rng(515);
  const pxm = W / BLOCK, aisle = AISLE * pxm;
  const colours = ['#24427a', '#8e1f26', '#3a3f46', '#1d6b48'];
  colours.forEach((seat, k) => {
    const y0 = k * RH; // canvas top half of each band = tread (v .5–1), bottom = riser
    ctx.fillStyle = '#7d8186'; ctx.fillRect(0, y0, W, RH / 2);        // tread concrete
    ctx.fillStyle = '#5a5e63'; ctx.fillRect(0, y0 + RH / 2, W, RH / 2); // riser
    for (let x = aisle + 4; x < W - 6; x += SEAT * pxm) {
      ctx.fillStyle = seat;
      ctx.fillRect(x, y0 + RH * 0.16, SEAT * pxm - 6, RH * 0.32);      // seat back
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x, y0 + RH * 0.44, SEAT * pxm - 6, RH * 0.05);
    }
    // Aisle: lighter concrete steps (two per row) with yellow nosings, darkened edges.
    ctx.fillStyle = '#8f9398'; ctx.fillRect(0, y0, aisle, RH);
    ctx.fillStyle = '#d9b532'; ctx.fillRect(0, y0 + RH / 2 - 3, aisle, 3); ctx.fillRect(0, y0 + RH - 3, aisle, 3);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(aisle - 3, y0, 3, RH); ctx.fillRect(0, y0, 3, RH);
    // Grime.
    for (let i = 0; i < 1500; i++) { ctx.fillStyle = `rgba(0,0,0,${rng.next() * 0.08})`; ctx.fillRect(rng.next() * W, y0 + rng.next() * RH, 3, 2); }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

function range(a: number, b: number, step: number): number[] {
  const r: number[] = [];
  for (let x = a; x <= b; x += step) r.push(x);
  return r;
}

/**
 * What shows above and behind the stands (reference: treetops, flags and floodlight towers against
 * the sky, never bare sky over the stand). Four instanced draws in total, no shadow casting:
 *  - tall broadleaf crowns (the shared tree crown geometry and leaf material from trees.ts);
 *  - big flags on 7 m poles along the stand tops (crowd.ts buildFlags: one draw cloth, one poles);
 *  - floodlight masts with a lamp head tilted towards the track (mast and head: two instanced draws).
 */
function buildBackdrop(trees: { x: number; y: number; z: number; scale: number; rot: number }[],
  flags: { x: number; y: number; z: number; facing: number }[], masts: { x: number; z: number; facing: number; h: number }[],
  aniso: number, rng: Rng): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'standBackdrop';
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  if (trees.length) {
    const crowns = new THREE.InstancedMesh(broadleafCrown(41), treeMaterials(aniso).leaf, trees.length);
    trees.forEach((t, i) => {
      q.setFromAxisAngle(up, t.rot);
      m4.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(t.scale, t.scale * (0.9 + rng.next() * 0.3), t.scale));
      crowns.setMatrixAt(i, m4);
      // Deep summer green: lighter tints made the enlarged leaf cards read pale and washed out.
      crowns.setColorAt(i, c.setRGB(0.22 + rng.next() * 0.06, 0.34 + rng.next() * 0.07, 0.12 + rng.next() * 0.04));
    });
    crowns.receiveShadow = true;
    grp.add(crowns);
  }
  grp.add(buildFlags(flags, 5, 2.0, 0.05, rng, 0.5));
  if (masts.length) {
    // Unit mast 1 m tall, scaled in y per mast; the head is a separate instanced box.
    const geo = new THREE.CylinderGeometry(0.22, 0.4, 1, 6).translate(0, 0.5, 0);
    const mastMesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x9aa1a8, roughness: 0.5, metalness: 0.6 }), masts.length);
    const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(4.2, 2.6, 0.5).translate(0, 0, 0.5), new THREE.MeshStandardMaterial({ map: lampTexture(), roughness: 0.4, emissive: 0x404040 }), masts.length);
    masts.forEach((mt, i) => {
      q.setFromAxisAngle(up, mt.facing);
      m4.compose(new THREE.Vector3(mt.x, 0, mt.z), q, new THREE.Vector3(1, mt.h, 1));
      mastMesh.setMatrixAt(i, m4);
      // Head tilted down ~15° towards the track.
      const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.26);
      m4.compose(new THREE.Vector3(mt.x, mt.h + 1.0, mt.z), q.clone().multiply(tilt), new THREE.Vector3(1, 1, 1));
      heads.setMatrixAt(i, m4);
    });
    grp.add(mastMesh, heads);
  }
  return grp;
}

/** Floodlight head: a 4 x 3 grid of lamp faces in a grey frame. */
function lampTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 80;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.fillStyle = '#5b6168'; ctx.fillRect(0, 0, 128, 80);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) {
    const g = ctx.createRadialGradient(18 + i * 31, 15 + k * 25, 2, 18 + i * 31, 15 + k * 25, 12);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#dfe6ea'); g.addColorStop(1, '#8a9298');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(18 + i * 31, 15 + k * 25, 11, 0, Math.PI * 2); ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Roof texture tile: ROOF_U m along the stand, ROOF_V m across (front to back). */
const ROOF_U = 10, ROOF_V = 16;

/**
 * Roof underside and fascia. The owner saw the roof as "one flat sheet"; reference canopies show
 * structure from below. Underside: corrugated sheeting running front-to-back (fine light/dark ribs),
 * panel seams every 2.5 m along the stand, dark purlins every 1.6 m across, grime toward the front.
 * Fascia: dark steel with light trim lines top and bottom and joints every 2.5 m.
 */
function roofTextures(aniso: number): { underside: THREE.CanvasTexture; fascia: THREE.CanvasTexture } {
  const make = (w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas unavailable');
    draw(ctx);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    return t;
  };
  const S = 1024, pu = S / ROOF_U, pv = S / ROOF_V; // px per metre along / across
  const underside = make(S, S, (ctx) => {
    ctx.fillStyle = '#b9bec3'; ctx.fillRect(0, 0, S, S);
    // Corrugation ribs every 0.2 m along the stand (lines run front-to-back, i.e. along canvas y).
    for (let x = 0; x < S; x += 0.2 * pu) {
      ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(x, 0, 0.07 * pu, S);
      ctx.fillStyle = 'rgba(0,0,0,0.10)'; ctx.fillRect(x + 0.1 * pu, 0, 0.06 * pu, S);
    }
    // Panel seams every 2.5 m along the stand.
    ctx.fillStyle = 'rgba(30,34,40,0.45)';
    for (let x = 0; x < S; x += 2.5 * pu) ctx.fillRect(x, 0, 4, S);
    // Purlins every 1.6 m across: dark steel with a lit lower edge.
    for (let y = 0; y < S; y += 1.6 * pv) {
      ctx.fillStyle = '#4a5058'; ctx.fillRect(0, y, S, 0.16 * pv);
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(0, y + 0.16 * pv, S, 2);
    }
  });
  const fascia = make(512, 128, (ctx) => {
    ctx.fillStyle = '#2c3138'; ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#d9dde0'; ctx.fillRect(0, 6, 512, 6); ctx.fillRect(0, 116, 512, 6);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    for (let x = 0; x < 512; x += 512 / 4) ctx.fillRect(x, 12, 3, 104); // joints every 2.5 m
  });
  return { underside, fascia };
}

/** Banner length per texture repeat along the stand front (m). */
const BANNER = 12;

/**
 * Banners along the stand front, like the hashtag banners in the reference. Invented brands only.
 * One repeat = 12 m: a black hashtag banner (6 m), then two 3 m sponsor panels.
 */
function bannerTexture(aniso: number): THREE.CanvasTexture {
  const W = 2048, Hp = 512, c = document.createElement('canvas');
  c.width = W; c.height = Hp;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  const font = 'Arial Black, Arial, sans-serif';
  const panel = (x0: number, w: number, bg: string, fg: string, text: string, size: number, italic = false) => {
    ctx.fillStyle = bg; ctx.fillRect(x0, 0, w, Hp);
    ctx.fillStyle = fg; ctx.font = `${italic ? 'italic ' : ''}900 ${size}px ${font}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x0 + w / 2, Hp / 2 + 8, w - 40);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x0 + w - 4, 0, 4, Hp); // seam between banners
  };
  panel(0, W / 2, '#121418', '#f2f2ee', `#${venueName.replace(/ /g, '')}GP`, 190, true);
  panel(W / 2, W / 4, '#8c1d24', '#f2f2ee', 'VOLTANO', 150);
  panel((3 * W) / 4, W / 4, '#f2f2ee', '#0b2238', 'RUSHFORM', 150);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

export function buildGrandstands(track: TrackModel, specs: StandSpec[], aniso: number, out: Footprint[], ao: AoRun[] = [], home?: [number, number]): THREE.Group {
  const B = track.def.barrierOffset, rng = new Rng(99);
  // Index colour (0–3) + 4 for stands under a roof (drawn darker: the roof blocks most sky light).
  const seatsByColour = [0, 1, 2, 3, 4, 5, 6, 7].map(() => new SweepBuilder(track));
  const concrete = new SweepBuilder(track), roof = new SweepBuilder(track), fascia = new SweepBuilder(track), banners = new SweepBuilder(track);
  const steel: { a: THREE.Vector3; b: THREE.Vector3; r: number }[] = [];
  const crowd: Seat[] = [];
  const backTrees: { x: number; y: number; z: number; scale: number; rot: number }[] = [];
  const topFlags: { x: number; y: number; z: number; facing: number }[] = [];
  const masts: { x: number; z: number; facing: number; h: number }[] = [];
  for (const sp of specs) {
    const g0 = B + sp.gap, depth = sp.rows * D, top = Y0 + sp.rows * H, roofY = top + 3.4;
    const run = clearRun(track, sp.s0, sp.s1, sp.side, g0 - 2, g0 + depth + 1, B + 1.5);
    if (!run) continue;
    const [s0, s1] = run, back = g0 + depth, side = sp.side;
    // Seating: riser (v k..k+.5) then tread (v k+.5..k+1) per row.
    const seats: ProfilePt[] = [{ lat: g0, y: Y0, v: 0 }];
    for (let k = 0; k < sp.rows; k++) {
      seats.push({ lat: g0 + k * D, y: Y0 + (k + 1) * H, v: k + 0.5 });
      seats.push({ lat: g0 + (k + 1) * D, y: Y0 + (k + 1) * H, v: k + 1 });
    }
    const colour = sp.seat ?? Math.floor(rng.next() * 4);
    seatsByColour[colour + (sp.roof ? 4 : 0)].add(s0, s1, side, seats, BLOCK, 2);
    // Front wall with a parapet, rear wall up to the roof (or a low rail if open), end caps.
    concrete.add(s0, s1, side, [{ lat: g0 - 0.25, y: 0, v: 0 }, { lat: g0 - 0.25, y: Y0 + 1.0, v: 1 }, { lat: g0, y: Y0 + 1.0, v: 1 }, { lat: g0, y: Y0, v: 1 }], 6);
    // Banner band over the front wall, just proud of it (covers the plain concrete the owner flagged).
    banners.add(s0, s1, side, [{ lat: g0 - 0.28, y: 0.4, v: 0 }, { lat: g0 - 0.28, y: Y0 + 0.85, v: 1 }], BANNER, 2);
    const rearTop = sp.roof ? roofY : top + 1.1;
    concrete.add(s0, s1, side, [{ lat: back, y: top, v: 0 }, { lat: back, y: rearTop, v: 1 }, { lat: back + 0.3, y: rearTop, v: 0 }, { lat: back + 0.3, y: 0, v: 1 }], 6);
    const poly: [number, number][] = [[g0 - 0.25, 0], [g0 - 0.25, Y0 + 1.0], [g0, Y0 + 1.0], [g0, Y0]];
    for (let k = 0; k < sp.rows; k++) poly.push([g0 + k * D, Y0 + (k + 1) * H], [g0 + (k + 1) * D, Y0 + (k + 1) * H]);
    poly.push([back, rearTop], [back + 0.3, rearTop], [back + 0.3, 0]);
    for (const s of [s0, s1]) concrete.cap(s, side, poly, [back + 0.3, 0]);
    if (sp.roof) {
      // Cantilever roof: sloping slightly up towards the track, a deep front fascia.
      const front = g0 - 1.2;
      // v in units of ROOF_V metres across the roof, so the purlin spacing stays fixed on any depth.
      roof.add(s0, s1, side, [{ lat: front, y: roofY + 0.9, v: 0 }, { lat: back + 0.3, y: roofY, v: (back + 0.3 - front) / ROOF_V }], ROOF_U);
      // Deeper fascia that hides the roof edge (it read as a thin black line before).
      fascia.add(s0, s1, side, [{ lat: front, y: roofY - 0.35, v: 0 }, { lat: front, y: roofY + 1.15, v: 1 }], ROOF_U);
      // Rafters every 8 m (back wall to front edge), slim front columns at every second aisle.
      for (let s = Math.ceil(s0 / 8) * 8; s <= s1; s += 8) {
        const a = track.poseAt(s, side * back), b = track.poseAt(s, side * front);
        steel.push({ a: new THREE.Vector3(a.x, roofY - 0.05, -a.y), b: new THREE.Vector3(b.x, roofY + 0.8, -b.y), r: 0.12 });
        // Diagonal brace from the back wall down to mid-roof.
        const m = track.poseAt(s, side * (back - depth * 0.45));
        steel.push({ a: new THREE.Vector3(a.x, roofY - 2.6, -a.y), b: new THREE.Vector3(m.x, roofY + 0.4, -m.y), r: 0.08 });
      }
      for (let s = Math.ceil(s0 / (BLOCK * 2)) * BLOCK * 2 + (side > 0 ? AISLE / 2 : -AISLE / 2); s <= s1; s += BLOCK * 2) {
        if (s < s0 + 2) continue;
        const p = track.poseAt(s, side * (g0 + 0.4));
        steel.push({ a: new THREE.Vector3(p.x, Y0 + H, -p.y), b: new THREE.Vector3(p.x, roofY + 0.75, -p.y), r: 0.11 });
      }
    }
    // Spectators: one per seat on every row, none in the aisles; occupancy varies per block.
    const facing = (s: number) => track.poseAt(s, 0).heading + (side > 0 ? 0 : Math.PI);
    for (let s = s0 + SEAT / 2; s < s1 - 0.2; s += SEAT) {
      if (inAisle(s, side) || inAisle(s - 0.3, side) || inAisle(s + 0.3, side)) continue;
      const block = Math.floor(s / BLOCK), occ = 0.78 + ((block * 7919) % 17) / 17 * 0.2;
      const f = facing(s);
      for (let k = 0; k < sp.rows; k++) {
        if (rng.next() > occ) continue;
        const p = track.poseAt(s + (rng.next() - 0.5) * 0.08, side * (g0 + k * D + 0.5));
        // Under a roof: ~75 % light at the front row, falling to ~45 % at the back wall
        // (the reference's covered stands are clearly darker inside than the open ones).
        const light = sp.roof ? 0.75 - 0.3 * (k / Math.max(1, sp.rows - 1)) : 1;
        crowd.push({ x: p.x, z: -p.y, y: Y0 + (k + 1) * H, facing: f, light });
      }
    }
    // Backdrop (owner: "nothing behind the stands"): a belt of tall trees behind the stand, big
    // flags along its top, floodlight masts behind its ends and every ~200 m.
    const standTop = sp.roof ? roofY + 0.9 : top + 1.1;
    // Crowns sit on raised bases with no trunk, so keep them within the stand's length (hidden below).
    // Spacing 15–21 m: the crowns are 15–25 m wide, so the belt still reads as continuous; the
    // first try (8–12 m) cost ~2 ms per frame on the 860M, mostly overdraw of the big leaf cards.
    for (let s = s0 + 6; s <= s1 - 6; s += 15 + rng.next() * 6) {
      const lat = back + 7 + rng.next() * 16, p = track.poseAt(s, side * lat);
      track.project(p.x, p.y, proj);
      if (Math.abs(proj.lateral) < back + 3) continue; // would land on or near another part of the circuit
      // Seen from the track, the stand (and its roof edge, much nearer) hides everything up to well
      // above its own height, so the crowns must be tall to show: ~8–14 m above the stand top.
      const k = standTop * 0.5 * (0.85 + rng.next() * 0.4);
      backTrees.push({ x: p.x, z: -p.y, y: standTop * 0.65, scale: k, rot: rng.next() * Math.PI * 2 });
    }
    // Flags: on the roof's front edge (seen from the track, as in the reference), or the rear rail of an open stand.
    const fy = sp.roof ? roofY + 1.15 : top + 1.1, flagLat = sp.roof ? g0 - 0.9 : back + 0.15;
    for (let s = s0 + 8; s <= s1 - 4; s += 16) {
      const p = track.poseAt(s, side * flagLat);
      topFlags.push({ x: p.x, y: fy, z: -p.y, facing: track.poseAt(s, 0).heading + (side > 0 ? 0 : Math.PI) });
    }
    for (const s of s1 - s0 > 100 ? [s0 + 6, ...range(s0 + 200, s1 - 60, 200), s1 - 6] : []) {
      const p = track.poseAt(s, side * (back + 5));
      masts.push({ x: p.x, z: -p.y, facing: track.poseAt(s, 0).heading + (side > 0 ? 0 : Math.PI), h: Math.max(26, standTop + 14) });
    }
    out.push({ s0, s1, side, latMax: back + 2 });
    ao.push({ s0, s1, side, latAt: g0 - 0.25, latFar: g0 - 2.1 }, { s0, s1, side, latAt: back + 0.3, latFar: back + 2.3 });
  }

  const grp = new THREE.Group();
  grp.name = 'grandstands';
  const seatTex = seatTexture(aniso);
  seatsByColour.forEach((b, k) => {
    if (b.empty) return;
    const t = seatTex.clone();
    t.repeat.set(1, 0.25); t.offset.set(0, (3 - (k % 4)) * 0.25);
    const mesh = new THREE.Mesh(b.build(), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, color: k >= 4 ? 0x7a7a7a : 0xffffff }));
    mesh.castShadow = true; mesh.receiveShadow = true;
    grp.add(mesh);
  });
  const roofTex = roofTextures(aniso);
  const parts: [SweepBuilder, THREE.Material, boolean][] = [
    [concrete, new THREE.MeshStandardMaterial({ color: 0xa9adb0, roughness: 0.88, side: THREE.DoubleSide }), true],
    [roof, new THREE.MeshStandardMaterial({ map: roofTex.underside, roughness: 0.7, metalness: 0.2, side: THREE.DoubleSide }), true],
    [fascia, new THREE.MeshStandardMaterial({ map: roofTex.fascia, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide }), true],
    [banners, new THREE.MeshStandardMaterial({ map: bannerTexture(aniso), roughness: 0.75 }), false],
  ];
  for (const [b, m, cast] of parts) {
    if (b.empty) continue;
    const mesh = new THREE.Mesh(b.build(), m);
    mesh.castShadow = cast; mesh.receiveShadow = true;
    if (b === banners) mesh.name = 'standBanners';
    grp.add(mesh);
  }
  if (steel.length) {
    const beams = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x8b939b, roughness: 0.45, metalness: 0.6 }), steel.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), dir = new THREE.Vector3(), yAxis = new THREE.Vector3(0, 1, 0);
    steel.forEach(({ a, b, r }, i) => {
      dir.subVectors(b, a);
      const len = dir.length();
      q.setFromUnitVectors(yAxis, dir.normalize());
      m4.compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(r, len, r));
      beams.setMatrixAt(i, m4);
    });
    beams.castShadow = true; beams.receiveShadow = true;
    grp.add(beams);
  }
  grp.add(buildCrowd(crowd, aniso, 7, home));
  grp.add(buildBackdrop(track.def.id === 'wonders' ? [] : backTrees, topFlags, masts, aniso, rng));
  grp.userData.spectators = crowd.length;
  return grp;
}
