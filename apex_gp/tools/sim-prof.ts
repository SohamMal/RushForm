/**
 * Sim CPU cost of a race, headless. Times Race.step for a field of N cars from lights out.
 * Run: npx vite-node tools/sim-prof.ts [cars] [seconds]
 * For a function-level profile: set NODE_OPTIONS=--cpu-prof and open the .cpuprofile in DevTools.
 */
import { createCommand, type Assists } from '../src/sim/commands';
import { createDefaultSimulation } from '../src/sim/factory';
import { Race } from '../src/sim/race/race';
import { AI_DRIVERS, skillFor, PLAYER_DRIVER } from '../src/sim/race/roster';

const nCars = Number(process.argv[2] ?? 20), seconds = Number(process.argv[3] ?? 30);
const A: Assists = { autoShift: true, braking: 'off', abs: 'medium', tractionControl: 'medium', steering: 'off' };
const player = createDefaultSimulation({ ...A }, { telemetrySeconds: 1 });
const drivers = AI_DRIVERS.slice(0, nCars - 1);
const order = Array.from({ length: nCars }, (_, i) => i);
const race = new Race({ laps: 5, drivers, difficulty: 'medium', gridOrder: order, seed: 3, playerAi: skillFor({ ...PLAYER_DRIVER, rating: 0.6 }, 'medium', 3) }, player);
const cmd = createCommand();
while (race.phase !== 'racing') race.step(cmd);
const steps = Math.round(seconds * 500);
const t0 = performance.now();
for (let i = 0; i < steps; i++) race.step(cmd);
const ms = performance.now() - t0;
const perStep = ms / steps;
console.log(`${nCars} cars, ${seconds}s sim: ${ms.toFixed(0)} ms wall`);
console.log(`  per step ${(perStep * 1000).toFixed(1)} µs, per car-step ${(perStep * 1000 / nCars).toFixed(2)} µs`);
console.log(`  sim ms per 60 FPS frame (8.33 steps): ${(perStep * 500 / 60).toFixed(2)}`);
