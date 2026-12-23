import type { AssistLevel, Assists, DriverCommand } from '../commands';
import { clamp, G, RPM_TO_RAD_PER_S, Table1D } from '../math/scalar';
import { createSurfaceSample, isLoose, looseResistance, SurfaceId, type GroundQuery, type SurfaceSample } from '../track/surface';
import { NEUTRAL_SPEC, type CarSpec } from './carSpec';
import type { AxleSuspensionParams, TyreParams, VehicleParams } from './params';
import { brushStiffnessFraction, brushTyre, createTyreForces, type TyreForces } from './tyre';

export const FL = 0, FR = 1, RL = 2, RR = 3;

/**
 * Assist calibrations (driver aids, not physics). phi is the brush model's normalised combined
 * slip: about 0.7 gives ~97 % of peak force with margin, 1.0 is the friction peak.
 * TC:  slip = max driven slip ratio; phi = max driven-tyre usage; yawDeg = oversteer angle limit.
 * ABS: slip = max braking slip ratio; phi = combined-usage target while braking (lower keeps steering).
 *      Only the BRAKING share is limited: allowed phiX = max(minPhiX, sqrt(phi² − phiY²)). Cornering
 *      usage alone never releases the brakes, and at least minPhiX of braking is always allowed
 *      (the old rule cut brake torque to 10 % whenever the corner alone used phi, so the car
 *      could not brake while turning).
 */
const TC_LEVELS: Record<AssistLevel, { slip: number; phi: number; yawDeg: number } | null> = {
  off: null,
  low: { slip: 0.14, phi: 99, yawDeg: 99 },
  medium: { slip: 0.11, phi: 0.85, yawDeg: 99 },
  high: { slip: 0.09, phi: 0.75, yawDeg: 4 },
};
const ABS_LEVELS: Record<AssistLevel, { slip: number; phi: number; minPhiX: number } | null> = {
  off: null,
  low: { slip: 0.18, phi: 99, minPhiX: 99 },
  medium: { slip: 0.13, phi: 1.0, minPhiX: 0.5 },
  high: { slip: 0.1, phi: 0.8, minPhiX: 0.4 },
};

/**
 * Forgiveness for beginners, TC High (Easy) only: more grip on loose ground, and above
 * LOOSE_TC_SPEED (m/s) the usage and stability cuts work there too. Below it they stay off, so a
 * stopped car can still drive out.
 */
const EASY_LOOSE_GRIP: Partial<Record<SurfaceId, number>> = { [SurfaceId.Grass]: 0.75, [SurfaceId.Gravel]: 0.65 };
const LOOSE_TC_SPEED = 8;

/** Below this contact speed (m/s) extra slip damping fades in to settle the tyre springs. */
const LOW_SPEED_DAMPING_V = 3;
const TAU_LONG = 0.008;
const TAU_LAT = 0.02;
/** Tyre deflection is clamped at this normalised slip so states cannot wind up while sliding. */
const PHI_MAX = 4;
/** Clamp on the finite-difference road velocity fed to dampers (m/s). */
const MAX_ROAD_VEL = 1.5;

export class Wheel {
  readonly index: number;
  readonly isFront: boolean;
  readonly isLeft: boolean;
  /** Contact point position in body frame (m). */
  readonly bx: number;
  readonly by: number;
  readonly tyre: TyreParams;
  readonly susp: AxleSuspensionParams;
  /** Spring force at static ride height (N). */
  readonly staticSpringForce: number;
  readonly surface: SurfaceSample = createSurfaceSample();
  readonly forces: TyreForces = createTyreForces();

