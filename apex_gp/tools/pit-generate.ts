/**
 * Fit a pit lane to every circuit that has none, on the straight around its start line, and write it into the
 * track file. Monza's hand-made lane is the model; shorter straights get shorter roads and closer boxes.
 * Run: npx vite-node tools/pit-generate.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { RACE_TRACKS, loadTrack } from '../src/sim/factory';
import { createProjection } from '../src/sim/track/trackModel';

for (const id of RACE_TRACKS) {
  const t = loadTrack(id).fork(), d = t.def;
  if (d.pit) continue;
  const heading = (s: number) => t.poseAt(t.wrapS(s), 0).heading;
  const straight = (s: number) => {
    let k = heading(s + 10) - heading(s);
    while (k > Math.PI) k -= 2 * Math.PI;
    while (k < -Math.PI) k += 2 * Math.PI;
    return Math.abs(k) < 10 / 150; // radius over 150 m
  };
  let from = 0, to = 0;
  while (from > -700 && straight(from - 10)) from -= 10;
  while (to < 700 && straight(to)) to += 10;
  // Search for the longest lane that keeps off gravel traps and whose garages are clear of other parts of the circuit.
  const pr = createProjection(), B = d.barrierOffset;
  const wallRight = Math.max(10, Math.ceil((d.width / 2 + 3) * 10) / 10);
  const garage = wallRight + 0.4 + 4.6 + 6.2;
  const gravelAt = (s: number) => d.gravelZones.some((z) => z.side !== 'left' && (() => {
    const w = t.wrapS(s + d.startFinishS);
    return z.from <= z.to ? w >= z.from && w <= z.to : w >= z.from || w <= z.to;
  })());
  // Clearance beside each 5 m of the straight, measured once: projecting onto the whole circuit is slow.
  const known = new Map<number, number>();
  const beside = (k: number) => {
    let worst = known.get(k);
    if (worst !== undefined) return worst;
    worst = 99;
    const s = k * 5;
    for (let lat = garage; lat <= garage + 22; lat += 3) {
      const p = t.poseAt(t.wrapS(s), -lat);
      t.project(p.x, p.y, pr);
      let ds = Math.abs(t.wrapS(pr.s) - t.wrapS(s));
      ds = Math.min(ds, t.length - ds);
      if (ds > 120) worst = Math.min(worst, Math.abs(pr.lateral) - B);
    }
    known.set(k, worst);
    return worst;
  };
  const clearance = (g0: number, g1: number) => {
    let worst = 99;
    for (let k = Math.floor((g0 - 10) / 5); k <= Math.ceil((g1 + 10) / 5); k++) worst = Math.min(worst, beside(k));
    return worst;
  };
  const gravelLength = (a: number, b: number) => { let n = 0; for (let s = a; s <= b; s += 5) if (gravelAt(s)) n += 5; return n; };
  const lo = from + 5, hi = to - 5;
  let best: { score: number; entryS: number; length: number; blend: number; boxSpacing: number; firstBoxS: number; clear: number; gravel: number } | null = null;
  for (let length = Math.min(660, Math.floor((hi - lo) / 10) * 10); length >= 440; length -= 10) {
    const blend = length >= 620 ? 90 : length >= 540 ? 80 : 70;
    for (const boxSpacing of [22, 19, 16]) {
      const span = 9 * boxSpacing;
      if (span > length - 2 * blend - 50) continue;
      for (let entryS = lo; entryS <= hi - length; entryS += 10) {
        const gravel = gravelLength(entryS, entryS + length);
        const centre = entryS + length / 2 - span / 2, slack = (length - 2 * blend - span) / 2 - 25;
        for (let off = -Math.floor(slack / 10) * 10; off <= slack; off += 10) {
          const firstBoxS = Math.round(centre + off);
          const clear = clearance(firstBoxS - boxSpacing / 2, firstBoxS + span + boxSpacing / 2);
          const score = (clear >= 1 ? 100000 : clear * 100) - gravel * 20 + length * 2 + boxSpacing * 5 - Math.abs(entryS + 330) * 0.1 - Math.abs(off) * 0.05;
          if (!best || score > best.score) best = { score, entryS, length, blend, boxSpacing, firstBoxS, clear, gravel };
        }
      }
    }
  }
  if (!best) throw new Error(`${id}: straight too short (${from}..${to})`);
  const { entryS, length, blend, boxSpacing, firstBoxS } = best, exitS = entryS + length;
  const pit = { entryS, exitS, wallRight, fastLane: 4.6, workLane: 6.2, boxCount: 10, boxSpacing, firstBoxS, speedKph: 80, blend };
  const file = `src/content/tracks/${id}.json`, raw = readFileSync(file, 'utf8'), nl = raw.includes('\r\n') ? '\r\n' : '\n';
  const out = raw.replace(/("gridOffset": *[\d.]+)/, `$1,${nl}  "pit": ${JSON.stringify(pit)}`);
  if (out === raw) throw new Error(`${id}: no gridOffset line`);
  writeFileSync(file, out);
  console.log(id.padEnd(12), `${entryS}..${exitS} boxes ${firstBoxS}+9x${boxSpacing} clear ${best.clear.toFixed(1)} gravel ${best.gravel} m`);
}
