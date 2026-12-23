/**
 * Writes src/content/tracks/wonders.json: the Seven Wonders Grand Prix, an original fantasy circuit (no real
 * road) that runs through all seven at sunset: the Rio beach front under Christ the Redeemer, an old Agra bazaar,
 * straight at the Taj Mahal and round its plinth, over the river, through the Colosseum, along the top of the Great Wall, Petra's canyon,
 * past Chichén Itzá and Machu Picchu's terraces, and down the hill back to the beach.
 * Run: node tools/build-wonders.mjs
 */
import { writeFileSync } from 'node:fs';
import { cityLap } from './cityLap.mjs';

/**
 * Corners [x east, y north, corner radius] in metres, clockwise: the Wonders Ring (owner's pick 2026-12-22), a short
 * technical lap with the wonders back to back. The lap starts going west along the beach.
 */
const CORNERS = [
  [946, -1000, 77], // off the hill onto the beach front
  [-840.07, -1000, 62], // through the old bazaar, then right: the red gate and the Taj dead ahead
  [-840.07, -510, 46], [-940.07, -510, 46], // round the marble plinth
  [-940.07, -150, 90], // over the river to Rome (placed so the lap keeps its length and every later country its track s)
  [-874, 27, 50], [-1025, 183, 44], [-852, 362, 66], // the S-bend through the Colosseum
  [-408, 563, 154], [-29, 406, 132], [296, 607, 110], // the Great Wall's ridge
  [534, 563, 39], [469, 339, 33], [642, 228, 39], // Petra's canyon
  [946, 362, 66], // round Chichén Itzá
  [1162, 674, 31], // the hairpin under Machu Picchu
  [1325, 362, 66], [1216, -107, 132], [1379, -665, 99], // down past Christ the Redeemer
];
const { control, total, apex } = cityLap(CORNERS, (p) => Math.abs(p[1] + 1000) < 1 && p[0] > 446 && p[0] < 454);
const def = {
  schemaVersion: 1, id: 'wonders', name: 'Seven Wonders Grand Prix',
  description: 'Original fantasy circuit through the Seven Wonders (tools/build-wonders.mjs). Flat. Not a real road.',
  controlPoints: control, sampleSpacing: 1, width: 12.5,
  kerb: { width: 1.1, minCurvature: 0.009, extend: 10 },
  runoffSurface: 'grass', pavedRunoff: 5, gravelApron: 0, gravelZones: [],
  barrierOffset: 16, startFinishS: 0, sectorS: [2500, 5000], gridOffset: 40,
  pit: { entryS: -300, exitS: 255, wallRight: 10, fastLane: 4.6, workLane: 6.2, boxCount: 10, boxSpacing: 22, firstBoxS: -125, speedKph: 80, blend: 80 },
};
writeFileSync(new URL('../src/content/tracks/wonders.json', import.meta.url), JSON.stringify(def, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]') + '\n');
console.log(`${control.length} points, ${total.toFixed(0)} m; corners at track s:`, apex);