  steerAngle = 0;
  /** Wheel angular speed (rad/s), positive = rolling forward. */
  omega = 0;
  /** Accumulated rotation angle for rendering (rad). */
  spin = 0;
  /** Tyre carcass deflections (m) for transient slip; kappa' = defX/relaxLong, tan(alpha') = defY/relaxLat. */
  defX = 0;
  defY = 0;
  fz = 0;
  /** Tyre-frame forces (N): fx along the wheel heading, fy to the wheel's left. */
  fx = 0;
  fy = 0;
  /** Body-frame forces (N). */
  fxBody = 0;
  fyBody = 0;
  slipRatio = 0;
  slipAngle = 0;
  vLong = 0;
  vLat = 0;
  /** Suspension compression from static (m, + = compressed) and its rate. */
  compression = 0;
  compressionVel = 0;
  suspForce = 0;
  prevRoadHeight = 0;
  driveTorque = 0;
  brakeTorque = 0;
  absFactor = 1;
  /** Not modelled until M5. Published as NaN so nobody mistakes a placeholder for data. */
  temperature = Number.NaN;
  wear = Number.NaN;

  constructor(index: number, bx: number, by: number, tyre: TyreParams, susp: AxleSuspensionParams, staticSpringForce: number) {
    this.index = index;
    this.isFront = index < 2;
    this.isLeft = index === FL || index === RL;
    this.bx = bx; this.by = by;
    this.tyre = tyre; this.susp = susp;
    this.staticSpringForce = staticSpringForce;
  }
}

/**
 * Four-wheel vehicle, fixed-step. See docs/VEHICLE_MODEL.md for equations and simplifications.
 * Physics frames: world +X east, +Y north, +Z up; body +X forward, +Y left, +Z up.
 */
export class Vehicle {
  slickGrip = 1;
  /** Team car performance (career mode); NEUTRAL_SPEC leaves every number unchanged. */
  carSpec: CarSpec = NEUTRAL_SPEC;
  readonly p: VehicleParams;
  readonly assists: Assists;
  readonly wheels: Wheel[];
  /** CG to front / rear axle (m). */
  readonly a: number;
  readonly b: number;
  readonly sprungMass: number;
  private readonly torqueCurve: Table1D;
  private readonly hrcAvg: number;

  // Planar state (world position/yaw, body-frame velocities).
  x = 0; y = 0; yaw = 0;
  vx = 0; vy = 0; r = 0;
  // Sprung body: heave (m, + up), pitch (rad, + nose down), roll (rad, + left side up).
  heave = 0; heaveV = 0;
  pitch = 0; pitchV = 0;
  roll = 0; rollV = 0;
  // Powertrain.
  engineOmega = 0;
  gear = 1;
  pendingGear = 1;
  shiftTimer = 0;
  clutchLocked = false;
  engineTorque = 0;
  clutchTorque = 0;
  tcFactor = 1;
  private reverseTimer = 0;
  private prevShiftUp = false;
  private prevShiftDown = false;
  // Applied inputs (after assist mapping).
  steerInput = 0;
  throttle = 0;
  brake = 0;
  // Derived outputs.
  ax = 0; ay = 0;
  dragForce = 0;
  downforceFront = 0;
  downforceRear = 0;
  time = 0;
  private sumFxPrev = 0;
  private fyFrontPrev = 0;
  private fyRearPrev = 0;

  constructor(p: VehicleParams, assists: Assists) {
    this.p = p;
    this.assists = assists;
    this.a = p.wheelbase * (1 - p.weightFront);
    this.b = p.wheelbase * p.weightFront;
    const sf = p.suspensionFront, sr = p.suspensionRear;
    this.sprungMass = p.mass - 2 * sf.unsprungMass - 2 * sr.unsprungMass;
    // Sprung CG assumed to coincide with the total CG in x: static spring forces balance the sprung body exactly.
    const springF = (this.sprungMass * G * this.b) / p.wheelbase / 2;
    const springR = (this.sprungMass * G * this.a) / p.wheelbase / 2;
    this.wheels = [
      new Wheel(FL, this.a, p.trackFront / 2, p.tyreFront, sf, springF),
      new Wheel(FR, this.a, -p.trackFront / 2, p.tyreFront, sf, springF),
      new Wheel(RL, -this.b, p.trackRear / 2, p.tyreRear, sr, springR),
      new Wheel(RR, -this.b, -p.trackRear / 2, p.tyreRear, sr, springR),
    ];
    this.torqueCurve = new Table1D(p.engine.rpm, p.engine.torque);
    this.hrcAvg = sf.rollCentreHeight * p.weightFront + sr.rollCentreHeight * (1 - p.weightFront);
    this.reset(0, 0, 0);
  }

