import { describe, expect, it } from 'vitest';
import { EngineSynth } from '../src/audio/engineSynth';
import { engineWorkletSource } from '../src/audio/engineWorklet';
import { dopplerFactor, soundTargets, type SoundInput } from '../src/audio/soundModel';

const SR = 48000;

function render(rpm: number, load: number, cut = 0, seconds = 0.6, Synth: typeof EngineSynth = EngineSynth): Float32Array {
  const s = new Synth(SR);
  const out = new Float32Array(Math.round(SR * seconds));
  const block = new Float32Array(128);
  for (let i = 0; i < out.length; i += 128) {
    s.render(block, rpm, load, cut, 1);
    out.set(block.subarray(0, Math.min(128, out.length - i)), i);
  }
  return out.subarray(Math.round(SR * 0.15)); // skip the smoothing ramp-up
}

/** Power at one frequency (Goertzel). */
function power(x: Float32Array, f: number): number {
  const w = (2 * Math.PI * f) / SR, c = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < x.length; i++) { const s0 = x[i] + c * s1 - s2; s2 = s1; s1 = s0; }
  return (s1 * s1 + s2 * s2 - c * s1 * s2) / x.length;
}
const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);

describe('engine synth', () => {
  it('is finite and bounded', () => {
    for (const [rpm, load] of [[0, 0], [4000, 0], [12500, 1], [12500, 0]]) {
      const x = render(rpm, load);
      expect(x.every(Number.isFinite)).toBe(true);
      expect(Math.max(...x.map(Math.abs))).toBeLessThan(2);
    }
  });

  it('sounds at the V6 firing frequency (3 per revolution) and follows rpm', () => {
    const hi = render(10000, 1); // firing 500 Hz
    expect(power(hi, 500)).toBeGreaterThan(10 * power(hi, 375));
    expect(power(hi, 500)).toBeGreaterThan(10 * power(hi, 625));
    const lo = render(6000, 1); // firing 300 Hz
    expect(power(lo, 300)).toBeGreaterThan(10 * power(lo, 225));
    expect(power(lo, 300)).toBeGreaterThan(power(lo, 500));
  });

  it('is louder under load and drops during the ignition cut of a gear shift', () => {
    const full = rms(render(9000, 1)), closed = rms(render(9000, 0)), cut = rms(render(9000, 1, 1));
    expect(full).toBeGreaterThan(1.8 * closed);
    expect(cut).toBeLessThan(0.6 * full);
  });

  it('runs unchanged when stringified into the AudioWorklet (no outside references)', () => {
    expect(engineWorkletSource()).toContain("registerProcessor('apex-engine'");
    const Copy = new Function(`return (${EngineSynth.toString()});`)() as typeof EngineSynth;
    const a = render(8000, 0.7, 0, 0.3), b = render(8000, 0.7, 0, 0.3, Copy);
    expect(Array.from(b)).toEqual(Array.from(a));
  });
});

const base = (o: Partial<SoundInput> = {}): SoundInput => ({
  rpm: 9000, load: 1, shifting: false, speed: 50,
  wheels: [0, 1, 2, 3].map(() => ({ phi: 0.5, slipRatio: 0, surface: 0 })),
  mode: 'chase', distance: 6, radialSpeed: 0, pan: 0, ...o,
});
const wheels = (phi: number, slipRatio = 0, surface = 0) => [0, 1, 2, 3].map(() => ({ phi, slipRatio, surface }));

describe('sound model', () => {
  it('tyres are silent within grip and squeal past the peak; locked tyres squeal higher', () => {
    expect(soundTargets(base({ wheels: wheels(0.8) })).squeal.gain).toBe(0);
    const scrub = soundTargets(base({ wheels: wheels(1.1) })).squeal;
    expect(scrub.gain).toBeGreaterThan(0.05);
    const locked = soundTargets(base({ wheels: wheels(1.1, -0.5) })).squeal;
    expect(locked.gain).toBeGreaterThan(scrub.gain);
    expect(locked.freq).toBeGreaterThan(scrub.freq);
    expect(soundTargets(base({ wheels: wheels(1.5, 0, 2), speed: 40 })).squeal.gain).toBe(0); // grass
    expect(soundTargets(base({ wheels: wheels(1.5), speed: 1 })).squeal.gain).toBe(0); // parked
  });

  it('wind grows with the square of speed; kerb buzz follows the 0.5 m ridge spacing', () => {
    const w40 = soundTargets(base({ speed: 40 })).wind.gain, w80 = soundTargets(base({ speed: 80 })).wind.gain;
    expect(w80 / w40).toBeCloseTo(4, 1);
    const k = soundTargets(base({ speed: 40, wheels: [{ phi: 0.5, slipRatio: 0, surface: 1 }, ...wheels(0.5).slice(1)] })).kerb;
    expect(k.freq).toBeCloseTo(80, 5);
    expect(k.gain).toBeGreaterThan(0);
    expect(soundTargets(base()).kerb.gain).toBe(0);
  });

  it('gravel is louder than grass; asphalt is silent', () => {
    const grass = soundTargets(base({ wheels: wheels(0.5, 0, 2) })).loose.gain;
    const gravel = soundTargets(base({ wheels: wheels(0.5, 0, 3) })).loose.gain;
    expect(gravel).toBeGreaterThan(grass);
    expect(soundTargets(base()).loose.gain).toBe(0);
  });

  it('trackside: quieter and duller with distance, higher-pitched approaching', () => {
    const near = soundTargets(base({ mode: 'trackside', distance: 20 })).car;
    const far = soundTargets(base({ mode: 'trackside', distance: 200 })).car;
    expect(far.gain).toBeLessThan(near.gain);
    expect(far.lowpass).toBeLessThan(near.lowpass);
    expect(soundTargets(base({ mode: 'trackside', radialSpeed: -80 })).engine.rpm).toBeGreaterThan(9000);
    expect(soundTargets(base({ mode: 'trackside', radialSpeed: 80 })).engine.rpm).toBeLessThan(9000);
    expect(dopplerFactor(0)).toBe(1);
    // Onboard views ride with the car: no Doppler, full level.
    expect(soundTargets(base({ radialSpeed: 80 })).engine.rpm).toBe(9000);
  });

  it('cockpit is muffled (helmet) and windier than the chase view', () => {
    const c = soundTargets(base({ mode: 'cockpit', speed: 80 })), ch = soundTargets(base({ speed: 80 }));
    expect(c.engine.lowpass).toBeLessThan(ch.engine.lowpass);
    expect(c.wind.gain).toBeGreaterThan(ch.wind.gain);
  });
});
