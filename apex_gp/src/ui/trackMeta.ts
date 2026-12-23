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
  monza: {
    country: 'Italy',
    circuit: 'Brianza Park',
    difficulty: 'Medium',
    diffLevel: 2,
    turns: 11,
    summary: 'High-speed straights and heavy chicane braking.',
  },
  mexico: {
    country: 'Mexico',
    circuit: 'Brothers Autodrome',
    difficulty: 'Hard',
    diffLevel: 3,
    turns: 17,
    summary: 'Tight technical stadium section and low-grip exits.',
  },
  silverstone: {
    country: 'Great Britain',
    circuit: 'Silver Airfield',
    difficulty: 'Medium',
    diffLevel: 2,
    turns: 18,
    summary: 'Fast sweeping S-curves that reward smooth commitment.',
  },
  sakhir: {
    country: 'Bahrain',
    circuit: 'Sakhira International',
    difficulty: 'Hard',
    diffLevel: 3,
    turns: 15,
    summary: 'Heavy braking zones and tricky double-apex corners.',
  },
  melbourne: {
    country: 'Australia',
    circuit: 'Albert Lake',
    difficulty: 'Medium',
    diffLevel: 2,
    turns: 14,
    summary: 'Smooth, fast lakeside circuit with a stop-start rhythm.',
  },
  montreal: {
    country: 'Canada',
    circuit: 'Île Dame',
    difficulty: 'Medium',
    diffLevel: 2,
    turns: 14,
    summary: 'Long straights ending in hard braking, with unforgiving walls.',
  },
  yasmarina: {
    country: 'United Arab Emirates',
    circuit: 'Yas Harbour',
    difficulty: 'Medium',
    diffLevel: 2,
    turns: 16,
    summary: 'Two long straights, a tight hotel section and a night-race feel.',
  },
  shanghai: {
    country: 'China',
    circuit: 'Jiading Dragon',
    difficulty: 'Medium',
    diffLevel: 2,
    turns: 16,
    summary: 'A snail-shell opening complex and the longest back straight on the calendar.',
  },
  sepang: {
    country: 'Malaysia',
    circuit: 'Sepa International',
    difficulty: 'Medium',
    diffLevel: 2,
    turns: 15,
    summary: 'Wide, sweeping and hot: big braking zones and fast switchbacks.',
  },
  hockenheim: {
    country: 'Germany',
    circuit: 'Hockenwald Ring',
    difficulty: 'Easy',
    diffLevel: 1,
    turns: 17,
    summary: 'Fast forest straights into a tight stadium section.',
  },
  sochi: {
    country: 'Russia',
    circuit: 'Olympic Shore',
    difficulty: 'Easy',
    diffLevel: 1,
    turns: 18,
    summary: 'Flat and flowing, with long full-throttle runs between slow corners.',
  },
  budapest: {
    country: 'Hungary',
    circuit: 'Magyar Ring',
    difficulty: 'Hard',
    diffLevel: 3,
    turns: 14,
    summary: 'Twisty and tight with few places to overtake.',
  },
  catalunya: {
    country: 'Spain',
    circuit: 'Catalan Circuit',
    difficulty: 'Medium',
    diffLevel: 2,
    turns: 14,
    summary: 'A complete test: fast sweepers, a long straight and a slow final chicane.',
  },
  zandvoort: {
    country: 'Netherlands',
    circuit: 'Zand Dunes',
    difficulty: 'Hard',
    diffLevel: 3,
    turns: 14,
    summary: 'Narrow dune-side track with flowing corners and little room for error.',
  },
  austin: {
    country: 'United States',
    circuit: 'Lone Star',
    difficulty: 'Hard',
    diffLevel: 3,
    turns: 20,
    summary: 'An esses sequence, a long back straight and a hairpin to finish it off.',
  },
  saopaulo: {
    country: 'Brazil',
    circuit: 'Inter Lagoas',
    difficulty: 'Medium',
    diffLevel: 2,
    turns: 15,
    summary: 'Short, anticlockwise and busy: constant corners with close racing.',
  },
  spielberg: {
    country: 'Austria',
    circuit: 'Styrian Ring',
    difficulty: 'Easy',
    diffLevel: 1,
    turns: 10,
    summary: 'Short lap with only a few corners and heavy braking at the end of each straight.',
  },
  spa: {
    country: 'Belgium',
    circuit: 'Francor Ardennes',
    difficulty: 'Hard',
    diffLevel: 3,
    turns: 19,
    summary: 'The longest lap: very fast sweepers through the trees (hills are not modelled).',
  },
  mumbai: {
    country: 'India',
    circuit: 'Mumbai Street',
    difficulty: 'Hard',
    diffLevel: 3,
    turns: 16,
    summary: 'Harbour front, the long sea-front bay, the sea bridge, then beside local trains and under the metro.',
  },
  sahyadri: {
    country: 'India',
    circuit: 'Sahyadri Ghats',
    difficulty: 'Hard',
    diffLevel: 3,
    turns: 15,
    summary: 'The Western Ghats in the monsoon: through the gate of Raigad, past the Devkund pool, the Kaas flowers and Malshej Ghat, down the Sandhan canyon to the sea at Sindhudurg, then home under the Dudhsagar falls.',
  },
  jaipur: {
    country: 'India',
    circuit: 'Jaipur Pink City',
    difficulty: 'Medium',
    diffLevel: 2,
    turns: 9,
    summary: 'Through the pink city gate, the bazaar and the palace of winds, round the square, then fast along the lake palace under the hill forts.',
  },
  wonders: {
    country: 'World',
    circuit: 'Seven Wonders',
    difficulty: 'Hard',
    diffLevel: 3,
    turns: 19,
    summary: 'The Wonders Ring: from the Rio beach through an Agra bazaar straight at the Taj Mahal, through the Colosseum, along the Great Wall and Petra\'s canyon, up the streets of Machu Picchu and right through the pyramid of Chichén Itzá.',
  },
  taj: {
    country: 'India',
    circuit: 'Taj Mahal Riverside',
    difficulty: 'Medium',
    diffLevel: 2,
    turns: 8,
    summary: 'Past the fort walls, over the river and along the far bank facing the Taj Mahal, then back past its great gate.',
  },
  delhi: {
    country: 'India',
    circuit: 'IIT Delhi Campus',
    difficulty: 'Hard',
    diffLevel: 3,
    turns: 14,
    summary: 'IIT Delhi campus: start under the main gate, Himadri Circle, the Wind Tunnel under the Main Building, Dogra Hall, the hostels and under the Magenta Line.',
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
