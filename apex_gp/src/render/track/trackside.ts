import * as THREE from 'three';
import { createProjection, type TrackModel } from '../../sim/track/trackModel';
import type { AoRun } from './groundAO';
import type { Footprint } from './scenery';
import { buildCrowd, type Seat } from './crowd';

type Side = 1 | -1;
type Piece = { matrix: THREE.Matrix4; color: number };

function circuitScreen(track: TrackModel) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#0d1922'; ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#d8ff43'; ctx.fillRect(0, 0, 12, 256);
  // The in-game (fictional) name of the current track, without the generic suffix; shrink long names to fit.
  const name = track.def.name.replace(/\s+(Grand Prix |International |Test )?Circuit$/i, '').toUpperCase();
  let size = 38;
  do { ctx.font = `bold ${size}px sans-serif`; } while (ctx.measureText(name).width > 460 && --size > 20);
  ctx.fillText(name, 32, 56);
  ctx.fillStyle = '#b4ccda'; ctx.font = '20px sans-serif'; ctx.fillText('CIRCUIT MAP', 34, 91);
  const { x, y, count } = track.path;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < count; i++) {
    minX = Math.min(minX, x[i]); maxX = Math.max(maxX, x[i]);
    minY = Math.min(minY, y[i]); maxY = Math.max(maxY, y[i]);
  }
  const scale = Math.min(435 / (maxX - minX), 130 / (maxY - minY));
  ctx.beginPath();
  for (let i = 0; i < count; i++) ctx.lineTo(38 + (x[i] - minX) * scale, 238 - (y[i] - minY) * scale);
  ctx.closePath(); ctx.lineWidth = 5; ctx.strokeStyle = '#ffffff'; ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** `campus`: no tyre stacks and no circuit footbridges (the campus has its own bridge). */
