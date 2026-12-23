import { MUMBAI_NIGHT } from './mumbaiNight';
/**
 * The look of each circuit (visual only): sky and light, ground, vegetation, horizon and crowd.
 * Landmarks are in venue.ts and monza.ts. All names and structures are our own; no real brands.
 */
export interface SkyTheme {
  /** Sun elevation and azimuth (degrees), colour and intensity. At night this is the floodlighting. */
  elevation: number; azimuth: number; sun: number; sunIntensity: number;
  /** Horizon haze: fog colour and the bottom of the sky. */
  haze: number;
  fogNear: number; fogFar: number;
  /** Gradient sky dome; without it the physical daytime sky is used. */
  dome?: { zenith: number; mid: number; glow: number; clouds: number; cloudColour: number; stars?: boolean; /** Layered evening cloud lit from below (0-1), in place of the streaks. */ evening?: number; /** Night over a lit city (0-1). */ city?: number; /** Share of tall heaped fair-weather clouds (0-1). */ heaped?: number; /** Milky Way, bright stars and falling stars (0-1). */ galaxy?: number };
  /** Physical sky settings (daytime themes). */
  turbidity: number; clouds: number;
  /** Hemisphere fill: sky colour, ground colour, intensity. */
  fill: [number, number, number];
}

export type Ground = 'grass' | 'dry' | 'sand' | 'dune' | 'city';

export interface VenueTheme {
  sky: SkyTheme;
  /** Other skies along the lap, in track order: light and weather blend from each to the next (all need a dome). */
  climate?: { s: number; sky: SkyTheme }[];
  ground: Ground;
  /** Woodland behind the barriers: trees per 1/16 lap, their mix (shares) and how far back they reach. */
  trees: { perSector: number; broad: number; pine: number; palm: number; bush: number; depth: number };
  /** The original scattered parkland trees. */
  parkland: number;
  /** Hills beyond the circuit: height (m) and the number of trees on them. */
  hills: number; hillForest: number;
  treeline: boolean;
  /** Street circuit on grass: one short stand, the venue file builds the rest. */
  street?: boolean;
  /** Floodlit night race: dark surroundings, lit road. */
  night?: boolean;
  /** Stretches [from, to, side] with only the low wall, no catch fence, so a view stays open. */
  openViews?: [number, number, 1 | -1][];
  /** The main grandstand's stretch [s0, s1] when the usual 520 m one would hide a view (the sea at the Wonders beach). */
  mainStand?: [number, number];
  /** No walls, catch fences, tyre walls or fence posts drawn (the physics barrier line is unchanged). */
  noBarriers?: boolean;
  /** Stretch [from, to] of natural scenery: no circuit footbridge there. */
  wild?: [number, number];
  /** Stretches [from, to, side] with a low kerb and railings in place of the advertising wall (visual only). */
  railings?: [number, number, 1 | -1][];
  /** Monsoon: rain-soaked road with real reflections, drizzle and tyre spray (visual only, wet.ts). */
  wet?: boolean;
  /** Stretches [from, to] where railings are only a low stone edge, so nothing blocks the view (visual only). */
  lowEdge?: [number, number][];
  /** Low black-and-white painted stone parapet, as on ghat roads, in place of the advertising wall (visual only). */
  parapet?: boolean;
  /** Home-crowd colour (column of the crowd atlas: 0 red, 1 white, 2 green, 3 navy, 6 orange) and share. */
  crowd?: [number, number];
}

const day = (over: Partial<SkyTheme> = {}): SkyTheme => ({
  elevation: 42, azimuth: -135, sun: 0xfff0d8, sunIntensity: 3.1, haze: 0xbfd0de, fogNear: 60, fogFar: 2000,
  turbidity: 5, clouds: 0.32, fill: [0xd6e6ff, 0x55623f, 0.25], ...over,
});

const sunset = (over: Partial<SkyTheme> = {}): SkyTheme => day({
  elevation: 13, azimuth: -100, sun: 0xffb574, sunIntensity: 3.0, haze: 0xe9b48e, fogNear: 80, fogFar: 2400,
  dome: { zenith: 0x2f4a86, mid: 0xa7799a, glow: 0xffb35e, clouds: 0.45, cloudColour: 0xffc7a0 },
  fill: [0xb9b0e0, 0x6a4a36, 0.6], ...over,
});

