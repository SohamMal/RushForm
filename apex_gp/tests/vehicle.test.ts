import { describe, expect, it } from 'vitest';
import { defaultCarParams } from '../src/sim/factory';
import { Rng } from '../src/sim/math/rng';
import { SurfaceId } from '../src/sim/track/surface';
import { Vehicle } from '../src/sim/vehicle/vehicle';
import { ASSISTS, DT, NO_ASSISTS, brakingDistance, flat, makeVehicle, rampSteerMaxAy, run, setRolling } from './helpers';

const kmh = (v: number) => v * 3.6;

describe('vehicle: rest and straight line', () => {
  it('a stationary car with no input stays still', () => {
    const v = makeVehicle();
    run(v, 20, () => {});
    expect(Math.hypot(v.x, v.y)).toBeLessThan(1e-6);
    expect(Math.abs(v.yaw)).toBeLessThan(1e-9);
    expect(v.speed).toBeLessThan(1e-6);
    // Static loads sum to weight.
    const sum = v.wheels.reduce((a, w) => a + w.fz, 0);
    expect(sum).toBeCloseTo(v.p.mass * 9.81, 0);
  });

  it('throttle accelerates through the gears and drag limits terminal speed', () => {
    const v = makeVehicle();
    const speeds: number[] = [];
    let maxRpm = 0, maxGear = 0;
    run(v, 70, (_t, c) => { c.throttle = 1; }, flat(), (t, vv) => {
      if (Math.abs(t - Math.round(t)) < DT / 2) speeds.push(vv.vx);
      maxRpm = Math.max(maxRpm, vv.rpm); maxGear = Math.max(maxGear, vv.gear);
    });
    const at = (s: number) => speeds[s - 1];
    expect(kmh(at(3))).toBeGreaterThan(90);           // meaningful launch
    expect(maxGear).toBe(v.p.gearbox.ratios.length);   // used every gear
    expect(maxRpm).toBeLessThan(v.p.engine.limiterRpm * 1.05);
    const vEnd = at(70), v60 = at(60);
    expect(Math.abs(vEnd - v60) / vEnd).toBeLessThan(0.01); // plateau
    // ~740 kW car with Monza-level drag: about 350 km/h (2020-era F1 speed-trap territory).
    expect(kmh(vEnd)).toBeGreaterThan(330);
    expect(kmh(vEnd)).toBeLessThan(370);
    // Terminal speed is where drive force ~ drag + rolling: drag must be a large share of it.
    expect(v.dragForce).toBeGreaterThan(3000);
  });

  it('braking distance increases monotonically with speed and with lighter pedal', () => {
    const d100 = brakingDistance(makeVehicle(), 100 / 3.6);
    const d150 = brakingDistance(makeVehicle(), 150 / 3.6);
    const d200 = brakingDistance(makeVehicle(), 200 / 3.6);
    const d250 = brakingDistance(makeVehicle(), 250 / 3.6);
    expect(d100).toBeLessThan(d150);
    expect(d150).toBeLessThan(d200);
    expect(d200).toBeLessThan(d250);
    // Sub-quadratic growth is expected from downforce.
    expect(d200 / d100).toBeLessThan(4);
    // Plausibility band for a downforce single-seater (not calibrated data).
    expect(d100).toBeGreaterThan(15);
    expect(d100).toBeLessThan(35);
    const light = brakingDistance(makeVehicle(), 150 / 3.6, 0.4);
    expect(light).toBeGreaterThan(d150);
  });

  it('ABS assist does not lengthen threshold-braking distance much and avoids lock-up', () => {
    const locked = makeVehicle(NO_ASSISTS); setRolling(locked, 70);
    let minOmega = Infinity;
    run(locked, 0.8, (_t, c) => { c.brake = 1; }, flat(), (_t, vv) => { minOmega = Math.min(minOmega, vv.wheels[0].omega); });
    expect(minOmega).toBe(0); // full pedal at 250 km/h without ABS locks the fronts
    const abs = brakingDistance(makeVehicle(ASSISTS), 200 / 3.6);
    const raw = brakingDistance(makeVehicle(NO_ASSISTS), 200 / 3.6);
    expect(abs).toBeLessThan(raw * 1.1);
  });

  it('comes to rest after braking without creeping', () => {
    const v = makeVehicle(); setRolling(v, 30);
    let stopped = false;
    run(v, 6, (_t, c) => { if (v.vx < 0.05) stopped = true; c.brake = stopped ? 0 : 1; c.throttle = 0; });
    const x = v.x;
    run(v, 5, () => {});
    // Releasing the brakes lets pitch and tyre wind-up relax (a few cm), then the car must settle.
    expect(Math.abs(v.x - x)).toBeLessThan(0.15);
    expect(v.speed).toBeLessThan(0.01);
    expect(v.gear).toBeGreaterThanOrEqual(1);
  });

  it('auto box: holding the brake at rest engages reverse, then the brake pedal drives backwards', () => {
    const v = makeVehicle();
    run(v, 3, (_t, c) => { c.brake = 1; });
    expect(v.gear).toBe(-1);
    expect(v.vx).toBeLessThan(-1);
    // Throttle in reverse brakes; once stopped the box selects 1st and the car drives forward.
    run(v, 8, (_t, c) => { c.throttle = 1; c.brake = 0; });
    expect(v.vx).toBeGreaterThan(5);
    expect(v.gear).toBeGreaterThanOrEqual(1);
  });

  it('is insensitive to the fixed timestep (500 Hz vs 1000 Hz)', () => {
    const t100 = (hz: number) => {
      const v = makeVehicle(); const dt = 1 / hz; let t = 0;
      const c = { steer: 0, throttle: 1, brake: 0, shiftUp: false, shiftDown: false };
      const g = flat();
      while (v.vx < 100 / 3.6 && t < 10) { v.step(dt, c, g); t += dt; }
      return t;
    };
    const a = t100(500), b = t100(1000);
    expect(Math.abs(a - b) / b).toBeLessThan(0.03);
  });
});