  reset(x: number, y: number, yaw: number): void {
    this.x = x; this.y = y; this.yaw = yaw;
    this.vx = 0; this.vy = 0; this.r = 0;
    this.heave = 0; this.heaveV = 0; this.pitch = 0; this.pitchV = 0; this.roll = 0; this.rollV = 0;
    this.engineOmega = this.p.engine.idleRpm * RPM_TO_RAD_PER_S;
    this.gear = 1; this.pendingGear = 1; this.shiftTimer = 0; this.clutchLocked = false;
    this.engineTorque = 0; this.clutchTorque = 0; this.tcFactor = 1; this.reverseTimer = 0;
    this.prevShiftUp = false; this.prevShiftDown = false;
    this.steerInput = 0; this.throttle = 0; this.brake = 0;
    this.ax = 0; this.ay = 0; this.dragForce = 0; this.downforceFront = 0; this.downforceRear = 0;
    this.sumFxPrev = 0; this.fyFrontPrev = 0; this.fyRearPrev = 0;
    for (const w of this.wheels) {
      w.steerAngle = 0; w.omega = 0; w.spin = 0; w.defX = 0; w.defY = 0;
      w.fz = w.staticSpringForce + w.susp.unsprungMass * G;
      w.fx = 0; w.fy = 0; w.fxBody = 0; w.fyBody = 0; w.slipRatio = 0; w.slipAngle = 0;
      w.vLong = 0; w.vLat = 0; w.compression = 0; w.compressionVel = 0; w.suspForce = w.staticSpringForce;
      w.prevRoadHeight = 0; w.driveTorque = 0; w.brakeTorque = 0; w.absFactor = 1;
    }
  }

  /** Overall ratio engine:wheel for a gear (negative for reverse, 0 for neutral). */
  gearRatio(gear: number): number {
    const gb = this.p.gearbox;
    if (gear > 0) return gb.ratios[gear - 1] * gb.finalDrive;
    if (gear < 0) return -gb.reverseRatio * gb.finalDrive;
    return 0;
  }

  get speed(): number { return Math.hypot(this.vx, this.vy); }
  get rpm(): number { return this.engineOmega / RPM_TO_RAD_PER_S; }
  get sideslip(): number { return this.speed > 1 ? Math.atan2(this.vy, Math.abs(this.vx)) : 0; }

  /** Ask for a gear change. Refuses over-revving downshifts and reverse while moving. */
  requestGear(target: number): boolean {
    const gb = this.p.gearbox;
    if (this.shiftTimer > 0 || target === this.gear) return false;
    if (target > gb.ratios.length || target < -1) return false;
    if (target === -1 && this.vx > 1) return false;
    if (target > 0 && this.vx < -1) return false;
    if (target > 0) {
      const rearOmega = (this.wheels[RL].omega + this.wheels[RR].omega) / 2;
      const rpmAfter = (rearOmega * this.gearRatio(target)) / RPM_TO_RAD_PER_S;
      if (rpmAfter > this.p.engine.limiterRpm + 300) return false;
    }
    this.pendingGear = target;
    this.shiftTimer = target > this.gear && this.gear >= 1 ? gb.upshiftTime : gb.downshiftTime;
    return true;
  }

  private engineTorqueAt(omega: number, throttle: number): number {
    const e = this.p.engine;
    const rpm = omega / RPM_TO_RAD_PER_S;
    const thr = rpm >= e.limiterRpm ? 0 : throttle; // rev limiter: fuel cut
    const full = this.torqueCurve.eval(rpm) * this.carSpec.power;
    const friction = e.frictionTorqueBase + e.frictionTorquePerRpm * rpm;
    let t = thr * full - (1 - thr) * friction;
    // Traction control trims only positive (driving) torque, like an ignition/torque cut. It never
    // turns into engine braking, which would itself provoke lift-off oversteer.
    if (t > 0) t *= this.tcFactor;
    // Idle governor keeps the engine alive when the clutch is open.
    const idle = e.idleRpm * RPM_TO_RAD_PER_S;
    if (omega < idle) t += clamp((idle - omega) * 2, 0, 120);
    return t;
  }

