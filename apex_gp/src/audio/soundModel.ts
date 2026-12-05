/**
 * Pure mapping from car state and listener position to sound-layer targets. No Web Audio here,
 * so the behaviour (when tyres squeal, how wind grows, how a trackside camera hears the car) is
 * unit-tested in Node. AudioEngine applies the targets to its node graph once per frame.
 */
export type ListenerMode = 'chase' | 'cockpit' | 'trackside';

export interface WheelSound {
  /** Normalised combined slip of the tyre (1 = friction peak). */
  phi: number;
  slipRatio: number;
  /** SurfaceId: 0 asphalt, 1 kerb, 2 grass, 3 gravel, 4 wet asphalt, 5 paved run-off. */
  surface: number;
}

export interface SoundInput {
  rpm: number;
  /** Throttle actually reaching the engine (pedal x traction-control factor), 0..1. */
  load: number;
  /** A gear change is in progress (ignition cut). */
  shifting: boolean;
  /** Car speed (m/s). */
  speed: number;
  wheels: WheelSound[];
  mode: ListenerMode;
  /** Camera-to-car distance (m). */
  distance: number;
  /** Rate the distance is growing (m/s, + = moving away), for Doppler. */
  radialSpeed: number;
  /** Car direction seen from the camera, -1 (left) .. 1 (right). */
  pan: number;
}

export interface SoundTargets {
  engine: { rpm: number; load: number; cut: number; gain: number; lowpass: number };
  squeal: { gain: number; freq: number };
  wind: { gain: number; cutoff: number };
  kerb: { gain: number; freq: number };
  loose: { gain: number; cutoff: number };
  /** Everything emitted by the car: distance gain, pan and air absorption. */
  car: { gain: number; pan: number; lowpass: number };
}

const SPEED_OF_SOUND = 343;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Doppler factor for a source moving relative to a still listener (radialSpeed + = receding). */
export function dopplerFactor(radialSpeed: number): number {
  return Math.min(1.5, Math.max(0.65, SPEED_OF_SOUND / (SPEED_OF_SOUND + radialSpeed)));
}

export function soundTargets(s: SoundInput): SoundTargets {
  const trackside = s.mode === 'trackside';
  const cockpit = s.mode === 'cockpit';
  const doppler = trackside ? dopplerFactor(s.radialSpeed) : 1;

  // --- tyres: squeal from the scrubbing range just past the peak, louder and higher when locked.
  let scrub = 0, lock = 0;
  for (const w of s.wheels) {
    if (w.surface !== 0 && w.surface !== 1 && w.surface !== 4 && w.surface !== 5) continue; // loose surfaces don't squeal
    scrub = Math.max(scrub, clamp01((w.phi - 0.85) / 0.4));
    if (w.slipRatio < -0.2) lock = Math.max(lock, clamp01((-w.slipRatio - 0.2) / 0.3));
  }
  const moving = clamp01((s.speed - 3) / 10);
  const squealLevel = Math.max(scrub * 0.8, lock) * moving;
  const squealFreq = (820 + 380 * scrub + 420 * lock) * doppler;

  // --- loose surfaces and kerbs under the wheels.
  let onKerb = 0, onGrass = 0, onGravel = 0;
  for (const w of s.wheels) {
    if (w.surface === 1) onKerb++;
    else if (w.surface === 2) onGrass++;
    else if (w.surface === 3) onGravel++;
  }
  const kerbGain = onKerb ? 0.45 * Math.min(1, onKerb / 2) * clamp01(s.speed / 15) : 0;
  // Kerb ridges are every 0.5 m (TrackModel road-height pattern).
  const kerbFreq = Math.min(420, Math.max(18, s.speed / 0.5));
  const looseGain = (onGrass * 0.06 + onGravel * 0.13) * clamp01(s.speed / 12);
  const looseCutoff = onGravel >= onGrass ? 2600 : 900;

  // --- wind/air rush: grows with dynamic pressure; louder inside the helmet view.
  const v = s.speed;
  const windGain = Math.min(0.5, (cockpit ? 0.32 : 0.2) * (v / 90) ** 2) * (trackside ? 0.15 : 1);
  const windCutoff = 300 + 22 * v;

  // --- listener: chase and cockpit ride with the car; trackside hears it at a distance.
  const d = Math.max(1, s.distance);
  const carGain = trackside ? Math.min(1, 14 / d) : 1;
  const airLowpass = trackside ? 18000 / (1 + d / 120) : 18000;

  return {
    engine: {
      rpm: s.rpm * doppler,
      load: clamp01(s.load),
      cut: s.shifting ? 1 : 0,
      gain: cockpit ? 0.5 : 0.62,
      lowpass: cockpit ? 5200 : 14000, // helmet and earplugs take the top off onboard
    },
    squeal: { gain: 0.22 * squealLevel, freq: squealFreq },
    wind: { gain: windGain, cutoff: windCutoff },
    kerb: { gain: kerbGain, freq: kerbFreq },
    loose: { gain: looseGain, cutoff: looseCutoff },
    car: { gain: carGain, pan: trackside ? Math.max(-1, Math.min(1, s.pan)) : 0, lowpass: airLowpass },
  };
}