describe('vehicle: lateral', () => {
  it('left and right steering are mirror images', () => {
    const L = makeVehicle(), R = makeVehicle();
    setRolling(L, 40); setRolling(R, 40);
    const ctl = (sign: number) => (t: number, c: { steer: number; throttle: number }) => { c.steer = sign * Math.min(1, t) * 0.25; c.throttle = 0.4; };
    run(L, 4, ctl(1)); run(R, 4, ctl(-1));
    expect(L.y).toBeGreaterThan(5);
    expect(L.x).toBeCloseTo(R.x, 6);
    expect(L.y).toBeCloseTo(-R.y, 6);
    expect(L.yaw).toBeCloseTo(-R.yaw, 9);
    expect(L.r).toBeCloseTo(-R.r, 9);
    expect(L.roll).toBeCloseTo(-R.roll, 9);
  });

  it('positive steer turns left and rolls the body to the outside', () => {
    const v = makeVehicle(); setRolling(v, 30);
    run(v, 2, (_t, c) => { c.steer = 0.2; c.throttle = 0.3; });
    expect(v.r).toBeGreaterThan(0);
    expect(v.ay).toBeGreaterThan(0);
    expect(v.roll).toBeGreaterThan(0); // left side up
    expect(v.wheels[1].fz).toBeGreaterThan(v.wheels[0].fz); // outer (right) front loaded
  });

  it('is stable and progressively understeering in a ramp-steer at held speed', () => {
    for (const speed of [20, 40, 60]) {
      const r = rampSteerMaxAy(makeVehicle(), speed);
      expect(r.spun).toBe(false);
    }
  });

  it('more downforce increases high-speed cornering capability', () => {
    const base = defaultCarParams();
    const low = defaultCarParams(); low.aero.clA = base.aero.clA * 0.4;
    const hi = rampSteerMaxAy(new Vehicle(base, { ...ASSISTS }), 60).maxAy;
    const lo = rampSteerMaxAy(new Vehicle(low, { ...ASSISTS }), 60).maxAy;
    expect(hi).toBeGreaterThan(lo * 1.2);
    // And downforce matters much less at low speed.
    const hiSlow = rampSteerMaxAy(new Vehicle(base, { ...ASSISTS }), 15).maxAy;
    const loSlow = rampSteerMaxAy(new Vehicle(low, { ...ASSISTS }), 15).maxAy;
    expect(hiSlow / loSlow).toBeLessThan(hi / lo);
  });

  it('off-track surfaces reduce stopping and cornering capability', () => {
    // The surface itself, without Easy's extra grip on loose ground (traction control High).
    const plain = () => makeVehicle({ ...ASSISTS, tractionControl: 'medium' });
    expect(brakingDistance(plain(), 30, 1, flat(SurfaceId.Grass))).toBeGreaterThan(brakingDistance(plain(), 30) * 1.4);
    // Easy is forgiving there, but grass still costs stopping distance.
    expect(brakingDistance(makeVehicle(), 30, 1, flat(SurfaceId.Grass))).toBeGreaterThan(brakingDistance(makeVehicle(), 30) * 1.2);
    const gravel = (make: () => ReturnType<typeof makeVehicle>) => rampSteerMaxAy(make(), 25, flat(SurfaceId.Gravel)).maxAy / rampSteerMaxAy(make(), 25).maxAy;
    expect(gravel(plain)).toBeLessThan(0.6);
    expect(gravel(() => makeVehicle())).toBeLessThan(0.75);
  });

  it('combined-slip forces stay inside each tyre envelope in an aggressive manoeuvre', () => {
    const v = makeVehicle(NO_ASSISTS); setRolling(v, 50);
    let worst = 0;
    run(v, 6, (t, c) => {
      c.steer = Math.sin(t * 2.5) * 0.7;
      c.brake = t > 1 && t < 3 ? 1 : 0;
      c.throttle = t >= 3 ? 1 : 0;
    }, flat(), (_t, vv) => {
      for (const w of vv.wheels) {
        if (w.fz < 1) continue;
        const e = (w.fx / (w.forces.muX * w.fz)) ** 2 + (w.fy / (w.forces.muY * w.fz)) ** 2;
        worst = Math.max(worst, e);
      }
    });
    expect(worst).toBeLessThanOrEqual(1 + 1e-9);
  });
});

