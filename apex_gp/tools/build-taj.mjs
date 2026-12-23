/**
 * Writes src/content/tracks/taj.json: an original circuit (not a surveyed road) round the Taj Mahal at sunrise:
 * past the fort walls, over the river, along the far bank facing the tomb across the water, back over the
 * second bridge, through the old quarter and along the garden wall past the great gate.
 * Run: node tools/build-taj.mjs
 */
import { writeFileSync } from 'node:fs';
import { cityLap } from './cityLap.mjs';

/** Street corners [x east, y north, corner radius] in metres, clockwise; the lap starts going south. */
const CORNERS = [
  [-680, 640, 70], // off the first bridge onto the far bank
  [-250, 705, 280], [300, 665, 280], // the far bank: the tomb across the water on the right
  [720, 715, 70], // onto the second bridge
  [770, 110, 70], // the old quarter
  [720, -330, 50], // along the garden wall, past the great gate
  [-680, -330, 55], // north past the fort
];
const { control, total, apex } = cityLap(CORNERS, (p) => Math.abs(p[0] + 680) < 2 && p[1] > 34 && p[1] < 46);
const def = {
  schemaVersion: 1, id: 'taj', name: 'Taj Mahal Riverside Circuit',
  description: 'Original circuit around the Taj Mahal, Agra (tools/build-taj.mjs). Flat. Not a surveyed road layout.',
  controlPoints: control, sampleSpacing: 1, width: 12.5,
  kerb: { width: 1.1, minCurvature: 0.009, extend: 10 },
  runoffSurface: 'grass', pavedRunoff: 5, gravelApron: 0, gravelZones: [],
  barrierOffset: 16, startFinishS: 0, sectorS: [1550, 3100], gridOffset: 40,
  pit: { entryS: -300, exitS: 255, wallRight: 10, fastLane: 4.6, workLane: 6.2, boxCount: 10, boxSpacing: 22, firstBoxS: -125, speedKph: 80, blend: 80 },
};
writeFileSync(new URL('../src/content/tracks/taj.json', import.meta.url), JSON.stringify(def, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]') + '\n');
console.log(`${control.length} points, ${total.toFixed(0)} m; corners at track s:`, apex);
