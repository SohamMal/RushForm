/** Trace one AI lap over an s window. Run: npx vite-node tools/ai-trace.ts pace sFrom sTo [lap] */
import { AiDriver } from '../src/sim/ai/aiDriver';
import { aiLineFor } from '../src/sim/ai/aiLine';
import { createCommand, type Assists } from '../src/sim/commands';
import { createDefaultSimulation } from '../src/sim/factory';

const AI_ASSISTS: Assists = { autoShift: true, braking: 'off', abs: 'medium', tractionControl: 'medium', steering: 'off' };
const [pace, a, b, lapArg] = process.argv.slice(2).map(Number);
const sim = createDefaultSimulation({ ...AI_ASSISTS }, { telemetrySeconds: 1 });
const line = aiLineFor(sim.track, sim.vehicle.p);
const ai = new AiDriver(sim, line, { pace, braking: pace * 0.95, consistency: 1, aggression: 0.5, reaction: 0.2 }, 1);
ai.lightsOut();
const cmd = createCommand();
const lap = lapArg || 1;
let k = 0;
while (sim.time < 200) {
  ai.drive(cmd, [], false);
  sim.step(cmd);
  if (sim.timing.lapNumber === lap - 1 && sim.timing.timing && sim.s >= a && sim.s <= b && k++ % 25 === 0) {
    const v = sim.vehicle;
    console.log(`s ${sim.s.toFixed(0).padStart(5)} v ${(v.speed * 3.6).toFixed(0).padStart(4)} vt ${(ai.targetSpeed * 3.6).toFixed(0).padStart(4)} g${v.gear} thr ${cmd.throttle.toFixed(2)} brk ${cmd.brake.toFixed(2)} st ${cmd.steer.toFixed(2)} lat ${sim.lateral.toFixed(1).padStart(5)} line ${line.offsetAt(sim.s).toFixed(1).padStart(5)} slip ${(v.sideslip * 57.3).toFixed(1).padStart(5)} r ${v.r.toFixed(2)} tc ${v.tcFactor.toFixed(2)} ${ai.mode}`);
  }
  if (sim.timing.lapNumber >= lap) break;
}