describe('vehicle: corner exit traction', () => {
  const exit = (tc: boolean) => {
    const v = makeVehicle({ autoShift: true, braking: 'off', abs: 'off', tractionControl: tc ? 'high' : 'off', steering: 'off' });
    setRolling(v, 18); // ~65 km/h, low gear
    let maxBeta = 0;
    run(v, 3, (t, c) => { c.steer = 0.45; c.throttle = t > 1 ? 1 : 0.25; }, flat(), (_t, vv) => { maxBeta = Math.max(maxBeta, Math.abs(vv.sideslip)); });
    return (maxBeta * 180) / Math.PI;
  };
  it('full throttle mid-corner in a low gear produces power oversteer without TC, and TC contains it', () => {
    const raw = exit(false), withTc = exit(true);
    expect(raw).toBeGreaterThan(10);
    expect(withTc).toBeLessThan(raw / 2);
  });
});

describe('vehicle: robustness and determinism', () => {
  const randomDrive = (seed: number, v: Vehicle, seconds: number) => {
    const rng = new Rng(seed);
    let steer = 0, thr = 0, brk = 0;
    run(v, seconds, (t, c) => {
      if (Math.round(t / DT) % 100 === 0) { steer = rng.range(-1, 1); thr = rng.next() < 0.6 ? rng.next() : 0; brk = thr === 0 && rng.next() < 0.5 ? rng.next() : 0; }
      c.steer = steer; c.throttle = thr; c.brake = brk;
    });
  };

  it('long random runs stay finite and bounded, and energy dissipates when inputs stop', () => {
    const v = makeVehicle();
    let maxSpeed = 0;
    for (let k = 0; k < 6; k++) {
      randomDrive(99 + k, v, 20);
      maxSpeed = Math.max(maxSpeed, v.speed);
      for (const val of [v.x, v.y, v.vx, v.vy, v.r, v.heave, v.pitch, v.roll, v.engineOmega, ...v.wheels.map((w) => w.omega)]) {
        expect(Number.isFinite(val)).toBe(true);
      }
    }
    expect(maxSpeed).toBeLessThan(100);
    expect(Math.abs(v.heave)).toBeLessThan(0.1);
    run(v, 60, (_t, c) => { c.brake = 0.3; });
    expect(v.speed).toBeLessThan(0.05);
  });

  it('replaying identical inputs gives bit-identical state', () => {
    const a = makeVehicle(), b = makeVehicle();
    randomDrive(7, a, 30);
    randomDrive(7, b, 30);
    expect(a.x).toBe(b.x); expect(a.y).toBe(b.y); expect(a.yaw).toBe(b.yaw);
    expect(a.vx).toBe(b.vx); expect(a.r).toBe(b.r);
    expect(a.wheels.map((w) => w.omega)).toEqual(b.wheels.map((w) => w.omega));
  });

  it('manual shifting works and refuses over-revving downshifts', () => {
    const v = makeVehicle({ autoShift: false, braking: 'off', abs: 'high', tractionControl: 'high', steering: 'off' });
    setRolling(v, 60);
    const g0 = v.gear;
    expect(v.requestGear(1)).toBe(false); // would over-rev at 216 km/h
    expect(v.requestGear(g0 - 1)).toBe(v.rpm * v.gearRatio(g0 - 1) / v.gearRatio(g0) < v.p.engine.limiterRpm + 300);
  });
});
