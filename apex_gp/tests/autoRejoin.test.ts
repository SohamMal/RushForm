import { describe, expect, it } from 'vitest';
import { AutoRejoin } from '../src/sim/autoRejoin';
import { createDefaultSimulation } from '../src/sim/factory';
import { fitPhone, hardOnPhone, matchPhonePreset, phonePreset } from '../src/mobile/phoneAssists';
import { assistPreset } from '../src/sim/commands';

const at = (lateral: number, turned = 0) => {
  const sim = createDefaultSimulation(undefined, undefined, undefined, 'monza');
  sim.placeAt(1500, lateral, false);
  sim.vehicle.yaw += turned;
  return sim;
};
const secondsUntilDue = (sim: ReturnType<typeof at>, allowed = true, limit = 20) => {
  const r = new AutoRejoin();
  for (let t = 0.02; t < limit; t += 0.02) if (r.update(0.02, sim, allowed)) return t;
  return Infinity;
};

describe('auto rejoin', () => {
  it('waits 5 seconds off the track or facing the wrong way', () => {
    expect(secondsUntilDue(at(11))).toBeCloseTo(5, 1);
    expect(secondsUntilDue(at(0, Math.PI))).toBeCloseTo(5, 1);
  });
  it('leaves alone a car stopped on the road, in the pit lane, or not its business', () => {
    expect(secondsUntilDue(at(0))).toBe(Infinity);
    expect(secondsUntilDue(at(11), false)).toBe(Infinity);
    const sim = at(0), pit = sim.track.pit!;
    sim.placeAt(sim.track.wrapS(pit.boxS(3)), -pit.workRight, false);
    expect(secondsUntilDue(sim)).toBe(Infinity);
  });
  it('driving off ends the count; cancel holds until the car has driven again', () => {
    const sim = at(11), r = new AutoRejoin();
    for (let i = 0; i < 200; i++) r.update(0.02, sim, true);
    expect(r.left).toBe(1);
    sim.vehicle.x += 3.5;
    r.update(0.02, sim, true);
    expect(r.left).toBeNull();
    r.cancel();
    for (let i = 0; i < 500; i++) expect(r.update(0.02, sim, true)).toBe(false);
    sim.vehicle.vx = 8; r.update(0.02, sim, true); sim.vehicle.vx = 0;
    let due = false;
    for (let i = 0; i < 260; i++) due = r.update(0.02, sim, true) || due;
    expect(due).toBe(true);
  });
});

it('phone assists: gears always automatic, custom levels are kept, pro is the phone pro', () => {
  const a = { ...assistPreset('easy'), abs: 'low' as const, steering: 'off' as const, autoShift: false };
  fitPhone(a);
  expect(a).toMatchObject({ abs: 'low', steering: 'low', autoShift: true });
  expect(matchPhonePreset(a)).toBe('custom');
  expect(hardOnPhone(a)).toBe(true);
  const pro = assistPreset('pro'); fitPhone(pro);
  expect(pro).toEqual(phonePreset('pro'));
});
