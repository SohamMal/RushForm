/**
 * Does the pit building (s -330..10 on the right, out to barrier + 31 m; see buildPits in
 * render/track/scenery.ts) or the start gantry come within a barrier of another part of the circuit?
 * Run: npx vite-node tools/pit-clash.ts
 */
import { createProjection } from '../src/sim/track/trackModel';
import { RACE_TRACKS, loadTrack } from '../src/sim/factory';

for (const id of RACE_TRACKS) {
  const t = loadTrack(id).fork(), B = t.def.barrierOffset, pr = createProjection();
  let worst = Infinity, at = '';
  for (let s = -400; s <= 90; s += 2) {
    for (let lat = B + 0.35; lat <= B + 31; lat += 1) {
      const p = t.poseAt(s, -lat);
      t.project(p.x, p.y, pr);
      let ds = Math.abs(t.wrapS(pr.s) - t.wrapS(s)); ds = Math.min(ds, t.length - ds);
      if (ds < 120) continue; // the pit straight itself
      const clear = Math.abs(pr.lateral) - B;
      if (clear < worst) { worst = clear; at = `pit s=${s} lat=${lat.toFixed(0)} near track s=${t.wrapS(pr.s).toFixed(0)}`; }
    }
  }
  console.log(`${id.padEnd(12)} closest other section: ${worst === Infinity ? 'none' : `${worst.toFixed(1)} m outside its barrier (${at})`}`);
}
