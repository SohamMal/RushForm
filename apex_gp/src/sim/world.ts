import { BrakingAssist } from './brakingAssist';
import { copyCommand, createCommand, type AssistLevel, type Assists, type DriverCommand } from './commands';
import { RAD_PER_S_TO_RPM } from './math/scalar';
import { SurfaceId } from './track/surface';
import { TrackModel, createProjection } from './track/trackModel';
import { LapTiming } from './timing/timing';
import { TelemetryRecorder } from './telemetry/telemetry';
import type { VehicleParams } from './vehicle/params';
import { Vehicle } from './vehicle/vehicle';

const ASSIST_CODE: Record<AssistLevel, number> = { off: 0, low: 1, medium: 2, high: 3 };

/** Plain-number snapshot of everything the presentation layer needs. Interpolatable. */
export interface VehicleSnapshot {
  x: number; y: number; yaw: number;
  heave: number; pitch: number; roll: number;
  speed: number; vx: number;
  steerInput: number;
  wheelSteer: Float64Array;   // [4]
  wheelSpin: Float64Array;    // [4]
  wheelTravel: Float64Array;  // [4] compression (m)
  wheelSlip: Float64Array;    // [4] usage of the friction ellipse
}

export function createSnapshot(): VehicleSnapshot {
  return {
    x: 0, y: 0, yaw: 0, heave: 0, pitch: 0, roll: 0, speed: 0, vx: 0, steerInput: 0,
    wheelSteer: new Float64Array(4), wheelSpin: new Float64Array(4), wheelTravel: new Float64Array(4), wheelSlip: new Float64Array(4),
  };
}

export function copySnapshot(src: VehicleSnapshot, dst: VehicleSnapshot): void {
  dst.x = src.x; dst.y = src.y; dst.yaw = src.yaw; dst.heave = src.heave; dst.pitch = src.pitch; dst.roll = src.roll;
  dst.speed = src.speed; dst.vx = src.vx; dst.steerInput = src.steerInput;
  dst.wheelSteer.set(src.wheelSteer); dst.wheelSpin.set(src.wheelSpin); dst.wheelTravel.set(src.wheelTravel); dst.wheelSlip.set(src.wheelSlip);
}

const angleLerp = (a: number, b: number, t: number): number => {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};

export function interpolateSnapshot(a: VehicleSnapshot, b: VehicleSnapshot, t: number, out: VehicleSnapshot): void {
  const l = (p: number, q: number) => p + (q - p) * t;
  out.x = l(a.x, b.x); out.y = l(a.y, b.y); out.yaw = angleLerp(a.yaw, b.yaw, t);
  out.heave = l(a.heave, b.heave); out.pitch = l(a.pitch, b.pitch); out.roll = l(a.roll, b.roll);
  out.speed = l(a.speed, b.speed); out.vx = l(a.vx, b.vx); out.steerInput = l(a.steerInput, b.steerInput);
  for (let i = 0; i < 4; i++) {
    out.wheelSteer[i] = l(a.wheelSteer[i], b.wheelSteer[i]);
    out.wheelSpin[i] = angleLerp(a.wheelSpin[i], b.wheelSpin[i], t);
    out.wheelTravel[i] = l(a.wheelTravel[i], b.wheelTravel[i]);
    out.wheelSlip[i] = l(a.wheelSlip[i], b.wheelSlip[i]);
  }
}

export interface WorldOptions {
  hz?: number;
  telemetryHz?: number;
  telemetrySeconds?: number;
}

/** Barrier contact restitution and friction (documented approximations). */
const WALL_RESTITUTION = 0.25;
const WALL_FRICTION = 0.35;

/**
 * The headless simulation: one vehicle on one track with timing and telemetry.
 * Deterministic given the same params, track and per-step command sequence.
 */
export class Simulation {
  readonly hz: number;
  readonly dt: number;
  readonly track: TrackModel;
  readonly vehicle: Vehicle;
  readonly timing: LapTiming;
  readonly telemetry: TelemetryRecorder;
  /** Automatic corner braking (driver aid); level follows vehicle.assists.braking. */
  readonly brakingAssist: BrakingAssist;
  readonly command: DriverCommand = createCommand();
  readonly prev: VehicleSnapshot = createSnapshot();
  readonly curr: VehicleSnapshot = createSnapshot();
  stepCount = 0;
  time = 0;
  /** Car arc length and lateral offset (from the CG projection). */
  s = 0;
  lateral = 0;
  wallHits = 0;
  /** All four wheels are off the track (asphalt and kerb count as on). */
  offTrack = false;
  /**
   * What produced the commands, set by the front end before each step (telemetry only; the
   * simulation never reads it). device: 0 keyboard, 1 gamepad, 2 autopilot, NaN unknown.
   * keys: raw keyboard bitmask (1 left, 2 right, 4 throttle, 8 brake).
   */
  readonly driverInput = { device: Number.NaN, keys: 0 };
  private readonly telemetryEvery: number;
  private readonly proj = createProjection();
  private readonly cornerProj = createProjection();