  /**
   * Traction control assist.
   *  low:    driven-wheel slip ratio only (classic wheelspin TC);
   *  medium: also the driven tyres' combined-slip usage phi (wheelspin + slip angle), because a tyre
   *          that is already near its lateral limit spins and lets go with very little slip ratio;
   *  high:   medium with tighter targets plus a stability term that cuts torque when the rear steps out.
   */
  private updateTractionControl(dt: number): void {
    const cfg = TC_LEVELS[this.assists.tractionControl];
    if (!cfg || this.gear === 0) { this.tcFactor = 1; return; }
    const W = this.wheels, dir = this.gear > 0 ? 1 : -1;
    let target = 1;
    const stability = cfg.yawDeg < 90;
    for (let i = RL; i <= RR; i++) { // driven wheels; index loop avoids a per-step allocation
      const w = W[i];
      const slip = dir * w.slipRatio;
      target = Math.min(target, 1 - (slip - cfg.slip) * 14);
      // Only judge combined usage while the tyre is actually being driven, and only on firm ground:
      // on grass or gravel the tyre lives near its (low) limit, and cutting power there leaves the
      // car unable to drive out (TC High held 5-12 % torque at full throttle in the 2026-12-04 drive).
      if (cfg.phi < 9 && slip > 0.02 && (!isLoose(w.surface.surface) || (stability && this.speed > LOOSE_TC_SPEED))) target = Math.min(target, 1 - (w.forces.phi - cfg.phi) * 4);
    }
    if (stability && this.speed > LOOSE_TC_SPEED && Math.abs(this.r) > 0.05) {
      // Oversteer angle: rear sliding to the outside of the turn the car is rotating into.
      const over = (-this.sideslip * Math.sign(this.r) * 180) / Math.PI;
      target = Math.min(target, 1 - (over - cfg.yawDeg) / 4);
    }
    target = clamp(target, 0.05, 1);
    this.tcFactor += (target - this.tcFactor) * Math.min(1, (target < this.tcFactor ? 40 : 5) * dt);
  }