const night = (over: Partial<SkyTheme> = {}): SkyTheme => day({
  elevation: 58, sun: 0xe6efff, sunIntensity: 2.3, haze: 0x1a2038, fogNear: 120, fogFar: 2600,
  dome: { zenith: 0x02040c, mid: 0x0b1230, glow: 0x33294f, clouds: 0, cloudColour: 0x000000, stars: true },
  fill: [0x8ea0d8, 0x40382c, 0.55], ...over,
});

const overcast = (over: Partial<SkyTheme> = {}): SkyTheme => day({
  elevation: 46, sun: 0xeef1f4, sunIntensity: 1.9, haze: 0xb4bec6, fogFar: 1800,
  dome: { zenith: 0x7f93a8, mid: 0xaab7c2, glow: 0xd8dde0, clouds: 0.85, cloudColour: 0xe4e8ec },
  fill: [0xdde6ee, 0x55603f, 0.75], ...over,
});

const trees = (perSector: number, broad: number, pine: number, palm: number, bush: number, depth = 34) => ({ perSector, broad, pine, palm, bush, depth });

export const VENUES: Record<string, VenueTheme> = {
  monza: { sky: day(), ground: 'grass', trees: trees(190, 0.86, 0.14, 0, 0), parkland: 1500, hills: 150, hillForest: 16000, treeline: true, crowd: [0, 0.6] },
  mexico: { sky: day({ haze: 0xd8cdb8, turbidity: 7, clouds: 0.22 }), ground: 'dry', trees: trees(55, 0.75, 0.1, 0.15, 0), parkland: 500, hills: 190, hillForest: 6000, treeline: false, crowd: [2, 0.45] },
  silverstone: { sky: overcast(), ground: 'grass', trees: trees(14, 0.6, 0.1, 0, 0.3), parkland: 350, hills: 25, hillForest: 2500, treeline: true, crowd: [3, 0.4] },
  sakhir: { sky: night(), ground: 'sand', trees: trees(26, 0, 0, 0.6, 0.4), parkland: 0, hills: 30, hillForest: 0, treeline: false, night: true, crowd: [1, 0.45] },
  melbourne: { sky: day({ elevation: 34, haze: 0xc4dbee, turbidity: 3, clouds: 0.25 }), ground: 'grass', trees: trees(90, 0.8, 0.05, 0.15, 0), parkland: 900, hills: 0, hillForest: 0, treeline: false },
  montreal: { sky: day({ haze: 0xbdd2e4, turbidity: 3.5, clouds: 0.4 }), ground: 'grass', trees: trees(130, 0.7, 0.3, 0, 0, 24), parkland: 700, hills: 0, hillForest: 0, treeline: false },
  yasmarina: { sky: sunset({ elevation: 9, haze: 0x8d7398, sun: 0xffc39a, sunIntensity: 2.4, dome: { zenith: 0x0c1440, mid: 0x54407a, glow: 0xff8a6a, clouds: 0.2, cloudColour: 0xd98ab0, stars: true } }), ground: 'sand', trees: trees(30, 0, 0, 0.8, 0.2), parkland: 0, hills: 0, hillForest: 0, treeline: false, night: true, crowd: [1, 0.4] },
  shanghai: { sky: overcast({ haze: 0xbfc0bb, fogFar: 1700 }), ground: 'grass', trees: trees(40, 0.8, 0.2, 0, 0), parkland: 700, hills: 0, hillForest: 0, treeline: true, crowd: [0, 0.45] },
  sepang: { sky: day({ elevation: 55, haze: 0xc6d6da, turbidity: 6, clouds: 0.55 }), ground: 'grass', trees: trees(150, 0.5, 0, 0.5, 0), parkland: 1200, hills: 90, hillForest: 14000, treeline: true },
  hockenheim: { sky: day({ elevation: 38, clouds: 0.45 }), ground: 'grass', trees: trees(200, 0.15, 0.85, 0, 0, 40), parkland: 900, hills: 30, hillForest: 16000, treeline: true, crowd: [1, 0.3] },
  sochi: { sky: sunset({ elevation: 17, haze: 0xd9bcae, azimuth: -60 }), ground: 'grass', trees: trees(28, 0.4, 0.1, 0.5, 0), parkland: 200, hills: 0, hillForest: 0, treeline: false, crowd: [1, 0.35] },
  budapest: { sky: day({ elevation: 50, sun: 0xffe7bd, haze: 0xd5d2c0, turbidity: 7, clouds: 0.2 }), ground: 'dry', trees: trees(110, 0.85, 0.15, 0, 0), parkland: 800, hills: 120, hillForest: 14000, treeline: true, crowd: [6, 0.35] },
  catalunya: { sky: day({ elevation: 46, haze: 0xc9d8e6, turbidity: 3, clouds: 0.15 }), ground: 'dry', trees: trees(75, 0.25, 0.65, 0.1, 0), parkland: 600, hills: 80, hillForest: 7000, treeline: false, crowd: [0, 0.35] },
  zandvoort: { sky: day({ elevation: 30, haze: 0xcfdbe2, turbidity: 4, clouds: 0.5 }), ground: 'dune', trees: trees(45, 0, 0.05, 0, 0.95, 40), parkland: 0, hills: 0, hillForest: 0, treeline: false, crowd: [6, 0.85] },
  austin: { sky: sunset({ elevation: 18, haze: 0xe6c29c, azimuth: -70 }), ground: 'dry', trees: trees(45, 0.55, 0, 0, 0.45), parkland: 250, hills: 45, hillForest: 2500, treeline: false, crowd: [0, 0.3] },
  saopaulo: { sky: overcast({ sunIntensity: 2.3, haze: 0xb9bfc4, dome: { zenith: 0x5f7896, mid: 0x9aabbd, glow: 0xe8dcc8, clouds: 0.75, cloudColour: 0xd5d9de } }), ground: 'grass', trees: trees(70, 0.6, 0, 0.4, 0), parkland: 500, hills: 55, hillForest: 3000, treeline: false, crowd: [2, 0.35] },
  spielberg: { sky: day({ elevation: 36, haze: 0xbcd3ea, turbidity: 2.5, clouds: 0.35 }), ground: 'grass', trees: trees(50, 0.2, 0.8, 0, 0), parkland: 350, hills: 190, hillForest: 16000, treeline: false, crowd: [6, 0.5] },
  spa: { sky: overcast({ haze: 0x9fadb2, fogNear: 40, fogFar: 1400, sunIntensity: 1.7 }), ground: 'grass', trees: trees(230, 0.2, 0.8, 0, 0, 46), parkland: 900, hills: 170, hillForest: 22000, treeline: true, crowd: [6, 0.35] },
};

