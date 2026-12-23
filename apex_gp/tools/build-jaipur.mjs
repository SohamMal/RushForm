/**
 * Writes src/content/tracks/jaipur.json: an original street circuit (not a surveyed road) through a pink
 * walled city: a boulevard past the museum, through the city gate, the bazaar and the palace of winds,
 * round the square, past the observatory, out along the lake palace with the hill forts behind.
 * Run: node tools/build-jaipur.mjs
 */
import { writeFileSync } from 'node:fs';
import { cityLap } from './cityLap.mjs';

/** Street corners [x east, y north, corner radius] in metres, clockwise; the lap starts going south. */
const CORNERS = [
  [0, 1050, 60], // off the lake road onto the boulevard
  [0, -250, 42], // through the city gate, west into the bazaar
  [-520, -250, 30], // the square: north past the palace of winds
  [-520, 170, 34], [-900, 170, 40], // west past the observatory and the palace gate
  [-900, 700, 70], // out through the north gate
  [-760, 1250, 260], [-260, 1380, 175], // along the lake
];
const { control, total, apex } = cityLap(CORNERS, (p) => Math.abs(p[0]) < 2 && p[1] < 560 && p[1] > 548);
const def = {
  schemaVersion: 1, id: 'jaipur', name: 'Jaipur Pink City Circuit',
  description: 'Original street circuit inspired by Jaipur (tools/build-jaipur.mjs). Flat. Not a surveyed road layout.',
  controlPoints: control, sampleSpacing: 1, width: 12.5,
  kerb: { width: 1.1, minCurvature: 0.009, extend: 10 },
  runoffSurface: 'grass', pavedRunoff: 5, gravelApron: 0, gravelZones: [],
  barrierOffset: 16, startFinishS: 0, sectorS: [1500, 3000], gridOffset: 40,
  pit: { entryS: -300, exitS: 290, wallRight: 10, fastLane: 4.6, workLane: 6.2, boxCount: 10, boxSpacing: 22, firstBoxS: -125, speedKph: 80, blend: 80 },
};
writeFileSync(new URL('../src/content/tracks/jaipur.json', import.meta.url), JSON.stringify(def, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]') + '\n');
console.log(`${control.length} points, ${total.toFixed(0)} m; corners at track s:`, apex);
