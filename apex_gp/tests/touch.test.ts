import { describe, expect, it } from 'vitest';
import { StuckWatch, autoGas, followSteer, slideCentre, slideSteer, tiltSteer } from '../src/input/touchModel';
import { KeyboardShaper } from '../src/input/keyboardShaper';
import { withoutKeys } from '../src/mobile/messageText';
import { phonePreset } from '../src/mobile/phoneAssists';
import { createCommand, type AssistPreset } from '../src/sim/commands';
import { createDefaultSimulation } from '../src/sim/factory';
import { estimateGrip } from '../src/sim/gripEstimate';
import { AI_ASSISTS, Race } from '../src/sim/race/race';
import { entrants, gridOrder } from '../src/sim/race/weekend';
import { TestDriver } from '../src/sim/testDriver';

describe('touch steering', () => {
  it('slides: left is positive, small slides are gentle, the end is full', () => {
    expect(slideSteer(0, 58)).toBe(0);
    expect(slideSteer(2, 58)).toBe(0);
    expect(slideSteer(-58, 58)).toBeCloseTo(1);
    expect(slideSteer(90, 58)).toBeCloseTo(-1);
    expect(slideSteer(-29, 58)).toBeGreaterThan(0.2);
    expect(slideSteer(-29, 58)).toBeLessThan(0.45);
  });
  it('a thumb past the end drags the centre, so turning back works at once', () => {
    const c = slideCentre(100, 300, 58);
    expect(c).toBe(242);
    expect(slideSteer(242 - 30 - slideCentre(c, 212, 58), 58)).toBeGreaterThan(0.2);
  });
  it('tilts: level is straight both ways round and with either sign of gravity', () => {
    const at = (deg: number, flip: number) => { const a = (deg * Math.PI) / 180; return tiltSteer(flip * 9.8 * Math.sin(a), flip * 9.8 * Math.cos(a))!; };
    for (const level of [90, -90]) for (const flip of [1, -1]) {
      expect(Math.abs(at(level, flip))).toBe(0);
      expect(at(level + 20, flip)).toBeGreaterThan(0.2);
      expect(at(level - 20, flip)).toBeLessThan(-0.2);
    }
    expect(tiltSteer(0.5, 0.5)).toBeNull();
  });
  it('follows the thumb quickly but never beyond the limit', () => {
    let s = 0;
    for (let i = 0; i < 100; i++) s = followSteer(s, 1, 0.3, 0.002);
    expect(s).toBeCloseTo(0.3);
  });
});

describe('automatic gas', () => {
  it('goes, brakes, waits for the lights and keeps to a caution speed', () => {
    expect(autoGas(50, false, false, Infinity)).toEqual({ throttle: 1, brake: 0 });
    expect(autoGas(50, true, false, Infinity)).toEqual({ throttle: 0, brake: 1 });
    expect(autoGas(0, false, true, Infinity).throttle).toBe(0);
    expect(autoGas(80, false, false, 40).brake).toBeGreaterThan(0.5);
    expect(autoGas(39.5, false, false, 40).throttle).toBe(0);
    expect(autoGas(30, false, false, 40).throttle).toBe(1);
  });
  it('knows a stuck car from a waiting one', () => {
    const w = new StuckWatch(2.5);
    let stuck = false;
    for (let i = 0; i < 200; i++) stuck = w.update(0.016, 0.3, true);
    expect(stuck).toBe(true);
    expect(w.update(0.016, 0.3, false)).toBe(false);
  });
});

it('drops key names from messages', () => {
  expect(withoutKeys('PRACTICE GOAL MET · ENTER: BACK TO THE WEEKEND')).toBe('PRACTICE GOAL MET');
  expect(withoutKeys('FRONTS LOCKED · ABS OFF · EASE OFF THE BRAKE TO TURN · 1 = ABS')).toBe('FRONTS LOCKED · ABS OFF · EASE OFF THE BRAKE TO TURN');
  expect(withoutKeys('LIGHTS OUT · GO!')).toBe('LIGHTS OUT · GO!');
});

