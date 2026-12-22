/**
 * Writes src/content/tracks/wonders.json: the Seven Wonders Grand Prix, an original fantasy circuit (no real
 * road) that runs through all seven at sunset: the Rio beach front under Christ the Redeemer, a marble tunnel
 * under the Taj Mahal, over the river, through the Colosseum, along the top of the Great Wall, Petra's canyon,
 * past Chichén Itzá and Machu Picchu's terraces, and down the hill back to the beach.
 * Run: node tools/build-wonders.mjs
 */
import { writeFileSync } from 'node:fs';
import { cityLap } from './cityLap.mjs';

/** Corners [x east, y north, corner radius] in metres, clockwise; the lap starts going west along the beach. */
const CORNERS = [
  [1500, -1000, 80], // down the hill onto the beach front
  [-950, -1000, 70], // out of the tunnel under the Taj: north over the river
  [-1000, 40, 60], [-900, 170, 60], // the S-bend inside the Colosseum
  [-950, 700, 90], // up onto the Great Wall
  [-300, 760, 300], [250, 700, 300], // along the top of the wall
  [650, 700, 55], [770, 520, 40], [660, 380, 40], // Petra: the canyon
  [830, 220, 55], // round the Treasury
  [1150, 300, 110], // past Chichén Itzá
  [1500, 320, 90], // Machu Picchu, then down past Christ the Redeemer
];
const { control, total, apex } = cityLap(CORNERS, (p) => Math.abs(p[1] + 1000) < 1 && p[0] > 697 && p[0] < 705);
const def = {
  schemaVersion: 1, id: 'wonders', name: 'Seven Wonders Grand Prix',
  description: 'Original fantasy circuit through the Seven Wonders (tools/build-wonders.mjs). Flat. Not a real road.',
  controlPoints: control, sampleSpacing: 1, width: 12.5,
  kerb: { width: 1.1, minCurvature: 0.009, extend: 10 },
  runoffSurface: 'grass', pavedRunoff: 5, gravelApron: 0, gravelZones: [],
  barrierOffset: 16, startFinishS: 0, sectorS: [2600, 5000], gridOffset: 40,
  pit: { entryS: -300, exitS: 255, wallRight: 10, fastLane: 4.6, workLane: 6.2, boxCount: 10, boxSpacing: 22, firstBoxS: -125, speedKph: 80, blend: 80 },
};
writeFileSync(new URL('../src/content/tracks/wonders.json', import.meta.url), JSON.stringify(def, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]') + '\n');
console.log(`${control.length} points, ${total.toFixed(0)} m; corners at track s:`, apex);
