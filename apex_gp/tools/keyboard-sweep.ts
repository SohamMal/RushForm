import { KeyboardShaper, type DigitalKeys } from '../src/input/keyboardShaper';
import { createCommand } from '../src/sim/commands';
import { createDefaultSimulation } from '../src/sim/factory';
import { TestDriver } from '../src/sim/testDriver';
for (const naive of [false, true]) for (const grip of [0.65, 0.7, 0.75, 0.78]) {
  const sim = createDefaultSimulation();
  const pilot = new TestDriver(sim, grip);
  const shaper = new KeyboardShaper(0.35, 3.1);
  const want = createCommand(), cmd = createCommand();
  const keys: DigitalKeys = { left: false, right: false, throttle: false, brake: false };
  let maxBeta = 0;
  for (let i = 0; i < sim.hz * 200 && sim.timing.lapNumber < 2; i++) {
    pilot.drive(want);
    const err = want.steer - shaper.steer;
    keys.left = err > 0.03 || (keys.left && err > 0); keys.right = err < -0.03 || (keys.right && err < 0);
    if (naive) { keys.throttle = want.throttle > 0.45; keys.brake = want.brake > 0.12; }
    else { keys.throttle = want.throttle > shaper.throttle + 0.05 || (keys.throttle && want.throttle > shaper.throttle); keys.brake = want.brake > shaper.brake + 0.05 || (keys.brake && want.brake > shaper.brake); }
    shaper.update(sim.dt, sim.vehicle.vx, keys);
    cmd.steer = shaper.steer; cmd.throttle = shaper.throttle; cmd.brake = shaper.brake;
    sim.step(cmd);
    if (sim.vehicle.speed > 10) maxBeta = Math.max(maxBeta, Math.abs(sim.vehicle.sideslip));
  }
  console.log(`naive=${naive} grip=${grip} laps=${sim.timing.lapNumber} hits=${sim.wallHits} maxBeta=${(maxBeta*57.3).toFixed(1)} laps=${sim.timing.completedLaps.map(l=>l.time.toFixed(2)+(l.valid?'':'*')).join(',')}`);
}
// analog reference
for (const grip of [0.7, 0.78, 0.85]) { const sim = createDefaultSimulation(); const p = new TestDriver(sim, grip); const c = createCommand(); for (let i=0;i<sim.hz*200 && sim.timing.lapNumber<2;i++) sim.step(p.drive(c)); console.log(`analog grip=${grip} hits=${sim.wallHits} laps=${sim.timing.completedLaps.map(l=>l.time.toFixed(2)+(l.valid?'':'*')).join(',')}`); }
