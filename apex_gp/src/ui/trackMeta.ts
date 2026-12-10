import { loadTrack, type TrackId } from '../sim/factory';

export interface TrackMeta {
  country: string;
  circuit: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  diffLevel: 1 | 2 | 3;
  turns: number;
  summary: string;
}

export const TRACK_META: Record<TrackId, TrackMeta> = {
  frostfall: { country: 'Alpine Forest', circuit: 'Frostfall Pass', difficulty: 'Medium', diffLevel: 2, turns: 9, summary: 'Packed snow and sweeping forest bends.' },
  monza: {
    country: 'Italy',
    circuit: 'Parco Reale',
    difficulty: 'Medium',
    diffLevel: 2,
    turns: 11,
    summary: 'High-speed straights and heavy chicane braking.',
  },
  mexico: {
    country: 'Mexico',
    circuit: 'Valle Alto',
    difficulty: 'Hard',
    diffLevel: 3,
    turns: 17,
    summary: 'Tight technical stadium section and low-grip exits.',
  },
  silverstone: {
    country: 'Great Britain',
    circuit: 'Ashby Fields',
    difficulty: 'Medium',
    diffLevel: 2,
    turns: 18,
    summary: 'Fast sweeping S-curves that reward smooth commitment.',
  },
  sakhir: {
    country: 'Bahrain',
    circuit: 'Sahra International',
    difficulty: 'Hard',
    diffLevel: 3,
    turns: 15,
    summary: 'Heavy braking zones and tricky double-apex corners.',
  },
  'kestrel-park': {
    country: 'Test',
    circuit: 'Kestrel Park',
    difficulty: 'Easy',
    diffLevel: 1,
    turns: 8,
    summary: 'Test circuit.',
  },
};

const svgCache = new Map<TrackId, string>();

/** Build a clean 2D SVG circuit map from the track's centerline, with a start/finish marker. */
export function trackMapSvg(id: TrackId): string {
  const cached = svgCache.get(id);
  if (cached) return cached;

  const track = loadTrack(id);
  const steps = 140;
  const pts: { x: number; y: number }[] = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < steps; i++) {
    const p = track.poseAt((i / steps) * track.length, 0);
    const x = p.x;
    const y = -p.y; // north-up
    pts.push({ x, y });
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const w = 240;
  const h = 150;
  const pad = 16;
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanY);
  const ox = (w - spanX * scale) / 2 - minX * scale;
  const oy = (h - spanY * scale) / 2 - minY * scale;

  const mapPt = (p: { x: number; y: number }) => ({
    x: +(p.x * scale + ox).toFixed(1),
    y: +(p.y * scale + oy).toFixed(1),
  });

  const mapped = pts.map(mapPt);
  const d = mapped.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ') + ' Z';
  const start = mapped[0];
  const next = mapped[1];
  const dx = next.x - start.x;
  const dy = next.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  // Perpendicular tick for the start/finish line.
  const nx = (-dy / len) * 6;
  const ny = (dx / len) * 6;

  const svg = [
    `<svg class="tm-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${TRACK_META[id].country} circuit map">`,
    `  <path d="${d}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"/>`,
    `  <path d="${d}" fill="none" stroke="#d7ff3f" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`,
    `  <line x1="${(start.x - nx).toFixed(1)}" y1="${(start.y - ny).toFixed(1)}" x2="${(start.x + nx).toFixed(1)}" y2="${(start.y + ny).toFixed(1)}" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/>`,
    `  <circle cx="${start.x}" cy="${start.y}" r="3.5" fill="#ff4d4d" stroke="#ffffff" stroke-width="1.2"/>`,
    '</svg>',
  ].join('');
  svgCache.set(id, svg);
  return svg;
}

export function trackLengthKm(id: TrackId): string {
  return (loadTrack(id).length / 1000).toFixed(2);
}
