import { describe, expect, it } from 'vitest';
import { createDefaultSimulation } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { SurfaceId, type SurfaceSample } from '../src/sim/track/surface';
import { setRolling, ASSISTS } from './helpers';
import type { Simulation } from '../src/sim/world';

const sim0 = () => createDefaultSimulation({ ...ASSISTS, steering: 'off' }, { hz: 500, telemetrySeconds: 1, telemetryHz: 2 }, undefined, 'monza');
const pitOf = (sim: Simulation) => sim.track.pit!;
const off = (sim: Simulation) => pitOf(sim).rel(sim.s);

/** Pure pursuit along the pit road's driving line at a target speed. */
function follow(sim: Simulation, speed: number, cmd = createCommand()) {
  const pit = pitOf(sim), v = sim.vehicle, look = 5 + 0.3 * v.speed;
  const d = pit.rel(sim.s) + look;
  const right = d < pit.def.entryS || d > pit.def.exitS ? pit.edgeRight : pit.pathRight(d);
  const goal = sim.track.poseAt(sim.s + look, -right);
  const dx = goal.x - v.x, dy = goal.y - v.y;
  const cross = -Math.sin(v.yaw) * dx + Math.cos(v.yaw) * dy;
  cmd.steer = Math.max(-1, Math.min(1, Math.atan2(2 * v.p.wheelbase * cross, dx * dx + dy * dy) / v.p.steering.maxRoadWheelAngle));
  cmd.throttle = Math.max(0, Math.min(1, (speed - v.speed) * 0.2));
  cmd.brake = Math.max(0, Math.min(1, (v.speed - speed) * 0.2));
  return cmd;
}

describe('pit lane geometry', () => {
  it('Brianza Park has a pit lane with a wall between the track and the fast lane', () => {
    const pit = pitOf(sim0());
    expect(pit.wallS0).toBeLessThan(pit.def.firstBoxS);
    expect(pit.boxS(pit.def.boxCount - 1)).toBeLessThan(pit.wallS1);
    expect(pit.garageRight).toBeLessThan(pit.barrier);
    expect(pit.speed).toBeCloseTo(80 / 3.6, 5);
  });

  it('pit asphalt is where the lanes are, grass is not', () => {
    const sim = sim0(), pit = pitOf(sim), out: SurfaceSample = { surface: 0, grip: 0, rollingResistance: 0, s: 0, lateral: 0, height: 0 };
    const at = (d: number, right: number) => {
      const p = sim.track.poseAt(((d % sim.track.length) + sim.track.length) % sim.track.length, -right);
      sim.track.sample(p.x, p.y, 0, out);
      return out.surface;
    };
    expect(at(0, pit.fastRight)).toBe(SurfaceId.Asphalt);
    expect(at(0, pit.workRight)).toBe(SurfaceId.Asphalt);
    expect(at(0, pit.def.wallRight - 1.5)).not.toBe(SurfaceId.Asphalt); // grass between the track and the wall
    expect(pit.area(0, pit.fastRight)).toBe('lane');
    expect(pit.area(0, 3)).toBe('none');
    expect(pit.area(pit.limiterS0 + 5, pit.edgeRight + 2)).toBe('entry');
    expect(pit.area(pit.limiterS1 - 5, pit.edgeRight + 2)).toBe('exit');
  });
});

describe('pit lane physics', () => {
  it('the pit wall stops a car from the track side', () => {
    const sim = sim0(), pit = pitOf(sim);
    sim.placeAt(-120, -(pit.def.wallRight - 2.5), true);
    setRolling(sim.vehicle, 30);
    const cmd = createCommand();
    for (let i = 0; i < 1500; i++) { cmd.steer = -0.25; cmd.throttle = 0.3; cmd.brake = 0; sim.step(cmd); }
    expect(sim.wallHits).toBeGreaterThan(0);
    expect(-sim.lateral).toBeLessThan(pit.def.wallRight);
  });

  it('the pit wall stops a car from the lane side', () => {
    const sim = sim0(), pit = pitOf(sim);
    sim.placeAt(-120, -pit.fastRight, true);
    setRolling(sim.vehicle, 15);
    const cmd = createCommand();
    for (let i = 0; i < 1500; i++) { cmd.steer = 0.3; cmd.throttle = 0.2; cmd.brake = 0; sim.step(cmd); }
    expect(sim.wallHits).toBeGreaterThan(0);
    expect(-sim.lateral).toBeGreaterThan(pit.def.wallRight);
  });

  it('a car can drive the whole pit lane at the limit without touching anything', () => {
    const sim = sim0(), pit = pitOf(sim);
    sim.placeAt(pit.def.entryS + 10, -pit.edgeRight, true);
    setRolling(sim.vehicle, pit.speed);
    const cmd = createCommand();
    let maxLane = 0, minLane = 99;
    for (let i = 0; i < 500 * 60 && off(sim) < pit.def.exitS + 20; i++) {
      sim.step(follow(sim, pit.speed, cmd));
      const d = off(sim);
      if (d > pit.wallS0 + 20 && d < pit.wallS1 - 20) { const r = -sim.lateral; maxLane = Math.max(maxLane, r); minLane = Math.min(minLane, r); }
    }
    expect(off(sim)).toBeGreaterThan(pit.def.exitS);
    expect(sim.wallHits).toBe(0);
    expect(minLane).toBeGreaterThan(pit.def.wallRight + 0.4);
    expect(maxLane).toBeLessThan(pit.garageRight - 0.5);
  });
});