  step(dt: number, cmd: DriverCommand, ground: GroundQuery): void {
    const p = this.p, W = this.wheels;
    this.time += dt;

    // ---------------------------------------------------------------- 1. Controls and gear selection
    let thr = clamp(cmd.throttle, 0, 1), brk = clamp(cmd.brake, 0, 1);
    const steerIn = clamp(cmd.steer, -1, 1);
    const up = cmd.shiftUp && !this.prevShiftUp, down = cmd.shiftDown && !this.prevShiftDown;
    this.prevShiftUp = cmd.shiftUp; this.prevShiftDown = cmd.shiftDown;
    if (up) this.requestGear(this.gear === -1 ? 0 : this.gear + 1);
    if (down) this.requestGear(this.gear === 0 ? -1 : this.gear - 1);

    if (this.shiftTimer > 0) {
      this.shiftTimer -= dt;
      if (this.shiftTimer <= 0) {
        this.shiftTimer = 0;
        this.gear = this.pendingGear;
        // Seamless-shift approximation: the engine is rev-matched to the new gear.
        const wIn = ((W[RL].omega + W[RR].omega) / 2) * this.gearRatio(this.gear);
        if (this.gear !== 0 && wIn > p.clutch.stallRpm * RPM_TO_RAD_PER_S) {
          this.engineOmega = Math.max(wIn, p.engine.idleRpm * RPM_TO_RAD_PER_S);
          this.clutchLocked = true;
        } else {
          this.clutchLocked = false;
        }
      }
    }

    if (this.assists.autoShift) {
      if (this.gear === 0 && this.shiftTimer === 0) this.requestGear(1);
      if (this.gear >= 1) {
        if (Math.abs(this.vx) < 0.6 && brk > 0.3 && thr < 0.05) {
          this.reverseTimer += dt;
          if (this.reverseTimer > 0.5) { this.requestGear(-1); this.reverseTimer = 0; }
        } else this.reverseTimer = 0;
        if (this.shiftTimer === 0 && this.clutchLocked) {
          const rpm = this.rpm;
          if (rpm > p.gearbox.autoUpshiftRpm && this.gear < p.gearbox.ratios.length) this.requestGear(this.gear + 1);
          else if (this.gear > 1 && rpm < p.gearbox.autoDownshiftRpm) {
            const after = (rpm * this.gearRatio(this.gear - 1)) / this.gearRatio(this.gear);
            if (after < p.gearbox.autoUpshiftRpm - 900) this.requestGear(this.gear - 1);
          }
        }
      } else if (this.gear === -1) {
        if (Math.abs(this.vx) < 0.6 && thr > 0.3 && brk < 0.05) {
          this.reverseTimer += dt;
          if (this.reverseTimer > 0.3) { this.requestGear(1); this.reverseTimer = 0; }
        } else this.reverseTimer = 0;
        // In reverse with the auto box, the brake pedal drives and the throttle brakes (arcade convention).
        const t = thr; thr = brk; brk = t;
      }
    }
    this.steerInput = steerIn; this.throttle = thr; this.brake = brk;

    // Steering geometry with partial Ackermann.
    const delta = steerIn * p.steering.maxRoadWheelAngle;
    if (Math.abs(delta) > 1e-6) {
      const L = p.wheelbase, R = L / Math.tan(delta), ht = p.trackFront / 2;
      const dl = Math.atan(L / (R - ht)), dr = Math.atan(L / (R + ht));
      W[FL].steerAngle = delta + p.steering.ackermann * (dl - delta);
      W[FR].steerAngle = delta + p.steering.ackermann * (dr - delta);
    } else {
      W[FL].steerAngle = 0; W[FR].steerAngle = 0;
    }

    // ---------------------------------------------------------------- 2. Surface under each contact patch
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    for (const w of W) {
      ground.sample(this.x + cy * w.bx - sy * w.by, this.y + sy * w.bx + cy * w.by, w.index, w.surface);
    }

    // ---------------------------------------------------------------- 3. Suspension, aero and normal loads
    const v = this.vx;
    const q = 0.5 * p.aero.airDensity * v * v;
    const downforce = q * p.aero.clA * this.carSpec.downforce;
    this.downforceFront = downforce * p.aero.balanceFront;
    this.downforceRear = downforce - this.downforceFront;
    this.dragForce = q * p.aero.cdA * this.carSpec.drag;

    for (const w of W) {
      const s = w.susp;
      const road = w.surface.height;
      let roadVel = (road - w.prevRoadHeight) / dt;
      roadVel = clamp(roadVel, -MAX_ROAD_VEL, MAX_ROAD_VEL);
      w.prevRoadHeight = road;
      const bodyDz = this.heave - w.bx * this.pitch + w.by * this.roll;
      const bodyDzV = this.heaveV - w.bx * this.pitchV + w.by * this.rollV;
      w.compression = road - bodyDz;
      w.compressionVel = roadVel - bodyDzV;
      let f = w.staticSpringForce + s.springRate * w.compression;
      if (w.compression > s.bumpTravel) f += s.bumpStopRate * (w.compression - s.bumpTravel);
      f += (w.compressionVel > 0 ? s.damperBump : s.damperRebound) * w.compressionVel;
      w.suspForce = f;
    }
    // Anti-roll bars: extra force on the more-compressed side.
    const arbF = p.suspensionFront.antiRollRate * (W[FL].compression - W[FR].compression);
    W[FL].suspForce += arbF; W[FR].suspForce -= arbF;
    const arbR = p.suspensionRear.antiRollRate * (W[RL].compression - W[RR].compression);
    W[RL].suspForce += arbR; W[RR].suspForce -= arbR;

    // Geometric (non-elastic) load transfer through suspension links, from last step's tyre forces.
    const sumFxPrev = this.sumFxPrev;
    const anti = sumFxPrev >= 0 ? p.antiSquat : p.antiDive;
    const geoLong = (anti * p.cgHeight * sumFxPrev) / p.wheelbase / 2; // per wheel, + to rear
    const geoLatF = (this.fyFrontPrev * p.suspensionFront.rollCentreHeight) / p.trackFront; // + to right wheel
    const geoLatR = (this.fyRearPrev * p.suspensionRear.rollCentreHeight) / p.trackRear;

    let sumSusp = 0, mPitch = 0, mRoll = 0;
    for (const w of W) {
      if (w.suspForce < 0) w.suspForce = 0; // spring cannot pull: wheel unloaded
      sumSusp += w.suspForce;
      mPitch -= w.bx * w.suspForce;
      mRoll += w.by * w.suspForce;
      let fz = w.suspForce + w.susp.unsprungMass * G;
      fz += w.isFront ? -geoLong : geoLong;
      const geoLat = w.isFront ? geoLatF : geoLatR;
      fz += w.isLeft ? -geoLat : geoLat;
      w.fz = fz > 0 ? fz : 0;
    }

    // ---------------------------------------------------------------- 4. Tyre forces (transient brush model)
    let sumFx = 0, sumFy = 0, mz = 0, fyFront = 0, fyRear = 0;
    for (const w of W) {
      const t = w.tyre;
      const c = Math.cos(w.steerAngle), s = Math.sin(w.steerAngle);
      const vxw = this.vx - this.r * w.by;
      const vyw = this.vy + this.r * w.bx;
      const vl = vxw * c + vyw * s;
      const vt = -vxw * s + vyw * c;
      w.vLong = vl; w.vLat = vt;
      const fade = Math.max(0, 1 - Math.abs(vl) / LOW_SPEED_DAMPING_V);
      const slipVx = w.omega * t.radius - vl;
      const kappa = w.defX / t.relaxLong + (fade * TAU_LONG * slipVx) / t.relaxLong;
      const tanA = w.defY / t.relaxLat + (fade * TAU_LAT * -vt) / t.relaxLat;
      const grip = (this.assists.tractionControl === 'high' && EASY_LOOSE_GRIP[w.surface.surface]) || w.surface.grip;
      brushTyre(t, w.fz, kappa, tanA, grip * this.slickGrip * this.carSpec.grip, w.forces);
      w.fx = w.forces.fx; w.fy = w.forces.fy;
      w.fxBody = w.fx * c - w.fy * s;
      w.fyBody = w.fx * s + w.fy * c;
      sumFx += w.fxBody; sumFy += w.fyBody;
      mz += w.bx * w.fyBody - w.by * w.fxBody;
      if (w.isFront) fyFront += w.fyBody; else fyRear += w.fyBody;
      w.slipRatio = w.defX / t.relaxLong;
      w.slipAngle = Math.atan(w.defY / t.relaxLat);
    }

    // ---------------------------------------------------------------- 5. Engine, clutch, gearbox, differential
    const e = p.engine;
    const idleW = e.idleRpm * RPM_TO_RAD_PER_S;
    const ratio = this.gearRatio(this.gear);
    const shifting = this.shiftTimer > 0;
    const wInBefore = ((W[RL].omega + W[RR].omega) / 2) * ratio;

    // Traction control (assist): limits POSITIVE engine torque (never adds engine braking).
    this.updateTractionControl(dt);
    const thrEff = shifting ? 0 : thr;

    let transmitted = 0; // clutch output torque (engine side, N m)
    if (this.gear === 0 || shifting) {
      this.clutchLocked = false;
      this.engineTorque = this.engineTorqueAt(this.engineOmega, thrEff);
      this.engineOmega += (this.engineTorque / e.inertia) * dt;
    } else if (this.clutchLocked) {
      this.engineOmega = wInBefore;
      this.engineTorque = this.engineTorqueAt(this.engineOmega, thrEff);
      transmitted = clamp(this.engineTorque, -p.clutch.maxTorque, p.clutch.maxTorque);
      if (wInBefore < p.clutch.stallRpm * RPM_TO_RAD_PER_S) this.clutchLocked = false;
    } else {
      // Automatic clutch: capacity rises with engine speed between idle and launch rpm.
      const launchW = p.clutch.launchRpm * RPM_TO_RAD_PER_S;
      const cap = p.clutch.maxTorque * clamp((this.engineOmega - idleW) / (launchW - idleW), 0, 1);
      transmitted = cap * Math.tanh((this.engineOmega - wInBefore) / 5);
      this.engineTorque = this.engineTorqueAt(this.engineOmega, thrEff);
      this.engineOmega += ((this.engineTorque - transmitted) / e.inertia) * dt;
      if (wInBefore > p.clutch.stallRpm * RPM_TO_RAD_PER_S * 1.2 && Math.abs(this.engineOmega - wInBefore) < 15) {
        this.clutchLocked = true;
      }
    }
    const maxW = e.limiterRpm * RPM_TO_RAD_PER_S * 1.15;
    this.engineOmega = clamp(this.engineOmega, 0, maxW);
    this.clutchTorque = transmitted;

    const tIn = transmitted * ratio * p.gearbox.efficiency; // total torque into the differential (wheel side)
    const d = p.differential;
    const dOmega = W[RL].omega - W[RR].omega;
    const drivingForward = tIn * (ratio >= 0 ? 1 : -1) >= 0;
    const lockLimit = d.preload + (drivingForward ? d.powerLock : d.coastLock) * Math.abs(tIn);
    const tTransfer = clamp(d.viscousGain * dOmega, -lockLimit, lockLimit);
    W[RL].driveTorque = tIn / 2 - tTransfer / 2;
    W[RR].driveTorque = tIn / 2 + tTransfer / 2;
    W[FL].driveTorque = 0; W[FR].driveTorque = 0;

    // ---------------------------------------------------------------- 6. Brakes (+ ABS assist)
    const bTotal = brk * p.brakes.maxTorque;
    const absCfg = ABS_LEVELS[this.assists.abs];
    for (const w of W) {
      const share = w.isFront ? p.brakes.bias / 2 : (1 - p.brakes.bias) / 2;
      if (absCfg && Math.abs(this.vx) > 2 && brk > 0) {
        // Braking slip (positive = wheel slower than road) and combined-slip usage of this tyre.
        const slip = this.vx > 0 ? -w.slipRatio : w.slipRatio;
        const f = w.forces;
        const allowX = Math.max(absCfg.minPhiX, Math.sqrt(Math.max(0, absCfg.phi * absCfg.phi - f.phiY * f.phiY)));
        const excess = Math.max((slip - absCfg.slip) / 0.04, slip > 0.02 ? (Math.abs(f.phiX) - allowX) / 0.15 : 0);
        if (excess > 0) w.absFactor = Math.max(0.1, w.absFactor - 30 * dt * Math.min(1, excess));
        else w.absFactor = Math.min(1, w.absFactor + 6 * dt);
      } else w.absFactor = 1;
      w.brakeTorque = bTotal * share * w.absFactor;
    }

    // ---------------------------------------------------------------- 7. Wheel spin (implicitly linearised tyre feedback)
    const engineInertiaPerRear = this.clutchLocked && !shifting ? (e.inertia * ratio * ratio) / 2 : 0;
    for (const w of W) {
      const t = w.tyre, R = t.radius;
      const inertia = t.inertia + (w.isFront ? 0 : engineInertiaPerRear);
      const rr = isLoose(w.surface.surface) ? looseResistance(w.surface.rollingResistance, this.speed) : w.surface.rollingResistance;
      const rollRes = -rr * w.fz * R * Math.tanh((w.omega * R) / 0.5);
      const tNet = w.driveTorque - R * w.fx + rollRes;
      const fade = Math.max(0, 1 - Math.abs(w.vLong) / LOW_SPEED_DAMPING_V);
      const kx = w.forces.cKappa / t.relaxLong;
      const cx = (fade * TAU_LONG * w.forces.cKappa) / t.relaxLong;
      const dFdw = R * (kx * dt + cx) * brushStiffnessFraction(w.forces.phi);
      const iEff = inertia + dt * R * dFdw;
      const wFree = w.omega + (tNet * dt) / iEff;
      const dB = (w.brakeTorque * dt) / iEff;
      w.omega = Math.abs(wFree) <= dB ? 0 : wFree - Math.sign(wFree) * dB;
    }
    if (this.clutchLocked && !shifting) this.engineOmega = ((W[RL].omega + W[RR].omega) / 2) * ratio;

    // ---------------------------------------------------------------- 8. Chassis integration (semi-implicit Euler)
    const m = p.mass;
    const drag = -Math.sign(this.vx) * this.dragForce;
    this.ax = (sumFx + drag) / m;
    this.ay = sumFy / m;
    this.vx += (this.ax + this.r * this.vy) * dt;
    this.vy += (this.ay - this.r * this.vx) * dt;
    this.r += (mz / p.inertiaYaw) * dt;
    this.yaw += this.r * dt;
    const c2 = Math.cos(this.yaw), s2 = Math.sin(this.yaw);
    this.x += (c2 * this.vx - s2 * this.vy) * dt;
    this.y += (s2 * this.vx + c2 * this.vy) * dt;

    const ms = this.sprungMass, sprungShare = ms / m;
    const heaveAcc = (sumSusp - ms * G - downforce) / ms;
    const pitchMoment = mPitch + this.a * this.downforceFront - this.b * this.downforceRear
      - (1 - anti) * p.cgHeight * sumFx * sprungShare;
    const rollMoment = mRoll + (p.cgHeight - this.hrcAvg) * sumFy * sprungShare;
    this.heaveV += heaveAcc * dt; this.heave += this.heaveV * dt;
    this.pitchV += (pitchMoment / p.inertiaPitch) * dt; this.pitch += this.pitchV * dt;
    this.rollV += (rollMoment / p.inertiaRoll) * dt; this.roll += this.rollV * dt;

    this.sumFxPrev = sumFx; this.fyFrontPrev = fyFront; this.fyRearPrev = fyRear;

    // ---------------------------------------------------------------- 9. Tyre deflection (relaxation) update
    for (const w of W) {
      const t = w.tyre;
      const absV = Math.abs(w.vLong);
      const slipVx = w.omega * t.radius - w.vLong;
      const lx = (absV * dt) / t.relaxLong;
      const ex = Math.exp(-lx);
      w.defX = w.defX * ex + slipVx * (lx < 1e-6 ? dt : ((1 - ex) * t.relaxLong) / absV);
      const ly = (absV * dt) / t.relaxLat;
      const ey = Math.exp(-ly);
      w.defY = w.defY * ey - w.vLat * (ly < 1e-6 ? dt : ((1 - ey) * t.relaxLat) / absV);
      // Clamp wind-up while sliding (or airborne).
      if (w.fz > 1 && w.forces.muX > 0) {
        const px = ((w.defX / t.relaxLong) * w.forces.cKappa) / (3 * w.forces.muX * w.fz);
        const py = ((w.defY / t.relaxLat) * w.forces.cAlpha) / (3 * w.forces.muY * w.fz);
        const ph = Math.sqrt(px * px + py * py);
        if (ph > PHI_MAX) { const k = PHI_MAX / ph; w.defX *= k; w.defY *= k; }
      } else {
        w.defX *= 0.9; w.defY *= 0.9;
      }
      w.spin = (w.spin + w.omega * dt) % (2 * Math.PI);
    }
  }
}