export function buildTrackside(track: TrackModel, braking: { s: number; side: Side }[], footprints: Footprint[], ao: AoRun[], anisotropy: number, campus = false, wild?: [number, number]) {
  const group = new THREE.Group(); group.name = 'trackside';
  const B = track.def.barrierOffset, proj = createProjection();
  const boxes: Piece[] = [], tyres: Piece[] = [], screens: Piece[] = [];
  const box = new THREE.BoxGeometry(1, 1, 1);
  const steel = 0x64737b, dark = 0x25333a;
  function piece(batch: Piece[], s: number, lat: number, y: number, length: number, height: number, width: number, color: number, turn = 0) {
    const p = track.poseAt(s, lat);
    const matrix = new THREE.Matrix4().makeRotationY(p.heading + turn).scale(new THREE.Vector3(length, height, width));
    matrix.setPosition(p.x, y, -p.y);
    batch.push({ matrix, color });
  }
  function free(s: number, side: Side, depth: number) {
    for (const ds of [-8, 0, 8]) {
      const p = track.poseAt(s + ds, side * (B + depth));
      if (Math.abs(track.project(p.x, p.y, proj).lateral) < B + 1) return false;
      if (footprints.some(f => side === f.side && track.wrapS(s + ds - f.s0) <= f.s1 - f.s0)) return false;
    }
    return true;
  }
  function reserve(s: number, side: Side, depth: number) {
    footprints.push({ s0: s - 8, s1: s + 8, side, latMax: B + depth });
    ao.push({ s0: s - 2, s1: s + 2, side, latAt: B + depth - 2, latFar: B + depth + 1 });
  }
  // A covered pedestrian bridge on each of two clear approaches.
  // Original two-colour flag pairs (no national or team flags).
  const flagColours: [number, number][] = [[0xd8ff43, 0x0d1922], [0xe8e4da, 0x1d5f9e], [0xf1b33b, 0xb54738], [0x49a9ab, 0xe8e4da]];
  function flagPole(s: number, lat: number, n: number) {
    piece(boxes, s, lat, 4.6, 0.12, 9.2, 0.12, steel);
    const [a, b] = flagColours[n % flagColours.length];
    piece(boxes, s + 0.75, lat, 8.62, 1.4, 0.45, 0.04, a);
    piece(boxes, s + 0.75, lat, 8.17, 1.4, 0.45, 0.04, b);
  }
  for (const [bridge, fraction] of (campus ? [] : [0.18, 0.70]).entries()) {
    for (let d = 0; d < track.length / 3; d += 16) {
      const s = track.length * fraction + d;
      if (wild && s > wild[0] && s < wild[1]) continue; // no footbridge across the natural scenery
      if (!free(s, 1, 3) || !free(s, -1, 3)) continue;
      for (const side of [-1, 1] as const) {
        piece(boxes, s, side * (B + 3), 3.6, 2.8, 7.2, 1, steel);
        reserve(s, side, 4);
        // Flags on the approach, above the debris fence.
        for (const ds of [-9, 9]) flagPole(s + ds, side * (B + 2.2), bridge * 2 + (ds > 0 ? 1 : 0));
      }
      // The first bridge gets a solid painted fascia so the two read differently at speed.
      if (bridge === 0) for (const ds of [-1.8, 1.8]) piece(boxes, s + ds, 0, 7.4, 0.1, 0.85, 2 * B + 8, 0x8a2f2a);
      piece(boxes, s, 0, 7.25, 3.5, 0.55, 2 * B + 8, dark);
      piece(boxes, s, 0, 10.1, 4, 0.25, 2 * B + 9, steel);
      for (let lat = -B - 3; lat <= B + 3; lat += 3) piece(boxes, s, lat, 8.65, 3.1, 2.8, 0.13, steel);
      for (const ds of [-1.55, 1.55]) piece(boxes, s + ds, 0, 8, 0.15, 1, 2 * B + 7, 0x135361);
      break;
    }
  }
  for (const [index, zone] of braking.entries()) {
    const { side, s } = zone;
    for (let k = 0; k < (campus ? 0 : 44); k++) {
      const at = s + k * 0.78, lat = side * (B - 0.39);
      const p = track.poseAt(at, lat);
      if (Math.abs(track.project(p.x, p.y, proj).lateral) < B - 1) continue;
      for (let row = 0; row < 3; row++) piece(tyres, at, lat, 0.16 + row * 0.32, 0.39, 0.32, 0.39, Math.floor(k / 8) % 2 ? 0x38404a : 0x20262a);
    }
    // Move the station along the outside wall until it clears the grandstand.
    for (let d = 0; d <= 400; d += 12) {
      const at = s + d;
      if (!free(at, side, 6)) continue;
      const lat = side * (B + 5);
      piece(boxes, at, lat, 0.85, 3.6, 1.7, 2.4, 0xda632b);
      for (const ds of [-1.55, 1.55]) piece(boxes, at + ds, lat, 2.4, 0.15, 1.6, 2.1, steel);
      piece(boxes, at, lat, 3.3, 4.2, 0.2, 2.9, 0xdad8ce);
      piece(boxes, at + 4, lat, 3.5, 0.1, 7, 0.1, steel);
      piece(boxes, at + 5.2, lat, 6.3, 2.4, 1.2, 0.06, index % 2 ? 0x49a9ab : 0xf1b33b);
      // Two marshals in high-visibility orange on the cabin platform, on the track side.
      for (const ds of [-0.7, 0.8]) {
        const ml = lat - side * 0.6;
        piece(boxes, at + ds, ml, 2.22, 0.42, 1.05, 0.3, 0xff6a14);
        piece(boxes, at + ds, ml, 2.88, 0.22, 0.25, 0.22, 0xe8e4da);
      }
      if (index % 2 === 0 && !(wild && at > wild[0] && at < wild[1])) {
        piece(boxes, at - 4, lat, 3.2, 0.65, 6.4, 0.65, steel);
        piece(boxes, at - 4, lat, 7, 0.45, 4.4, 8.5, dark);
        piece(screens, at - 4, lat, 7, 8, 4, 1, 0xffffff, -Math.PI / 2);
        // Mount the display just beyond the housing face, including around curved sections.
        screens[screens.length - 1].matrix.multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.36));
      }
      reserve(at, side, 9);
      break;
    }
  }
  // Small spectator terraces occupy gaps between the major stands. Elevate the
  // front row so heads and flags clear the wall from cockpit height.
  const terraces = new THREE.Group();
  terraces.name = 'spectatorTerraces';
  const structures: Piece[] = [], spectators: Seat[] = [];
  const accents = [0x166d74, 0xb54738, 0x345d89];
  for (let sector = 0; sector < 12; sector++) {
    const side: Side = sector % 2 ? -1 : 1;
    const start = (sector + 0.4) * track.length / 12;
    for (let d = 0; d < track.length / 12; d += 16) {
      const s = start + d;
      if (wild && s + 15 > wild[0] && s + 15 < wild[1]) continue; // nor spectator terraces
      if (campus && track.wrapS(s + 15) < 940) continue; // from the main gate to the hospital the owner's map decides what stands there
      if (![4, 8, 12].every(depth => free(s, side, depth))) continue;
      const accent = accents[sector % accents.length];
      for (let row = 0; row < 5; row++) {
        const lat = side * (B + 5 + row * 1.05), height = 1.6 + row * 0.5;
        for (const ds of [-4, 0, 4]) piece(structures, s + ds, lat, height / 2, 4.05, height, 1.07, dark);
        for (let col = 0; col < 18; col++) {
          if (col === 8 || (col + row * 7 + sector) % 13 === 0) continue;
          const p = track.poseAt(s + (col - 8.5) * 0.64, lat);
          spectators.push({ x: p.x, z: -p.y, y: height, facing: p.heading + (side > 0 ? 0 : Math.PI) });
        }
      }
      if (sector % 3 !== 1) {
        for (const ds of [-5.6, 5.6]) {
          for (const depth of [6, 10]) piece(structures, s + ds, side * (B + depth), 3.45, 0.14, 6.9, 0.14, steel);
        }
        piece(structures, s, side * (B + 8), 6.95, 12.6, 0.28, 5.4, accent);
      }
      reserve(s, side, 12);
      break;
    }
  }
  function batch(parts: Piece[], geom: THREE.BufferGeometry, mat: THREE.Material, parent = group) {
    if (!parts.length) return;
    const mesh = new THREE.InstancedMesh(geom, mat, parts.length);
    parts.forEach((p, i) => { mesh.setMatrixAt(i, p.matrix); mesh.setColorAt(i, new THREE.Color(p.color)); });
    parent.add(mesh);
  }
  batch(boxes, box, new THREE.MeshStandardMaterial({ roughness: 0.8 }));
  batch(structures, box, new THREE.MeshStandardMaterial({ roughness: 0.8 }), terraces);
  if (spectators.length) terraces.add(buildCrowd(spectators, anisotropy, 41));
  group.add(terraces);
  batch(tyres, new THREE.CylinderGeometry(1, 1, 0.96, 12), new THREE.MeshStandardMaterial({ roughness: 1 }));
  batch(screens, new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: circuitScreen(track) }));
  return group;
}