// India universe.
VENUES.mumbai = { sky: sunset({ elevation: 6.5, azimuth: -148, sun: 0xffbd88, sunIntensity: 5.4, haze: 0x9a989f, fogNear: 50, fogFar: 2300, dome: { zenith: 0x3d6290, mid: 0xc3a48e, glow: 0xff7a2c, clouds: 0, cloudColour: 0xffa868, evening: 1 }, fill: [0xb4c2da, 0x77736c, 1.4] }), ground: 'city', railings: [[640, 925, 1], [2095, 3815, 1], [3400, 3815, -1]], openViews: [[640, 925, 1], [1150, 1250, 1], [1500, 1600, 1], [2090, 3820, 1], [3400, 3815, -1]], trees: trees(0, 0, 0, 0, 0), parkland: 0, hills: 0, hillForest: 0, treeline: false, crowd: [6, 0.35] };
if (MUMBAI_NIGHT) VENUES.mumbai = { ...VENUES.mumbai, sky: sunset({ elevation: 24, azimuth: -150, sun: 0xb4c0d8, sunIntensity: 0.26, haze: 0x2a2523, fogNear: 40, fogFar: 2000, dome: { zenith: 0x060a18, mid: 0x14171f, glow: 0x232629, clouds: 0, cloudColour: 0x6b4436, city: 1 }, fill: [0x4c5568, 0x54422f, 1.15] }) };

