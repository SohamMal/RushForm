/**
 * Writes src/content/tracks/sahyadri.json: the Sahyadri Ghat Circuit, an original circuit (no real road) through
 * the sights of the Western Ghats in the monsoon. Run: node tools/build-sahyadri.mjs
 */
import { writeFileSync } from 'node:fs';
import { cityLap } from './cityLap.mjs';
/** Corners [x east, y north, corner radius] in metres, clockwise; the lap starts going west under the fort. */
const CORNERS = [[1420, 0, 40], [-600, 0, 60], [-640, 300, 45], [-180, 330, 24], [-560, 530, 24], [-120, 800, 110], [330, 840, 260], [540, 620, 150], [780, 600, 175], [930, 830, 75], [1760, 850, 28], [1700, 600, 55], [1430, 640, 70], [1330, 400, 80], [1560, 240, 40]];
const { control, total, apex } = cityLap(CORNERS, (p) => Math.abs(p[1]) < 1 && p[0] > 697 && p[0] < 705);
const def = {
  schemaVersion: 1, id: 'sahyadri', name: 'Sahyadri Ghat Circuit', description: 'Original circuit in the Western Ghats (tools/build-sahyadri.mjs). Flat. Not a real road.',
  controlPoints: control, sampleSpacing: 1, width: 12.5, kerb: { width: 1.1, minCurvature: 0.009, extend: 10 },
  runoffSurface: 'grass', pavedRunoff: 3, gravelApron: 0, gravelZones: [], barrierOffset: 13, startFinishS: 0, sectorS: [2150, 4300], gridOffset: 40,
  pit: { entryS: -300, exitS: 255, wallRight: 10, fastLane: 4.6, workLane: 6.2, boxCount: 10, boxSpacing: 22, firstBoxS: -125, speedKph: 80, blend: 80 },
};
writeFileSync(new URL('../src/content/tracks/sahyadri.json', import.meta.url), JSON.stringify(def, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]') + '\n');
console.log(`${control.length} points, ${total.toFixed(0)} m; corners at track s:`, apex);
