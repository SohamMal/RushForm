/** Headless race: N cars (player on autopilot), prints classification and incidents. Run: npx vite-node tools/ai-race.ts [cars] [laps] [difficulty] [seed] */
import { createCommand, type Assists } from '../src/sim/commands';
import { createDefaultSimulation, DEFAULT_TRACK_ID, isTrackId } from '../src/sim/factory';

const trackId = isTrackId(process.env.TRACK) ? process.env.TRACK : DEFAULT_TRACK_ID; // TRACK=<id> for another circuit
import { contactStats } from '../src/sim/race/contacts';
import { Race } from '../src/sim/race/race';
import { AI_DRIVERS, skillFor, PLAYER_DRIVER, type Difficulty } from '../src/sim/race/roster';

const [carsArg, lapsArg, diffArg, seedArg] = process.argv.slice(2);
const nAi = Number(carsArg ?? 9), laps = Number(lapsArg ?? 3), difficulty = (diffArg ?? 'medium') as Difficulty, seed = Number(seedArg ?? 1);
const A: Assists = { autoShift: true, braking: 'off', abs: 'medium', tractionControl: 'medium', steering: 'off' };
const player = createDefaultSimulation({ ...A }, { telemetrySeconds: 1 }, undefined, trackId);
const drivers = AI_DRIVERS.slice(0, nAi);
const order = Array.from({ length: nAi + 1 }, (_, i) => i).reverse(); // slowest-rated? just reversed entry order
const race = new Race({ trackId, laps, drivers, difficulty, gridOrder: order, seed, playerAi: skillFor({ ...PLAYER_DRIVER, rating: 0.6 }, difficulty, seed) }, player);
const events: string[] = [];
let overtakes = 0;
race.onEvent = (e) => {
  if (e.type === 'overtake') { overtakes++; return; }
  if (e.type === 'rejoin') events.push(`${race.raceTime.toFixed(1)}s rejoin ${e.car.driver.code} s=${e.car.sim.s.toFixed(0)}`);
  else if (e.type === 'lightsOut' || e.type === 'complete') events.push(`${race.time.toFixed(1)}s ${e.type}`);
};
const cmd = createCommand();
const t0 = performance.now();
let walls = 0;
let hard = 0;
const lastContact = new Map<string, number>();
contactStats.onContact = (i, j, sp) => {
  const a = race.cars[i], b = race.cars[j];
  const k = a.driver.code + '-' + b.driver.code;
  if (sp > 3) hard++;
  if (!(race.time - (lastContact.get(k) ?? -9) < 2)) events.push(`${race.raceTime.toFixed(1)}s CONTACT ${k} ${sp.toFixed(1)}m/s s=${a.sim.s.toFixed(0)} lat ${a.sim.lateral.toFixed(1)}/${b.sim.lateral.toFixed(1)} v ${(a.sim.vehicle.speed*3.6).toFixed(0)}/${(b.sim.vehicle.speed*3.6).toFixed(0)} modes ${a.ai?.mode}/${b.ai?.mode} pos ${a.position}/${b.position}`);
  lastContact.set(k, race.time);
};
const lastWall = new Map<string, number>();
const prevWall = race.cars.map(() => 0);
while (race.phase !== 'complete' && race.time < laps * 110 + 60) {
  race.step(cmd);
  race.cars.forEach((c, i) => {
    if (c.sim.wallHits > prevWall[i]) {
      const k = c.driver.code;
      if (!(race.time - (lastWall.get(k) ?? -9) < 2)) events.push(`${race.raceTime.toFixed(1)}s WALL ${k} s=${c.sim.s.toFixed(0)} lat=${c.sim.lateral.toFixed(1)} v=${(c.sim.vehicle.speed*3.6).toFixed(0)} mode=${c.ai?.mode}`);
      lastWall.set(k, race.time);
      prevWall[i] = c.sim.wallHits;
    }
  });
}
const ms = performance.now() - t0;
for (const c of race.cars) walls += c.sim.wallHits;
for (const e of events) console.log(e);
for (const r of race.classification()) {
  const c = r.car;
  console.log(`P${String(r.position).padStart(2)} ${c.driver.code} grid ${c.gridSlot + 1} ${r.finished ? r.time.toFixed(3) : 'running'} gap ${r.gap.toFixed(3)} best ${r.bestLap.toFixed(3)} pace ${c.ai?.skill.pace.toFixed(3)} rejoins ${c.rejoins}${r.fastest ? ' FL' : ''}`);
}
console.log(`contacts(impulses) ${contactStats.impulses}  wallHits ${walls}  overtakes(position changes) ${overtakes} hard(>3m/s) ${hard}  sim ${race.time.toFixed(1)} s in ${(ms / 1000).toFixed(1)} s real`);
