/** Versioned, data-driven track definition (JSON). Validated at load. */
export interface TrackZone { from: number; to: number; side: 'left' | 'right' | 'both' }

export interface TrackDefinition {
  schemaVersion: 1;
  id: string;
  name: string;
  description?: string;
  /** Closed centreline control points [x, y, z?] in metres, physics world frame (+X east, +Y north, +Z up). */
  controlPoints: number[][];
  /** Resample spacing of the centreline in metres. */
  sampleSpacing: number;
  /** Asphalt width (m). */
  width: number;
  /** Kerbs are placed where |curvature| >= minCurvature (1/m), extended by `extend` m either side. */
  kerb: { width: number; minCurvature: number; extend: number };
  /** Default runoff surface between kerb and barrier. */
  runoffSurface: 'grass' | 'gravel' | 'asphalt';
  /**
   * Width (m) of the paved, painted run-off behind the kerbs, wherever there is a kerb and no gravel
   * trap. Optional: default 5 m, 0 = none. Capped so at least 1.5 m of grass stays at the barrier.
   */
  pavedRunoff?: number;
  /**
   * Width (m) of a paved apron between the kerb's outer edge and each gravel trap. Optional: default 0
   * (the trap starts at the track edge). Capped so at least 4 m of gravel remains.
   */
  gravelApron?: number;
  /** Gravel traps, by arc length from the start/finish line (m). */
  gravelZones: TrackZone[];
  /** Barrier distance from centreline (m). */
  barrierOffset: number;
  /** Raw spline arc length (m) at which the start/finish line sits. All other s values are relative to it. */
  startFinishS: number;
  /** Sector gate positions (m after the start/finish line), ascending. */
  sectorS: number[];
  /** Reset position: metres before the start/finish line. */
  gridOffset: number;
}

export function validateTrackDefinition(raw: unknown): TrackDefinition {
  const d = raw as TrackDefinition;
  const fail = (m: string): never => { throw new Error(`Invalid track definition: ${m}`); };
  if (!d || typeof d !== 'object') fail('not an object');
  if (d.schemaVersion !== 1) fail(`unsupported schemaVersion ${String(d.schemaVersion)}`);
  if (typeof d.id !== 'string' || !d.id) fail('id');
  if (!Array.isArray(d.controlPoints) || d.controlPoints.length < 4) fail('controlPoints needs >= 4 points');
  for (const p of d.controlPoints) if (!Array.isArray(p) || p.length < 2 || !p.every(Number.isFinite)) fail('controlPoint must be [x,y(,z)]');
  if (!(d.width > 4 && d.width < 40)) fail('width');
  if (!(d.barrierOffset > d.width / 2 + 1)) fail('barrierOffset must exceed half width + 1 m');
  if (!(d.sampleSpacing > 0.2 && d.sampleSpacing <= 5)) fail('sampleSpacing');
  if (!Array.isArray(d.sectorS)) fail('sectorS');
  for (let i = 1; i < d.sectorS.length; i++) if (!(d.sectorS[i] > d.sectorS[i - 1])) fail('sectorS must ascend');
  if (!(d.gridOffset >= 0)) fail('gridOffset');
  if (d.pavedRunoff !== undefined && !(d.pavedRunoff >= 0 && d.pavedRunoff <= 20)) fail('pavedRunoff');
  if (d.gravelApron !== undefined && !(d.gravelApron >= 0 && d.gravelApron <= 15)) fail('gravelApron');
  return d;
}