// Sahyadri: a monsoon evening, the sun breaking in low under the rain clouds, straight ahead over the lake.
VENUES.sahyadri = { sky: sunset({ elevation: 13, azimuth: -68, sun: 0xffd9ae, sunIntensity: 2.7, haze: 0xb4b8bc, fogNear: 180, fogFar: 3300, dome: { zenith: 0x3f4f66, mid: 0x7f8797, glow: 0xffb066, clouds: 0.8, cloudColour: 0xa9a6ad }, fill: [0xc9d6e8, 0x5a6a48, 1.7] }), ground: 'grass', street: true, wet: true, parapet: true, lowEdge: [[1125, 1402], [3385, 3930]], railings: [[1125, 1402, 1], [1125, 1352, -1], [3385, 3930, 1], [4125, 4872, 1], [4125, 4872, -1]], openViews: [[0, 9999, 1], [0, 9999, -1]], trees: trees(0, 0, 0, 0, 0), parkland: 0, hills: 0, hillForest: 0, treeline: false, crowd: [6, 0.5] };
// Jaipur: clear golden morning, low sun from the east, warm dusty haze.
VENUES.jaipur = { sky: day({ elevation: 24, azimuth: 110, sun: 0xffe2b8, sunIntensity: 2.9, haze: 0xead8bc, turbidity: 5, fogNear: 250, fogFar: 4200, dome: { zenith: 0x4f86c8, mid: 0x9cc0de, glow: 0xffe4b8, clouds: 0.3, cloudColour: 0xfff4e6 }, fill: [0xd8e2f4, 0x8a6a48, 0.65] }), ground: 'city', openViews: [[2600, 3700, 1]], railings: [[2650, 3600, 1]], trees: trees(0, 0, 0, 0, 0), parkland: 0, hills: 0, hillForest: 0, treeline: false, crowd: [6, 0.35] };
// Taj Mahal: sunrise with soft pink haze over the river.
VENUES.taj = { sky: sunset({ elevation: 8, azimuth: 80, sun: 0xffc290, sunIntensity: 2.8, haze: 0xeac0b0, fogNear: 200, fogFar: 3400, dome: { zenith: 0x5a74b0, mid: 0xc9a3b6, glow: 0xffc488, clouds: 0.35, cloudColour: 0xffd6c0 }, fill: [0xd0c8f0, 0x6a5a48, 0.75] }), ground: 'grass', openViews: [[300, 600, 1], [300, 600, -1], [640, 2000, -1], [2100, 2420, 1], [2100, 2420, -1], [3300, 4200, -1]], railings: [[300, 600, 1], [300, 600, -1], [640, 2000, -1], [2100, 2420, 1], [2100, 2420, -1]], trees: trees(0, 0, 0, 0, 0), parkland: 0, hills: 0, hillForest: 0, treeline: false, crowd: [6, 0.35] };
// Seven Wonders: one sunset over all of them; open to the sea along the beach, low parapets along the Great Wall, bare rock in Petra's canyon.
// The Seven Wonders lap crosses countries, each with its own light and weather. Built so far: Peru (a cold white morning after
// rain, cloud down on the peaks) and Mexico (blazing noon, tall white clouds); the rest of the lap is still one golden evening.
const EVENING = sunset({ elevation: 15, azimuth: 250, sun: 0xffc48a, sunIntensity: 3.6, haze: 0xf0b88a, fogNear: 260, fogFar: 3600, dome: { zenith: 0x23457e, mid: 0xc98a66, glow: 0xff8a34, clouds: 0.55, cloudColour: 0xffa468 }, fill: [0xe6dfd6, 0x8a7a58, 1.25] });
const PERU = sunset({ elevation: 30, azimuth: 160, sun: 0xffd08a, sunIntensity: 4.4, haze: 0xd6c8a8, fogNear: 90, fogFar: 1700, dome: { zenith: 0x5f8fb4, mid: 0xb9bfae, glow: 0xffca78, clouds: 0.72, cloudColour: 0xfff0d2 }, fill: [0xdfe2de, 0x7c7a5c, 1.5] });
const MEXICO = sunset({ elevation: 64, azimuth: 205, sun: 0xfff6e2, sunIntensity: 4.6, haze: 0xcfe4ec, fogNear: 320, fogFar: 3600, dome: { zenith: 0x1f6fc0, mid: 0x6fb2dd, glow: 0x3a3a30, clouds: 0.12, cloudColour: 0xffffff, heaped: 1 }, fill: [0xcfe6fa, 0xb0a070, 1.35] });
/** Inside the pyramid the eye adapts to torchlight: the same noon outside, hardly any of it in here. */
const PASSAGE: SkyTheme = { ...MEXICO, fill: [0xd08a50, 0x8a5024, 0.62] };
/** Cloud rolls over the road before the terraces; the rock arch is the border to Mexico; past the pyramid noon slowly turns into evening. */
const DAWN = sunset({ elevation: 24, azimuth: 52, sun: 0xffdcae, sunIntensity: 5.4, haze: 0xdcc39a, fogNear: 130, fogFar: 2900, dome: { zenith: 0x2f72b4, mid: 0x82aecd, glow: 0xffcf86, clouds: 0.34, cloudColour: 0xfff1da }, fill: [0xc3d5ea, 0xa08660, 1.0] });
const ROME = sunset({ elevation: 44, azimuth: 235, sun: 0xffedc8, sunIntensity: 4.7, haze: 0xdcd6c0, fogNear: 260, fogFar: 3000, dome: { zenith: 0x1c5fb4, mid: 0x6ea9d8, glow: 0x5a4a30, clouds: 0.06, cloudColour: 0xffffff }, fill: [0xc8dcf4, 0xb89a64, 1.15] });
const CHINA = sunset({ elevation: 27, azimuth: 118, sun: 0xffe2b4, sunIntensity: 3.9, haze: 0xb4c8da, fogNear: 170, fogFar: 2300, dome: { zenith: 0x2f6eb0, mid: 0x98bcd6, glow: 0x6a5a40, clouds: 0.3, cloudColour: 0xf6f4f0 }, fill: [0xc6daee, 0x90806a, 1.35] });
const JORDAN = sunset({ elevation: 38, azimuth: 222, sun: 0xb4c6f6, sunIntensity: 3.0, haze: 0x2a2440, fogNear: 120, fogFar: 1500, dome: { zenith: 0x060a20, mid: 0x1a1d44, glow: 0xb8502e, clouds: 0, cloudColour: 0x000000, stars: false, galaxy: 1 }, fill: [0x8c9ce0, 0x8a5a48, 2.3] });
/** Rio's evening gives way inside the tunnel to a winter dawn by the Taj; the mist burns off over the bridge into a Roman afternoon; the wall's
 *  first gate opens on a cold bright autumn; night falls at the mouth of Petra's canyon; cloud, then the rock arch, then Mexico's noon, slowly turning into evening. */