  constructor(params: VehicleParams, track: TrackModel, assists: Assists, opts: WorldOptions = {}) {
    this.hz = opts.hz ?? 500;
    this.dt = 1 / this.hz;
    this.track = track;
    this.vehicle = new Vehicle(params, assists);
    this.timing = new LapTiming(track);
    this.brakingAssist = new BrakingAssist(this, assists.braking);
    const telHz = opts.telemetryHz ?? 100;
    this.telemetryEvery = Math.max(1, Math.round(this.hz / telHz));
    this.telemetry = new TelemetryRecorder(Math.ceil((opts.telemetrySeconds ?? 300) * telHz));
    this.resetToGrid();
  }

  resetToGrid(): void {
    this.placeAt(-this.track.def.gridOffset, 0, true);
  }

  /**
   * Put the car at rest at arc length s, lateral offset (+ = left), facing along the track.
   * resetTiming: wait for the next start/finish crossing (grid); otherwise the lap in progress
   * continues but is marked invalid (a rejoin after a spin).
   */
  placeAt(s: number, lateral: number, resetTiming: boolean): void {
    const pose = this.track.poseAt(s, lateral);
    this.vehicle.reset(pose.x, pose.y, pose.heading);
    this.track.resetHints();
    if (resetTiming) this.timing.resetLap(); else { this.timing.invalid = true; this.timing.broken = true; }
    this.brakingAssist.active = 0;
    this.updateTrackPosition();
    this.writeSnapshot(this.curr);
    this.writeSnapshot(this.prev);
  }

  private updateTrackPosition(): void {
    const v = this.vehicle;
    this.track.project(v.x, v.y, this.proj, 8);
    this.s = this.proj.s;
    this.lateral = this.proj.lateral;
  }

  /**
   * Advance one fixed step with the given command. `steps` = 2 covers two in one, for a car nobody is close enough
   * to check (RaceConfig.lightPhysics); it must start on an even step.
   */
  step(cmd: DriverCommand, steps = 1): void {
    copyCommand(cmd, this.command);
    this.brakingAssist.level = this.vehicle.assists.braking;
    this.brakingAssist.apply(this.command);
    copySnapshotFast(this.curr, this.prev);
    const v = this.vehicle;
    v.step(this.dt * steps, this.command, this.track);
    this.resolveBarriers();
    this.stepCount += steps;
    this.time = this.stepCount * this.dt;
    this.updateTrackPosition();
    let off = 0;
    for (const w of v.wheels) if (w.surface.surface !== SurfaceId.Asphalt && w.surface.surface !== SurfaceId.Kerb) off++;
    this.offTrack = off === 4;
    this.timing.update(this.s, this.time, this.dt * steps, this.offTrack);
    this.writeSnapshot(this.curr);
    if (this.stepCount % this.telemetryEvery === 0) this.recordTelemetry();
    if (!Number.isFinite(v.x) || !Number.isFinite(v.vx) || !Number.isFinite(v.r)) {
      throw new Error(`Simulation diverged at t=${this.time.toFixed(3)}s`);
    }
  }

