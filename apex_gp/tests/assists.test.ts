import { describe, expect, it } from 'vitest';
import fixture from './fixtures/player-lap-2026-11-30.json';
import {
  assistPreset, createCommand, matchPreset, sanitizeAssists, type AssistLevel, type Assists,
} from '../src/sim/commands';
import { createTestSimulation, defaultCarParams } from '../src/sim/factory';
import type { VehicleParams } from '../src/sim/vehicle/params';
import { restoreFromRow, type TelemetryRow } from '../tools/telemetryState';
import { ASSISTS, makeVehicle, run, setRolling } from './helpers';

/**
 * Regression tests built from a real player lap (tests/fixtures). Each window restores the
 * recorded car state, then replays the recorded inputs open-loop. The replay reproduced the
 * recorded slides to within 0.3 deg with the assists of that build, so these are the player's
 * actual incidents, not synthetic ones.
 */
type WindowName = keyof typeof fixture.windows;
function windowRows(name: WindowName): TelemetryRow[] {
  const cols = fixture.columns;
  return fixture.windows[name].map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i] ?? NaN])));
}

/**
 * Tyre, aero and brake values of the car the fixture lap was recorded on (before the 2026-12-04
 * grip calibration). The overspeed incident is only an overspeed for that car; the current car
 * makes the same corner at the recorded speed without help.
 */
function recordedCar(): VehicleParams {
  const p = defaultCarParams();
  Object.assign(p.tyreFront, { mu: 1.70, nominalLoad: 2000, loadSensitivity: 0.12, cAlpha: 30 });
  Object.assign(p.tyreRear, { mu: 1.78, nominalLoad: 2400, loadSensitivity: 0.12, cAlpha: 40 });
  Object.assign(p.aero, { cdA: 1.05, clA: 3.2, balanceFront: 0.42 });
  Object.assign(p.brakes, { maxTorque: 9700 });
  return p;
}

function replay(name: WindowName, assists: Assists, brakeKey = false, params?: VehicleParams) {
  const rows = windowRows(name);
  const sim = createTestSimulation({ ...assists }, {}, params);
  restoreFromRow(sim, rows[1], rows[0]);
  const c = createCommand();
  let maxBeta = 0, widest = 0; // widest = furthest to the RIGHT (outside of left-hand T1), metres
  for (let i = 1; i < rows.length - 1; i++) {
    const n = rows[i + 1];
    c.steer = n.steer; c.throttle = n.throttle;
    // brakeKey: the player was holding the key; the logged pedal had been capped by an old limiter.
    c.brake = brakeKey ? (n.brake > 0.05 ? 1 : 0) : n.brake;
    for (let j = 0; j < sim.hz / 100; j++) sim.step(c);
    maxBeta = Math.max(maxBeta, (Math.abs(sim.vehicle.sideslip) * 180) / Math.PI);
    widest = Math.max(widest, -sim.lateral);
  }
  return { maxBeta, widest, sim };
}

const with_ = (o: Partial<Assists>): Assists => ({ autoShift: true, braking: 'off', abs: 'low', tractionControl: 'off', steering: 'off', ...o });
const SPINS: WindowName[] = ['spin_96s', 'spin_132s', 'spin_220s'];

describe('traction control levels on the player\'s full-throttle spins', () => {
  for (const name of SPINS) {
    it(`${name}: no TC spins; medium and high TC hold it`, () => {
      const off = replay(name, with_({ tractionControl: 'off' })).maxBeta;
      const med = replay(name, with_({ tractionControl: 'medium' })).maxBeta;
      const high = replay(name, with_({ tractionControl: 'high' })).maxBeta;
      expect(off).toBeGreaterThan(20);
      expect(med).toBeLessThan(10);
      expect(high).toBeLessThan(8);
      expect(high).toBeLessThanOrEqual(med + 0.5);
    }, 30000);
  }
});

describe('braking assist on the player\'s overspeed corner entry (242 km/h into T1)', () => {
  const edge = fixture.windows.t1_entry_76s.length > 0 ? 6.5 + 1.2 : 0; // half width + kerb
  const car = recordedCar();
  it('without it the car runs into the gravel; every level keeps it on track', () => {
    const off = replay('t1_entry_76s', with_({ abs: 'high', tractionControl: 'high', braking: 'off' }), true, car);
    expect(off.widest).toBeGreaterThan(12);
    for (const lvl of ['low', 'medium', 'high'] as AssistLevel[]) {
      const r = replay('t1_entry_76s', with_({ abs: 'high', tractionControl: 'high', braking: lvl }), true, car);
      expect(r.widest).toBeLessThan(edge);
      expect(r.maxBeta).toBeLessThan(12);
    }
  }, 30000);
});

describe('assist behaviour', () => {
  it('TC trims drive torque but never turns it into engine braking', () => {
    const v = makeVehicle(with_({ tractionControl: 'high' }));
    setRolling(v, 15);
    let minTorque = Infinity;
    run(v, 2, (_t, c) => { c.throttle = 1; c.steer = 0.6; }, undefined, (_t, vv) => {
      if (vv.clutchLocked && vv.shiftTimer === 0) minTorque = Math.min(minTorque, vv.engineTorque);
    });
    expect(minTorque).toBeGreaterThanOrEqual(0);
  });

  it('high TC costs little straight-line acceleration', () => {
    const t100 = (tc: AssistLevel) => {
      const v = makeVehicle(with_({ tractionControl: tc }));
      let t = 0;
      run(v, 5, (_tt, c) => { c.throttle = 1; }, undefined, (tt, vv) => { if (!t && vv.vx >= 100 / 3.6) t = tt; });
      return t;
    };
    expect(t100('high')).toBeLessThan(t100('low') * 1.1);
  });

  it('high ABS keeps more cornering grip than no ABS when braking hard while turning', () => {
    const ay = (abs: AssistLevel) => {
      const v = makeVehicle(with_({ abs }));
      setRolling(v, 45);
      let sum = 0, n = 0;
      run(v, 1.2, (_t, c) => { c.brake = 1; c.steer = 0.35; }, undefined, (t, vv) => { if (t > 0.3) { sum += Math.abs(vv.ay); n++; } });
      return sum / n;
    };
    expect(ay('high')).toBeGreaterThan(ay('off') * 1.15);
  });

  it('presets, matching and stored-settings validation', () => {
    expect(matchPreset(assistPreset('easy'))).toBe('easy');
    expect(matchPreset(assistPreset('pro'))).toBe('pro');
    expect(matchPreset({ ...assistPreset('easy'), abs: 'low' })).toBe('custom');
    expect(sanitizeAssists({ abs: 'medium', tractionControl: 'bogus', autoShift: 'yes' }))
      .toEqual({ ...assistPreset('easy'), abs: 'medium' });
    expect(sanitizeAssists(null)).toEqual(ASSISTS.autoShift ? assistPreset('easy') : assistPreset('easy'));
  });
});
