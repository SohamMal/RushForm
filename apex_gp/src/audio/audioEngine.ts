import { engineWorkletSource } from './engineWorklet';
import { soundTargets, type SoundInput } from './soundModel';

/**
 * Web Audio graph for the player car. All sound is synthesised (see EngineSynth): no recordings.
 *
 *   engine worklet -> helmet low-pass --+
 *   noise -> band-pass x2 (tyre squeal) +--> car bus (distance gain) -> pan -> air low-pass --+
 *   kerb square wave -> low-pass -------+                                                     |
 *   noise -> band-pass (grass/gravel) --+                                                     +--> master -> limiter -> out
 *   noise -> low-pass (wind) ----------------------------------------------------------------+
 *   one-shots (gear-shift clack, impact thump) -> car bus
 *
 * Browsers only allow audio after a user gesture, so the context is created by start().
 */
export interface AudioSettings { volume: number; muted: boolean }
const SETTINGS_KEY = 'apexgp.audio';

export function loadAudioSettings(): AudioSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null') as Partial<AudioSettings> | null;
    if (raw && typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 1) return { volume: raw.volume, muted: !!raw.muted };
  } catch { /* storage unavailable or corrupt */ }
  return { volume: 0.7, muted: false };
}

export class AudioEngine {
  readonly settings: AudioSettings = loadAudioSettings();
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private carBus!: GainNode;
  private carPan!: StereoPannerNode;
  private carAir!: BiquadFilterNode;
  private engine: AudioWorkletNode | null = null;
  private engineLp!: BiquadFilterNode;
  private squealA!: BiquadFilterNode;
  private squealB!: BiquadFilterNode;
  private squealGain!: GainNode;
  private windLp!: BiquadFilterNode;
  private windGain!: GainNode;
  private kerbOsc!: OscillatorNode;
  private kerbGain!: GainNode;
  private looseBp!: BiquadFilterNode;
  private looseGain!: GainNode;
  private noise!: AudioBuffer;
  private paused = false;
  /** Muted by the hosting portal (not saved; wins over the player's own volume). */
  platformMuted = false;
  private lastGear = 1;
  private lastWallHits = 0;
  private lastImpact = 0;

  get running(): boolean { return !!this.ctx && this.ctx.state === 'running'; }
  /** For tests and the debug hook. */
  get context(): AudioContext | null { return this.ctx; }
  /** The mixer output (master gain): extra buses such as the team radio plug in here so mute and volume apply. */
  get output(): AudioNode | null { return this.ctx ? this.master : null; }

  /** Create (or resume) the audio context. Call from a user gesture. */
  async start(): Promise<void> {
    if (this.ctx) { if (!this.paused) await this.ctx.resume(); return; }
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
    const now = ctx.currentTime;

    this.master = ctx.createGain();
    this.master.gain.value = this.masterLevel();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10; limiter.knee.value = 6; limiter.ratio.value = 8;
    limiter.attack.value = 0.003; limiter.release.value = 0.15;
    this.master.connect(limiter).connect(ctx.destination);

    this.carAir = ctx.createBiquadFilter(); this.carAir.type = 'lowpass'; this.carAir.frequency.value = 18000;
    this.carPan = ctx.createStereoPanner();
    this.carBus = ctx.createGain();
    this.carBus.connect(this.carPan).connect(this.carAir).connect(this.master);

    // Shared white-noise source (2 s loop) feeding the noise layers.
    const len = Math.floor(ctx.sampleRate * 2);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    let seed = 22222;
    for (let i = 0; i < len; i++) { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; data[i] = ((seed >>> 0) / 4294967296) * 2 - 1; }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = this.noise; noiseSrc.loop = true; noiseSrc.start(now);

    // Tyre squeal: two resonant bands on noise give a tonal, slightly beating squeal.
    this.squealGain = ctx.createGain(); this.squealGain.gain.value = 0;
    this.squealA = ctx.createBiquadFilter(); this.squealA.type = 'bandpass'; this.squealA.Q.value = 14;
    this.squealB = ctx.createBiquadFilter(); this.squealB.type = 'bandpass'; this.squealB.Q.value = 10;
    noiseSrc.connect(this.squealA).connect(this.squealGain);
    noiseSrc.connect(this.squealB).connect(this.squealGain);
    this.squealGain.connect(this.carBus);

    // Wind.
    this.windLp = ctx.createBiquadFilter(); this.windLp.type = 'lowpass'; this.windLp.Q.value = 0.5;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noiseSrc.connect(this.windLp).connect(this.windGain).connect(this.master);

    // Grass / gravel.
    this.looseBp = ctx.createBiquadFilter(); this.looseBp.type = 'bandpass'; this.looseBp.Q.value = 0.8;
    this.looseGain = ctx.createGain(); this.looseGain.gain.value = 0;
    noiseSrc.connect(this.looseBp).connect(this.looseGain).connect(this.carBus);

    // Kerb rumble: a square wave at the ridge-passing frequency, low-passed into a buzz.
    this.kerbOsc = ctx.createOscillator(); this.kerbOsc.type = 'square'; this.kerbOsc.frequency.value = 60;
    const kerbLp = ctx.createBiquadFilter(); kerbLp.type = 'lowpass'; kerbLp.frequency.value = 420;
    this.kerbGain = ctx.createGain(); this.kerbGain.gain.value = 0;
    this.kerbOsc.connect(kerbLp).connect(this.kerbGain).connect(this.carBus);
    this.kerbOsc.start(now);

    // Engine (AudioWorklet, loaded from a Blob URL).
    this.engineLp = ctx.createBiquadFilter(); this.engineLp.type = 'lowpass'; this.engineLp.frequency.value = 14000;
    this.engineLp.connect(this.carBus);
    const url = URL.createObjectURL(new Blob([engineWorkletSource()], { type: 'application/javascript' }));
    try {
      await ctx.audioWorklet.addModule(url);
      this.engine = new AudioWorkletNode(ctx, 'apex-engine', { numberOfInputs: 0, outputChannelCount: [1] });
      this.engine.connect(this.engineLp);
    } finally {
      URL.revokeObjectURL(url);
    }
    await ctx.resume();
  }

