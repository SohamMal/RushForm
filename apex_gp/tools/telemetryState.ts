import { RPM_TO_RAD_PER_S } from '../src/sim/math/scalar';
import type { Simulation } from '../src/sim/world';

export type TelemetryRow = Record<string, number>;

const WHEELS = ['fl', 'fr', 'rl', 'rr'] as const;

/** Rebuild a simulation state from a 100 Hz telemetry row (prev row gives vertical body rates). */
export function restoreFromRow(sim: Simulation, row: TelemetryRow, prev: TelemetryRow): void {
  const v = sim.vehicle, D = Math.PI / 180, dt = row.t - prev.t;
  v.reset(row.x, row.y, row.yaw);
  v.vx = row.vx; v.vy = row.vy; v.r = row.yaw_rate;
  v.heave = row.heave_mm / 1000; v.heaveV = (row.heave_mm - prev.heave_mm) / 1000 / dt;
  v.pitch = row.pitch_deg * D; v.pitchV = ((row.pitch_deg - prev.pitch_deg) * D) / dt;
  v.roll = row.roll_deg * D; v.rollV = ((row.roll_deg - prev.roll_deg) * D) / dt;
  v.gear = row.gear; v.pendingGear = row.gear;
  v.engineOmega = row.rpm * RPM_TO_RAD_PER_S;
  v.clutchLocked = row.rpm > v.p.clutch.stallRpm * 1.2;
  v.tcFactor = row.tc_factor;
  WHEELS.forEach((n, i) => {
    const w = v.wheels[i];
    w.omega = row[`${n}_omega`];
    w.defX = row[`${n}_slip_ratio`] * w.tyre.relaxLong;
    w.defY = Math.tan(row[`${n}_slip_angle_deg`] * D) * w.tyre.relaxLat;
  });
  sim.track.resetHints();
}
