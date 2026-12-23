import carJson from '../content/cars/agp26.json';
import kestrelJson from '../content/tracks/kestrel.json';
import monzaJson from '../content/tracks/monza.json';
import mexicoJson from '../content/tracks/mexico.json';
import silverstoneJson from '../content/tracks/silverstone.json';
import sakhirJson from '../content/tracks/sakhir.json';
import melbourneJson from '../content/tracks/melbourne.json';
import montrealJson from '../content/tracks/montreal.json';
import yasmarinaJson from '../content/tracks/yasmarina.json';
import shanghaiJson from '../content/tracks/shanghai.json';
import sepangJson from '../content/tracks/sepang.json';
import hockenheimJson from '../content/tracks/hockenheim.json';
import sochiJson from '../content/tracks/sochi.json';
import budapestJson from '../content/tracks/budapest.json';
import catalunyaJson from '../content/tracks/catalunya.json';
import zandvoortJson from '../content/tracks/zandvoort.json';
import austinJson from '../content/tracks/austin.json';
import saopauloJson from '../content/tracks/saopaulo.json';
import spielbergJson from '../content/tracks/spielberg.json';
import spaJson from '../content/tracks/spa.json';
import mumbaiJson from '../content/tracks/mumbai.json';
import sahyadriJson from '../content/tracks/sahyadri.json';
import jaipurJson from '../content/tracks/jaipur.json';
import tajJson from '../content/tracks/taj.json';
import wondersJson from '../content/tracks/wonders.json';
import delhiJson from '../content/tracks/delhi.json';
import { defaultAssists, type Assists } from './commands';
import { TrackModel } from './track/trackModel';
import { validateTrackDefinition } from './track/trackDefinition';
import { validateVehicleParams, type VehicleParams } from './vehicle/params';
import { Simulation, type WorldOptions } from './world';

/** Fresh deep copy of the default car parameters (validated). */
export function defaultCarParams(): VehicleParams {
  return validateVehicleParams(JSON.parse(JSON.stringify(carJson)));
}

const TRACKS = {
  /** Real-world Monza layout (TUMFTM data), shipped as "Brianza Park". The game's track. */
  monza: monzaJson,
  /** Real-world layouts (TUMFTM data, flat), shipped under original names. */
  mexico: mexicoJson,
  silverstone: silverstoneJson,
  sakhir: sakhirJson,
  melbourne: melbourneJson,
  montreal: montrealJson,
  yasmarina: yasmarinaJson,
  shanghai: shanghaiJson,
  sepang: sepangJson,
  hockenheim: hockenheimJson,
  sochi: sochiJson,
  budapest: budapestJson,
  catalunya: catalunyaJson,
  zandvoort: zandvoortJson,
  austin: austinJson,
  saopaulo: saopauloJson,
  spielberg: spielbergJson,
  spa: spaJson,
  /** India universe: original street circuits through real cities' famous places (tools/build-mumbai.mjs). */
  mumbai: mumbaiJson,
  /** Western Ghats in the monsoon (tools/build-sahyadri.mjs). */
  sahyadri: sahyadriJson,
  jaipur: jaipurJson,
  /** 7 Wonders: the first one, and the link between the two universes (tools/build-taj.mjs). */
  taj: tajJson,
  /** All seven Wonders on one lap (tools/build-wonders.mjs). */
  wonders: wondersJson,
  delhi: delhiJson,
  /** Original fictional test circuit. Automated tests are calibrated against it. */
  'kestrel-park': kestrelJson,
} as const;
export type TrackId = keyof typeof TRACKS;
export const DEFAULT_TRACK_ID: TrackId = 'monza';
export const TEST_TRACK_ID: TrackId = 'kestrel-park';

/** Circuits a player can race on, in calendar order (the test circuit is not one of them). */
export const RACE_TRACKS: readonly TrackId[] = ['monza', 'mexico', 'silverstone', 'sakhir', 'melbourne', 'montreal', 'yasmarina', 'shanghai', 'sepang', 'hockenheim', 'sochi', 'budapest', 'catalunya', 'zandvoort', 'austin', 'saopaulo', 'spielberg', 'spa'];
/** India universe city circuits. Kept apart from RACE_TRACKS so career calendars and saves do not change. */
/** The Taj Riverside lap is left out: the Seven Wonders lap took its place. */
export const CITY_TRACKS: readonly TrackId[] = ['mumbai', 'jaipur', 'delhi', 'sahyadri', 'wonders'];
/** Everything offered on the circuit screen. */
export const SELECTABLE_TRACKS: readonly TrackId[] = [...CITY_TRACKS, ...RACE_TRACKS];
/** The original four-round world tour of the Championship mode (career mode uses the whole list). */
export const CLASSIC_TRACKS: readonly TrackId[] = ['monza', 'mexico', 'silverstone', 'sakhir'];
export const isTrackId = (v: unknown): v is TrackId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(TRACKS, v);
/** Display name of a track (from its definition). */
export const trackName = (id: TrackId): string => (TRACKS[id] as { name: string }).name;

const cache = new Map<TrackId, TrackModel>();
export function loadTrack(id: TrackId = DEFAULT_TRACK_ID): TrackModel {
  let t = cache.get(id);
  if (!t) {
    t = new TrackModel(validateTrackDefinition(JSON.parse(JSON.stringify(TRACKS[id]))));
    cache.set(id, t);
  }
  return t;
}
export const defaultTrack = (): TrackModel => loadTrack(DEFAULT_TRACK_ID);
export const testTrack = (): TrackModel => loadTrack(TEST_TRACK_ID);

export function createDefaultSimulation(
  assists: Assists = defaultAssists(),
  opts: WorldOptions = {},
  params = defaultCarParams(),
  trackId: TrackId = DEFAULT_TRACK_ID,
): Simulation {
  // Each simulation gets its own view of the track so projection hint caches stay independent.
  const track = loadTrack(trackId).fork();
  return new Simulation(params, track, assists, opts);
}

/** Simulation on the test circuit the automated tests are calibrated against. */
export function createTestSimulation(assists: Assists = defaultAssists(), opts: WorldOptions = {}, params = defaultCarParams()): Simulation {
  return createDefaultSimulation(assists, opts, params, TEST_TRACK_ID);
}