/**
 * A lap with a thumb: the hand sees the road 0.12 s late and moves in steps of 4 px at 60 Hz, the gas is
 * automatic, and the only braking is the assist's plus, below Easy, a brake pressed all the way or not at all.
 */
function thumbLap(preset: AssistPreset) {
  const sim = createDefaultSimulation(phonePreset(preset), { telemetrySeconds: 1 }, undefined, 'monza');
  const p = sim.vehicle.p, pilot = new TestDriver(sim, 0.78), want = createCommand(), cmd = createCommand();
  const shaper = new KeyboardShaper(p.steering.maxRoadWheelAngle, p.wheelbase, estimateGrip(p));
  shaper.steering = phonePreset(preset).steering;
  const seen: { steer: number; brake: boolean }[] = [];
  let steer = 0, thumb = 0, braking = false, off = 0, maxBeta = 0;
  for (let i = 0; i < sim.hz * 240 && sim.timing.lapNumber < 2; i++) {
    pilot.drive(want);
    const limit = shaper.steerLimit(Math.abs(sim.vehicle.vx));
    if (i % 8 === 0) {
      seen.push({ steer: want.steer / limit, brake: want.brake > 0.25 });
      const s = seen[Math.max(0, seen.length - 8)];
      // Invert the curve to find where the thumb wants to be, then step there.
      const t = Math.min(1, Math.abs(s.steer));
      const dx = t < 0.01 ? 0 : -Math.sign(s.steer) * 58 * (0.05 + 0.95 * t ** (1 / 1.35));
      thumb = Math.round(dx / 4) * 4;
      braking = s.brake && preset !== 'easy';
    }
    steer = followSteer(steer, slideSteer(thumb, 58), limit, sim.dt);
    const gas = autoGas(sim.vehicle.vx, braking, false, Infinity);
    cmd.steer = steer; cmd.throttle = gas.throttle; cmd.brake = gas.brake;
    sim.step(cmd);
    if (sim.offTrack) off++;
    if (sim.vehicle.vx > 10) maxBeta = Math.max(maxBeta, Math.abs(Math.atan2(sim.vehicle.vy, sim.vehicle.vx)));
  }
  return { laps: sim.timing.lapNumber, time: sim.timing.lastLap, walls: sim.wallHits, off: off * sim.dt, maxBeta };
}

describe('a lap with one thumb and automatic gas', () => {
  for (const preset of ['easy', 'medium', 'pro'] as const) it(`${preset}: finishes without a wall or a spin`, () => {
    const r = thumbLap(preset);
    expect(r.laps).toBeGreaterThanOrEqual(2);
    expect(r.walls).toBe(0);
    expect(r.maxBeta).toBeLessThan(0.6);
  }, 120_000);
});

describe('pit stop from a tap', () => {
  const run = (pitApproach: boolean) => {
    const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, 'monza');
    const drivers = entrants(3);
    const race = new Race({ laps: 4, drivers, difficulty: 'medium', gridOrder: gridOrder('pole', drivers, 'medium', 4), seed: 4, trackId: 'monza',
      startingSlick: 'soft', penalties: 'standard', incidents: 'off', pitApproach }, player);
    for (const c of race.cars) if (c.stint) c.stint.boxLap = c.isPlayer ? 1 : Infinity;
    const pilot = new TestDriver(player, 0.78), cmd = createCommand(), s = race.player.stint!;
    let exit = false;
    for (let i = 0; i < 500 * 260 && !exit; i++) {
      pilot.drive(cmd);
      if (!race.started) cmd.throttle = 0;
      race.step(cmd);
      exit = s.stops === 1 && !s.active && !s.guiding;
      if (race.lapOf(race.player) >= 3) break;
    }
    return { stops: s.stops, exit, walls: player.wallHits, speed: player.vehicle.speed };
  };
  it('steers itself in, stops and hands the car back', () => {
    const r = run(true);
    expect(r.stops).toBe(1);
    expect(r.exit).toBe(true);
    expect(r.walls).toBe(0);
  }, 180_000);
  it('never happens without the option: computer players still drive in themselves', () => {
    expect(run(false).stops).toBe(0);
  }, 180_000);
});