  /** Planar impulse response of the four body corners against the barrier lines. */
  resolveBarriers(): void {
    const v = this.vehicle, p = v.p;
    const off = this.track.def.barrierOffset;
    const hl = p.bodyLength / 2, hw = p.bodyWidth / 2;
    // No corner can be farther from the centreline than the car (as of the last step, plus this
    // step's travel) plus its half-diagonal. Clear of both barriers, skip the four projections.
    const reach = Math.hypot(hl, hw) + Math.hypot(v.vx, v.vy) * this.dt + 1;
    const pit = this.track.pit;
    const nearPit = pit !== null && this.lateral < 0 && pit.rel(this.s) > pit.def.entryS - 30 && pit.rel(this.s) < pit.def.exitS + 30;
    if (!nearPit && Math.abs(this.lateral) + reach < off) {
      for (let k = 0; k < 4; k++) this.track.copyHint(8, 10 + k);
      return;
    }
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    for (let k = 0; k < 4; k++) {
      const bx = k < 2 ? hl * 0.92 : -hl, by = k % 2 === 0 ? hw : -hw;
      const rx = c * bx - s * by, ry = s * bx + c * by;
      const pr = this.track.project(v.x + rx, v.y + ry, this.cornerProj, 10 + k);
      let pen = 0, nx = 0, ny = 0;
      if (pr.lateral > off) { pen = pr.lateral - off; nx = -pr.nx; ny = -pr.ny; }
      else if (pit !== null) {
        // Right-hand side with a pit lane: outer wall (garage fronts), and the pit wall between the
        // track and the fast lane. The side the car's centre is on decides which way the wall pushes.
        const d = pit.rel(pr.s), right = -pr.lateral, outer = pit.outerRight(d);
        if (right > outer) { pen = right - outer; nx = pr.nx; ny = pr.ny; }
        else if (pit.hasWall(d)) {
          const half = 0.4, wall = pit.def.wallRight;
          if (-this.lateral > wall) { if (right < wall + half) { pen = wall + half - right; nx = -pr.nx; ny = -pr.ny; } }
          else if (right > wall - half) { pen = right - (wall - half); nx = pr.nx; ny = pr.ny; }
        }
      }
      else if (pr.lateral < -off) { pen = -off - pr.lateral; nx = pr.nx; ny = pr.ny; }
      if (pen <= 0) continue;
      // World-frame velocity of the corner.
      let wvx = c * v.vx - s * v.vy, wvy = s * v.vx + c * v.vy;
      const cvx = wvx - v.r * ry, cvy = wvy + v.r * rx;
      const vn = cvx * nx + cvy * ny;
      v.x += nx * pen; v.y += ny * pen;
      if (vn >= 0) continue;
      this.wallHits++;
      const m = p.mass, I = p.inertiaYaw;
      const rn = rx * ny - ry * nx;
      const j = (-(1 + WALL_RESTITUTION) * vn) / (1 / m + (rn * rn) / I);
      const tx = -ny, ty = nx;
      const vt = cvx * tx + cvy * ty;
      const rt = rx * ty - ry * tx;
      let jt = -vt / (1 / m + (rt * rt) / I);
      const jtMax = WALL_FRICTION * j;
      jt = jt > jtMax ? jtMax : jt < -jtMax ? -jtMax : jt;
      wvx += (j * nx + jt * tx) / m;
      wvy += (j * ny + jt * ty) / m;
      v.r += (rn * j + rt * jt) / I;
      v.vx = c * wvx + s * wvy;
      v.vy = -s * wvx + c * wvy;
    }
  }

  writeSnapshot(out: VehicleSnapshot): void {
    const v = this.vehicle;
    out.x = v.x; out.y = v.y; out.yaw = v.yaw;
    out.heave = v.heave; out.pitch = v.pitch; out.roll = v.roll;
    out.speed = v.speed; out.vx = v.vx; out.steerInput = v.steerInput;
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i];
      out.wheelSteer[i] = w.steerAngle;
      out.wheelSpin[i] = w.spin;
      out.wheelTravel[i] = w.compression;
      out.wheelSlip[i] = w.forces.usage;
    }
  }

  private recordTelemetry(): void {
    const v = this.vehicle, t = this.telemetry, r = t.row;
    const D = 180 / Math.PI;
    let i = 0;
    r[i++] = this.time; r[i++] = v.x; r[i++] = v.y; r[i++] = v.yaw; r[i++] = this.s; r[i++] = this.lateral;
    r[i++] = v.speed * 3.6; r[i++] = v.vx; r[i++] = v.vy; r[i++] = v.engineOmega * RAD_PER_S_TO_RPM; r[i++] = v.gear;
    r[i++] = v.throttle; r[i++] = v.brake; r[i++] = v.steerInput; r[i++] = ((v.wheels[0].steerAngle + v.wheels[1].steerAngle) / 2) * D;
    r[i++] = v.r; r[i++] = v.sideslip * D; r[i++] = v.ax / 9.81; r[i++] = v.ay / 9.81;
    r[i++] = v.heave * 1000; r[i++] = v.pitch * D; r[i++] = v.roll * D;
    r[i++] = v.downforceFront; r[i++] = v.downforceRear; r[i++] = v.dragForce; r[i++] = v.tcFactor;
    r[i++] = this.timing.timing ? this.timing.currentLapTime : Number.NaN; r[i++] = this.timing.delta;
    const a = v.assists;
    r[i++] = ASSIST_CODE[a.abs]; r[i++] = ASSIST_CODE[a.tractionControl]; r[i++] = ASSIST_CODE[a.braking]; r[i++] = ASSIST_CODE[a.steering];
    r[i++] = a.autoShift ? 1 : 0; r[i++] = v.p.brakes.bias;
    r[i++] = this.driverInput.device; r[i++] = this.driverInput.keys;
    for (const w of v.wheels) {
      r[i++] = w.fz; r[i++] = w.fx; r[i++] = w.fy; r[i++] = w.slipRatio; r[i++] = w.slipAngle * D;
      r[i++] = w.omega; r[i++] = w.compression * 1000; r[i++] = w.forces.usage; r[i++] = w.surface.surface;
      r[i++] = w.temperature; r[i++] = w.wear;
    }
    t.commit();
  }
}

function copySnapshotFast(src: VehicleSnapshot, dst: VehicleSnapshot): void { copySnapshot(src, dst); }