  private masterLevel(): number {
    return this.settings.muted || this.platformMuted || this.paused ? 0 : this.settings.volume * this.settings.volume; // perceptual curve
  }

  private save(): void {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch { /* ignore */ }
  }

  private applyMaster(): void {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(this.masterLevel(), this.ctx.currentTime, 0.05);
  }

  toggleMute(): boolean { this.settings.muted = !this.settings.muted; this.save(); this.applyMaster(); return this.settings.muted; }

  /** Change the volume by `step` (0..1 scale); returns the new volume. Unmutes. */
  nudgeVolume(step: number): number {
    this.settings.volume = Math.round(Math.min(1, Math.max(0, this.settings.volume + step)) * 10) / 10;
    this.settings.muted = false;
    this.save(); this.applyMaster();
    return this.settings.volume;
  }

  setPlatformMuted(muted: boolean): void { this.platformMuted = muted; this.applyMaster(); }

  setPaused(p: boolean): void {
    if (p === this.paused) return;
    this.paused = p;
    this.applyMaster();
    // A phone stops the sound while another app is in front; the tap on Resume brings it back.
    if (!p && this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }

  /** Per-frame update. `gear` and `wallHits` drive the one-shot sounds. */
  update(input: SoundInput, gear: number, wallHits: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, k = 0.025;
    const tg = soundTargets(input);
    if (this.engine) {
      const p = this.engine.parameters;
      p.get('rpm')!.setTargetAtTime(tg.engine.rpm, t, 0.012);
      p.get('load')!.setTargetAtTime(tg.engine.load, t, 0.02);
      p.get('cut')!.setTargetAtTime(tg.engine.cut, t, 0.005);
      p.get('gain')!.setTargetAtTime(tg.engine.gain, t, 0.05);
    }
    this.engineLp.frequency.setTargetAtTime(tg.engine.lowpass, t, 0.1);
    this.squealGain.gain.setTargetAtTime(tg.squeal.gain, t, 0.04);
    this.squealA.frequency.setTargetAtTime(tg.squeal.freq, t, k);
    this.squealB.frequency.setTargetAtTime(tg.squeal.freq * 1.47, t, k);
    this.windGain.gain.setTargetAtTime(tg.wind.gain, t, 0.15);
    this.windLp.frequency.setTargetAtTime(tg.wind.cutoff, t, 0.15);
    this.kerbGain.gain.setTargetAtTime(tg.kerb.gain, t, 0.02);
    this.kerbOsc.frequency.setTargetAtTime(tg.kerb.freq, t, k);
    this.looseGain.gain.setTargetAtTime(tg.loose.gain, t, 0.05);
    this.looseBp.frequency.setTargetAtTime(tg.loose.cutoff, t, 0.1);
    this.carBus.gain.setTargetAtTime(tg.car.gain, t, 0.05);
    this.carPan.pan.setTargetAtTime(tg.car.pan, t, 0.05);
    this.carAir.frequency.setTargetAtTime(tg.car.lowpass, t, 0.1);

    if (gear !== this.lastGear) {
      if (this.lastGear !== 0 && gear !== 0) this.oneShot(0.05, 1800, 0.16); // gearbox clack
      this.lastGear = gear;
    }
    if (wallHits > this.lastWallHits) {
      if (t - this.lastImpact > 0.3) this.oneShot(0.35, 260, Math.min(1, 0.25 + input.speed / 40));
      this.lastImpact = t;
    }
    this.lastWallHits = wallHits;
  }

  /** A short noise burst through a low-pass: clack (short, bright) or thump (long, dark). */
  private oneShot(duration: number, cutoff: number, level: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff; lp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    src.connect(lp).connect(g).connect(this.carBus);
    src.start(t, Math.random() * 1.5);
    src.stop(t + duration + 0.05);
  }
}
