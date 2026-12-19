// How often a careful player is penalised when the virtual safety car comes out.
// Speed-only driver: reacts late, brakes, then follows the target shown on the HUD imperfectly.
import { createDefaultSimulation } from '../src/sim/factory';
import { Race } from '../src/sim/race/race';
import { entrants } from '../src/sim/race/weekend';

function trial(at: number, react: number, over: number, wobble: number, seconds = 15) {
  const race = new Race({ laps: 3, drivers: entrants(3), difficulty: 'medium', gridOrder: [0, 1, 2, 3],
    seed: 72, trackId: 'monza', startingSlick: 'hard' }, createDefaultSimulation());
  race.phase = 'racing'; race.time = race.lightsOutTime + 10;
  const c = race.player, dt = race.dt;
  race.cars.forEach((car, i) => { car.dist = at - i * 400; });
  const ctl = race.control;
  ctl.report(race, race.length * 0.99 + at > race.length ? at / 2 : at + 2000, false);
  race.time += 3.1; ctl.update(race, dt);
  if (ctl.flag !== 'vsc') throw new Error('no VSC');
  // Racing speed here: the VSC reference is 74% of it, capped at 120 km/h.
  const cap0 = ctl.speedLimit(c);
  let v = cap0 > 33 ? 80 : cap0 / 0.74, low = 0, shown = cap0;
  for (let t = 0; t < seconds; t += dt) {
    if (Math.floor(t / 0.4) !== Math.floor((t - dt) / 0.4)) shown = ctl.speedLimit(c); // reads the HUD every 0.4 s
    const want = shown + (over + wobble * Math.sin(t * 1.3)) / 3.6;
    if (t > react) v += Math.max(-28 * dt, Math.min(8 * dt, want - v));
    c.sim.vehicle.vx = v; c.dist += v * dt; race.time += dt;
    ctl.supervise(race, c, dt);
    low = Math.min(low, ctl.delta(race, c));
  }
  return { penalties: [...c.penalties], low };
}

const cases: [string, number, number, number, number?][] = [
  ['perfect, 0.5 s reaction', 0.5, 0, 0], ['careful, 1 s reaction', 1, 0, 4], ['careful, 1.5 s reaction', 1.5, 0, 6],
  ['a little fast (+5 km/h)', 1, 5, 4], ['ignores it (+60 km/h)', 1, 60, 0], ['careful, 2 s reaction', 2, 0, 6], ['never slows', 99, 0, 0], ['never slows, 8 s VSC', 99, 0, 0, 8],
];
for (const [name, react, over, wobble, seconds] of cases) {
  let hit = 0, worst = 0; const reasons = new Set<string>(); const n = 20;
  for (let i = 0; i < n; i++) {
    const r = trial(300 + i * 260, react, over, wobble, seconds);
    if (r.penalties.length) hit++;
    r.penalties.forEach((p) => reasons.add(p)); worst = Math.min(worst, r.low);
  }
  console.log(name.padEnd(28), `${hit}/${n} penalised`, ` worst delta ${worst.toFixed(1)} s `, [...reasons].join(', '));
}
