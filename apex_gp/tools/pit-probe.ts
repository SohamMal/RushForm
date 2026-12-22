/** Where do cars stop in the pit lane? TRACK=<id>. Run: npx vite-node tools/pit-probe.ts */
import { createDefaultSimulation, type TrackId } from '../src/sim/factory';
import { createCommand } from '../src/sim/commands';
import { AI_ASSISTS, Race } from '../src/sim/race/race';
import { PLAYER_DRIVER, skillFor } from '../src/sim/race/roster';
import { entrants, gridOrder } from '../src/sim/race/weekend';
const id = (process.env.TRACK ?? 'delhi') as TrackId;
const player = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 }, undefined, id), drivers = entrants(5);
const race = new Race({ stopRequired: true, laps: 3, drivers, difficulty: 'medium', gridOrder: gridOrder('back', drivers, 'medium', 5), seed: 5, trackId: id, startingSlick: 'hard', playerAi: skillFor({ ...PLAYER_DRIVER, rating: 0.5 }, 'medium', 5) }, player);
const pit = race.player.sim.track.pit!, cmd = createCommand(), last = race.cars.map(() => '');
for (let i = 0; i < 500 * 260 && race.phase !== 'complete'; i++) {
  race.step(cmd);
  if (i % 2500 === 0) race.cars.forEach((c, k) => { const d = pit.rel(c.sim.s); if (!c.stint!.active && !c.inPit) return; const t = `${c.stint!.phase} d=${d.toFixed(0)} lat=${c.sim.lateral.toFixed(1)} v=${c.sim.vehicle.speed.toFixed(1)} box=${pit.boxS(c.stint!.box).toFixed(0)}`; if (t !== last[k]) { last[k] = t; console.log(race.time.toFixed(0), c.driver.code, t); } });
}
console.log(race.phase, race.time.toFixed(0), race.cars.map((c) => c.driver.code + ' ' + c.stint!.stops).join(' '));
