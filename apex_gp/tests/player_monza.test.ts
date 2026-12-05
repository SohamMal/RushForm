import { describe, expect, it } from 'vitest';
import fixture from './fixtures/player-monza-2026-12-03.json';
import { createCommand } from '../src/sim/commands';
import { createDefaultSimulation, defaultCarParams } from '../src/sim/factory';
import { restoreFromRow, type TelemetryRow } from '../tools/telemetryState';

/**
 * Regression tests from the player's Monza drive of 2026-12-03 (keyboard, ABS low). Each window
 * restores the recorded state and replays the recorded inputs open-loop. With the 57 % brake
 * bias of that build the replay reproduces the recorded trail-braking spin (28.4 deg against
 * 29.2 deg recorded), so these are the player's own incidents. The spin reproduction uses the
 * tyre cornering stiffness of that build (33/40, raised to 56/68 on 2026-12-04); the current car
 * is checked separately.
 */
type WindowName = keyof typeof fixture.windows;

function replay(name: WindowName, bias?: number, thenBuild = false) {
  const cols = fixture.columns;
  const rows: TelemetryRow[] = fixture.windows[name].map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i] ?? NaN])));
  const params = defaultCarParams();
  if (bias !== undefined) params.brakes.bias = bias;
  if (thenBuild) { params.tyreFront.cAlpha = 33; params.tyreRear.cAlpha = 40; }
  const sim = createDefaultSimulation({ autoShift: true, braking: 'off', abs: 'low', tractionControl: 'medium', steering: 'off' }, {}, params);
  restoreFromRow(sim, rows[1], rows[0]);
  const c = createCommand();
  let maxBeta = 0;
  for (let i = 1; i < rows.length - 1; i++) {
    const n = rows[i + 1];
    c.steer = n.steer; c.throttle = n.throttle; c.brake = n.brake;
    for (let j = 0; j < sim.hz / 100; j++) sim.step(c);
    maxBeta = Math.max(maxBeta, (Math.abs(sim.vehicle.sideslip) * 180) / Math.PI);
  }
  return maxBeta;
}

describe('brake bias on the player\'s trail-braking spin (Monza, 255 km/h, ABS low)', () => {
  it('the old 57 % bias reproduces the spin', () => {
    expect(replay('trail_brake_spin_201s', 0.57, true)).toBeGreaterThan(20);
  });

  it('the current bias keeps the car under 10 deg of slip on the same inputs', () => {
    expect(defaultCarParams().brakes.bias).toBeGreaterThanOrEqual(0.6);
    expect(replay('trail_brake_spin_201s')).toBeLessThan(10);
    expect(replay('trail_brake_slide_80s')).toBeLessThan(8);
    // ...and so did the bias decision on the car of that build.
    expect(replay('trail_brake_spin_201s', undefined, true)).toBeLessThan(10);
  });
});
