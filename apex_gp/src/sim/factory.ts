import hybridJson from '../content/cars/h01.json';
import carJson from '../content/cars/agp26.json';
import frostfall from '../content/tracks/frostfall.json';
import kestrelJson from '../content/tracks/kestrel.json';
import monzaJson from '../content/tracks/monza.json';
import mexicoJson from '../content/tracks/mexico.json';
import silverstoneJson from '../content/tracks/silverstone.json';
import sakhirJson from '../content/tracks/sakhir.json';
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
  /** Real-world Monza layout (TUMFTM data), shipped as "Parco Reale". The game's track. */
  frostfall,
  monza: monzaJson,
  /** Real-world layouts (TUMFTM data, flat), shipped under original names. */
  mexico: mexicoJson,
  silverstone: silverstoneJson,
  sakhir: sakhirJson,
  /** Original fictional test circuit. Automated tests are calibrated against it. */
  'kestrel-park': kestrelJson,
} as const;
export type TrackId = keyof typeof TRACKS;
export const DEFAULT_TRACK_ID: TrackId = 'monza';
export const TEST_TRACK_ID: TrackId = 'kestrel-park';

/** Circuits a player can race on, in calendar order (the test circuit is not one of them). */
export const RACE_TRACKS: readonly TrackId[] = ['monza', 'mexico', 'silverstone', 'sakhir'];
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
  params: VehicleParams | undefined = undefined,
  trackId: TrackId = DEFAULT_TRACK_ID,
): Simulation {
  // Each simulation gets its own view of the track so projection hint caches stay independent.
  const track = loadTrack(trackId).fork();
  return new Simulation(params ?? (trackId === 'frostfall' ? validateVehicleParams(structuredClone(hybridJson)) : defaultCarParams()), track, assists, opts);
}

/** Simulation on the test circuit the automated tests are calibrated against. */
export function createTestSimulation(assists: Assists = defaultAssists(), opts: WorldOptions = {}, params = defaultCarParams()): Simulation {
  return createDefaultSimulation(assists, opts, params, TEST_TRACK_ID);
}
