import { describe, expect, it } from 'vitest';
import { assistPreset, createCommand } from '../src/sim/commands';
import { createDefaultSimulation } from '../src/sim/factory';
import { SurfaceId } from '../src/sim/track/surface';

// Easy (TC High) is forgiving on grass and gravel; a stopped car must still get back to the road.
describe('Easy car stopped off the road', () => {
  for (const surface of [SurfaceId.Grass, SurfaceId.Gravel]) {
    it(`drives back onto the road from ${surface === SurfaceId.Grass ? 'grass' : 'gravel'}`, () => {
      const sim = createDefaultSimulation(assistPreset('easy'));
      // Find a place where the whole car stands on this surface.
      let found = false;
      for (let s = 0; s < sim.track.length && !found; s += 10) {
        for (let lat = -20; lat <= 20 && !found; lat += 1) {
          sim.placeAt(s, lat, false);
          sim.step(createCommand());
          found = sim.vehicle.wheels.every((w) => w.surface.surface === surface);
        }
      }
      expect(found).toBe(true);
      const cmd = createCommand();
      let back = false;
      for (let i = 0; i < sim.hz * 15 && !back; i++) {
        const v = sim.vehicle;
        const p = sim.track.poseAt(sim.s + 20, 0);
        const a = Math.atan2(p.y - v.y, p.x - v.x) - v.yaw;
        cmd.steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(a), Math.cos(a))));
        cmd.throttle = v.speed < 15 ? 1 : 0;
        sim.step(cmd);
        back = v.wheels.every((w) => w.surface.surface === SurfaceId.Asphalt);
      }
      expect(back).toBe(true);
    });
  }
});
