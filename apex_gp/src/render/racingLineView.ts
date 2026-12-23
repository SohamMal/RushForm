import * as THREE from 'three';
import { estimateGrip } from '../sim/gripEstimate';
import { computeSpeedProfile } from '../sim/speedProfile';
import { racingLineCurvature, racingLineOffsets } from '../sim/track/racingLine';
import type { TrackModel } from '../sim/track/trackModel';
import type { VehicleParams } from '../sim/vehicle/params';
import { lineAlpha, lineColour, needAlong, type LineMode } from './racingLineModel';

const STEP = 2; // m between line stations
const HALF_WIDTH = 0.45; // ~0.9 m wide, like the game lines: readable 150 m ahead
const AHEAD = 400; // m drawn ahead of the car

/** Chevron strip (u across, v along; chevrons point towards +v, the direction of travel). */
function chevronTexture(aniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.clearRect(0, 0, 64, 128);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 15; ctx.lineJoin = 'miter'; ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.moveTo(2, 100); ctx.lineTo(32, 40); ctx.lineTo(62, 100); ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

/**
 * The racing-line assist drawn on the road: a chevron strip along the minimum-curvature line
 * (src/sim/track/racingLine.ts), coloured by how hard you need to brake for what is ahead at your
 * current speed (racingLineModel.ts). Only the stretch ahead of the car is drawn and recoloured.
 */
export class RacingLineView {
  readonly mesh: THREE.Mesh;
  mode: LineMode;
  private readonly track: TrackModel;
  private readonly target: Float32Array; // target speed per path sample (m/s)
  private readonly col: THREE.BufferAttribute;
  private readonly stride: number;
  private readonly stations: number;
  private readonly mu: number;
  private readonly kAero: number;
  private readonly rgb: [number, number, number] = [0, 0, 0];
  private readonly winTarget = new Float32Array(Math.ceil(AHEAD / STEP) + 6);
  private readonly winNeed = new Float32Array(Math.ceil(AHEAD / STEP) + 6);
  private lastFrom = -1;
  private lastCount = 0;

  constructor(track: TrackModel, p: VehicleParams, mode: LineMode, aniso: number) {
    this.track = track;
    this.mode = mode;
    const path = track.path, n = path.count;
    const off = racingLineOffsets(track);
    // Target speeds along the line itself (wider radii than the centreline), braking at 85 % of
    // the car's estimated limit so the line asks for a little margin, as the game lines do.
    this.target = computeSpeedProfile(track, p, 1, 0.85, racingLineCurvature(track, off));
    const est = estimateGrip(p);
    this.mu = est.mu; this.kAero = est.k;

    this.stride = Math.max(1, Math.round(STEP / track.segmentLength));
    const m = (this.stations = Math.floor(n / this.stride));
    const pos = new Float32Array(m * 6), uv = new Float32Array(m * 4), col = new Float32Array(m * 8);
    let dist = 0;
    for (let j = 0; j < m; j++) {
      const i = j * this.stride;
      const nx = -path.ty[i], ny = path.tx[i];
      const cx = path.x[i] + nx * off[i], cy = path.y[i] + ny * off[i];
      pos.set([cx + nx * HALF_WIDTH, 0.018, -(cy + ny * HALF_WIDTH), cx - nx * HALF_WIDTH, 0.018, -(cy - ny * HALF_WIDTH)], j * 6);
      if (j > 0) dist += STEP;
      uv.set([0, dist / 1.6, 1, dist / 1.6], j * 4);
    }
    const idx: number[] = [];
    for (let j = 0; j < m; j++) {
      const a = j * 2, b = ((j + 1) % m) * 2;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.col = new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('color', this.col);
    g.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({
      map: chevronTexture(aniso), vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -16, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'racing-line';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  /** Target speed (m/s) at lap distance s, for tests and the HUD. */
  targetAt(s: number): number {
    const n = this.track.path.count;
    return this.target[Math.floor((this.track.wrapS(s + this.track.def.startFinishS) / this.track.length) * n) % n];
  }

  /** Recolour the stretch ahead of the car at lap distance `s` (m) and speed `v` (m/s). */
  update(s: number, v: number): void {
    const a = this.col.array as Float32Array;
    const m = this.stations, n = this.track.path.count, L = this.track.length;
    // Clear the previous window.
    for (let k = 0; k < this.lastCount; k++) {
      const j = (this.lastFrom + k) % m;
      a[j * 8 + 3] = 0; a[j * 8 + 7] = 0;
    }
    this.lastCount = 0;
    this.mesh.visible = this.mode !== 'off';
    if (this.mode !== 'off') {
      const raw = this.track.wrapS(s + this.track.def.startFinishS);
      const ds = L / n, carStation = (raw / L) * n / this.stride;
      const from = (Math.floor(carStation) - 5 + m) % m, count = Math.ceil(AHEAD / STEP) + 6;
      const aCap = this.mu * (9.81 + this.kAero * v * v) * 0.85;
      for (let k = 0; k < count; k++) this.winTarget[k] = this.target[((from + k) % m) * this.stride];
      needAlong(v, this.winTarget, this.stride * ds, aCap, this.winNeed);
      for (let k = 0; k < count; k++) {
        const j = (from + k) % m;
        const d = (((j - carStation) % m) + m) % m * this.stride * ds;
        const dd = d > L / 2 ? d - L : d;
        const need = this.winNeed[k];
        lineColour(need, this.rgb);
        const alpha = lineAlpha(this.mode, dd, need);
        a.set([this.rgb[0], this.rgb[1], this.rgb[2], alpha, this.rgb[0], this.rgb[1], this.rgb[2], alpha], j * 8);
      }
      this.lastFrom = from; this.lastCount = count;
    }
    this.col.needsUpdate = true;
  }
}
