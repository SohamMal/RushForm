/**
 * Replay-fidelity report (see tools/replayFidelity.ts).
 * Usage: vite-node tools/replay-fidelity.ts -- [monza|kestrel-park] [abs level] [pace] [lead s] [abs = boundary inside an ABS intervention]
 */
import type { AssistLevel } from '../src/sim/commands';
import type { TrackId } from '../src/sim/factory';
import { fidelityRun } from './replayFidelity';

const args = process.argv.slice(2).filter((a) => a !== '--');
const r = fidelityRun((args[0] ?? 'monza') as TrackId, (args[1] ?? 'low') as AssistLevel, 2, Number(args[2] ?? 0.95), Number(args[3] ?? 0.3), args[4] === 'abs');
console.log(`boundary t ${r.boundaryT.toFixed(2)} s at ${r.speed.toFixed(0)} km/h, ABS cycling at boundary: ${r.absCycling}; errors vs reference (max over horizon)`);
console.log('  variant'.padEnd(58) + 'pos@0.5s  pos@1s   pos@2s   |dBeta|  |dSpeed|');
for (const e of r.results) console.log(`  ${e.name.padEnd(56)}${e.pos05.toExponential(1).padStart(8)} ${e.pos1.toExponential(1).padStart(8)} ${e.pos2.toExponential(1).padStart(8)} ${e.beta.toFixed(3).padStart(8)}° ${e.speed.toFixed(3).padStart(8)}`);