const WONDERS_CLIMATE = [{ s: 735, sky: EVENING }, { s: 780, sky: DAWN }, { s: 2040, sky: DAWN }, { s: 2185, sky: ROME }, { s: 2820, sky: ROME }, { s: 2990, sky: CHINA }, { s: 4060, sky: CHINA }, { s: 4255, sky: JORDAN }, { s: 4800, sky: JORDAN }, { s: 4890, sky: PERU }, { s: 5688, sky: PERU }, { s: 5714, sky: MEXICO }, { s: 5986, sky: MEXICO }, { s: 6012, sky: PASSAGE }, { s: 6122, sky: PASSAGE }, { s: 6148, sky: MEXICO }, { s: 6330, sky: MEXICO }, { s: 7050, sky: EVENING }];
VENUES.wonders = { sky: EVENING, ground: 'grass', climate: WONDERS_CLIMATE, wild: [640, 7390], mainStand: [-110, 70], openViews: [[640, 7380, 1], [640, 7380, -1], [7380, 7900, 1], [0, 640, 1]], railings: [[640, 7380, 1], [640, 7380, -1], [7380, 7900, 1], [0, 640, 1]], trees: trees(0, 0, 0, 0, 0), parkland: 0, hills: 0, hillForest: 0, treeline: false, crowd: [6, 0.35] };
// Winter morning in Delhi: a low pale sun and thick fog that swallows everything past a few hundred metres.
VENUES.delhi = { sky: sunset({ elevation: 17, azimuth: -150, sun: 0xffe2b8, haze: 0xcfc6b8, sunIntensity: 2.1, fogNear: 20, fogFar: 470, dome: { zenith: 0xa9b1b8, mid: 0xc9c5bd, glow: 0xffdfb0, clouds: 0.1, cloudColour: 0xe0dbd0 }, fill: [0xd8dde2, 0x7a7260, 1.1] }), ground: 'grass', street: true, noBarriers: true, trees: trees(0, 0, 0, 0, 0), parkland: 0, hills: 0, hillForest: 0, treeline: false, crowd: [3, 0.3] };

export const venueOf = (id: string): VenueTheme => VENUES[id] ?? VENUES.monza;
