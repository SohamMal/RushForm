/**
 * Vehicle parameter schema (versioned JSON content). Units are SI unless the name says otherwise.
 * Parameter VALUES live in src/content/cars/*.json and are documented there as uncalibrated estimates.
 */
export interface TyreParams {
  /** Loaded rolling radius (m). */
  radius: number;
  /** Wheel + tyre + hub + brake disc rotational inertia (kg m^2). */
  inertia: number;
  /** Peak friction coefficient at nominal load on grip-1.0 asphalt. */
  mu: number;
  /** Longitudinal peak friction relative to lateral. */
  muXScale: number;
  /** Nominal load Fz0 (N) for load sensitivity and stiffness scaling. */
  nominalLoad: number;
  /** mu(Fz) = mu * (1 - loadSensitivity * (Fz/Fz0 - 1)), clamped. */
  loadSensitivity: number;
  /** Fully-sliding friction as a fraction of peak. */
  slideRatio: number;
  /** How quickly friction decays from peak to sliding, in units of the brush slip parameter. */
  slideDecay: number;
  /** Longitudinal slip stiffness per unit load: C_kappa = cKappa * Fz * (Fz/Fz0)^-stiffnessLoadExponent (1/unit slip). */
  cKappa: number;
  /** Cornering stiffness per unit load: C_alpha = cAlpha * Fz * (Fz/Fz0)^-stiffnessLoadExponent (1/rad). */
  cAlpha: number;
  stiffnessLoadExponent: number;
  /** Relaxation lengths (m) for transient slip. */
  relaxLong: number;
  relaxLat: number;
}

export interface AxleSuspensionParams {
  /** Wheel rate (N/m). */
  springRate: number;
  /** Wheel-rate damping (N s/m). */
  damperBump: number;
  damperRebound: number;
  /** Bump travel from static before the bump stop (m). */
  bumpTravel: number;
  /** Bump stop rate (N/m). */
  bumpStopRate: number;
  /** Anti-roll bar, as wheel rate per unit side-to-side displacement difference (N/m). */
  antiRollRate: number;
  /** Roll-centre height (m). */
  rollCentreHeight: number;
  /** Unsprung mass per wheel (kg). */
  unsprungMass: number;
}

export interface VehicleParams {
  schemaVersion: 1;
  id: string;
  name: string;
  notes?: string;
  /** Total mass including driver (kg). */
  mass: number;
  cgHeight: number;
  wheelbase: number;
  /** Static fraction of weight on the front axle. */
  weightFront: number;
  trackFront: number;
  trackRear: number;
  /** Bodywork footprint for collisions (m). */
  bodyLength: number;
  bodyWidth: number;
  /** Yaw inertia of the whole car; pitch/roll of the sprung mass (kg m^2). */
  inertiaYaw: number;
  inertiaPitch: number;
  inertiaRoll: number;
  suspensionFront: AxleSuspensionParams;
  suspensionRear: AxleSuspensionParams;
  /** Fraction of longitudinal load transfer reacted geometrically (no pitch). */
  antiDive: number;
  antiSquat: number;
  steering: {
    /** Road-wheel angle at full steering input (rad). */
    maxRoadWheelAngle: number;
    /** 0 = parallel steer, 1 = full Ackermann. */
    ackermann: number;
  };
  tyreFront: TyreParams;
  tyreRear: TyreParams;
  engine: {
    rpm: number[];
    /** Full-throttle torque (N m) at each rpm. */
    torque: number[];
    idleRpm: number;
    limiterRpm: number;
    /** Rotational inertia of engine + flywheel + clutch (kg m^2). */
    inertia: number;
    /** Closed-throttle friction/pumping torque: a + b * rpm (N m). */
    frictionTorqueBase: number;
    frictionTorquePerRpm: number;
  };
  gearbox: {
    /** Forward gear ratios, 1st first. */
    ratios: number[];
    reverseRatio: number;
    finalDrive: number;
    efficiency: number;
    upshiftTime: number;
    downshiftTime: number;
    /** Automatic-gearbox assist thresholds. */
    autoUpshiftRpm: number;
    autoDownshiftRpm: number;
  };
  clutch: {
    /** Torque capacity when fully engaged (N m). */
    maxTorque: number;
    /** Auto-clutch: capacity ramps from idleRpm to this rpm. */
    launchRpm: number;
    /** Below this driveline rpm the auto-clutch opens. */
    stallRpm: number;
  };
  differential: {
    preload: number;
    /** Locking torque per unit input torque under power / on overrun. */
    powerLock: number;
    coastLock: number;
    /** Viscous coupling gain (N m per rad/s of wheel speed difference). */
    viscousGain: number;
  };
  brakes: {
    /** Total brake torque at full pedal (N m), all four wheels. */
    maxTorque: number;
    /** Fraction of brake torque on the front axle. */
    bias: number;
  };
  aero: {
    airDensity: number;
    cdA: number;
    clA: number;
    /** Fraction of downforce on the front axle. */
    balanceFront: number;
  };
}

export function validateVehicleParams(raw: unknown): VehicleParams {
  const p = raw as VehicleParams;
  const fail = (m: string): never => { throw new Error(`Invalid vehicle params (${p?.id ?? '?'}): ${m}`); };
  if (!p || typeof p !== 'object') fail('not an object');
  if (p.schemaVersion !== 1) fail(`unsupported schemaVersion ${String(p.schemaVersion)}`);
  const pos = (v: number, name: string) => { if (!(Number.isFinite(v) && v > 0)) fail(`${name} must be > 0`); };
  pos(p.mass, 'mass'); pos(p.cgHeight, 'cgHeight'); pos(p.wheelbase, 'wheelbase');
  pos(p.trackFront, 'trackFront'); pos(p.trackRear, 'trackRear');
  pos(p.inertiaYaw, 'inertiaYaw'); pos(p.inertiaPitch, 'inertiaPitch'); pos(p.inertiaRoll, 'inertiaRoll');
  if (!(p.weightFront > 0.2 && p.weightFront < 0.8)) fail('weightFront');
  for (const [n, t] of [['tyreFront', p.tyreFront], ['tyreRear', p.tyreRear]] as const) {
    pos(t.radius, `${n}.radius`); pos(t.inertia, `${n}.inertia`); pos(t.mu, `${n}.mu`);
    pos(t.cKappa, `${n}.cKappa`); pos(t.cAlpha, `${n}.cAlpha`); pos(t.relaxLong, `${n}.relaxLong`); pos(t.relaxLat, `${n}.relaxLat`);
    if (!(t.slideRatio > 0 && t.slideRatio <= 1)) fail(`${n}.slideRatio`);
  }
  const e = p.engine;
  if (e.rpm.length !== e.torque.length || e.rpm.length < 2) fail('engine curve');
  if (!(e.limiterRpm > e.idleRpm)) fail('engine limiter');
  if (!p.gearbox.ratios.length) fail('gearbox ratios');
  for (let i = 1; i < p.gearbox.ratios.length; i++) if (!(p.gearbox.ratios[i] < p.gearbox.ratios[i - 1])) fail('gear ratios must decrease');
  if (!(p.brakes.bias > 0 && p.brakes.bias < 1)) fail('brake bias');
  if (!(p.aero.balanceFront >= 0 && p.aero.balanceFront <= 1)) fail('aero balance');
  return p;
}
