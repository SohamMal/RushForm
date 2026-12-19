import type { AudioEngine } from './audioEngine';

/**
 * Menu sound: an original garage loop, clicks, screen whooshes, a wheel gun and an engine rev.
 * All synthesised here (no recordings). It has its own bus next to the race mix, which is silent
 * whenever a menu is up, and follows the same volume and mute settings.
 */
const BPM = 96;
const STEP = 60 / BPM / 4; // a sixteenth note
/** Root (MIDI) and third of each bar: Am, F, C, G, twice. */
const BARS = [[45, 3], [41, 4], [48, 4], [43, 4], [45, 3], [41, 4], [48, 4], [43, 4]] as const;
export const LOOP_STEPS = BARS.length * 16;
const BASS = [0, -1, -1, 0, -1, -1, 0, -1, 0, -1, -1, 0, -1, 0, 7, -1];
const LEAD = [12, -1, -1, 19, -1, -1, 24, -1, -1, 19, -1, -1, 16, -1, -1, -1];
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export type UiCue = 'click' | 'whoosh' | 'gun' | 'rev' | 'beep' | 'go';

export class UiSound {
  private bus: GainNode | null = null;
  private music: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private step = 0;
  private nextAt = 0;
  private playing = false;

  constructor(private readonly audio: AudioEngine) {}

  private level(): number {
    const { muted, volume } = this.audio.settings;
    return muted || this.audio.platformMuted ? 0 : volume * volume;
  }

  /** The bus, once the browser allows audio (after the first key press or click). */
  private ready(): AudioContext | null {
    const ctx = this.audio.context;
    if (!ctx || ctx.state !== 'running') return null;
    if (!this.bus) {
      this.bus = ctx.createGain();
      this.bus.gain.value = this.level();
      this.bus.connect(ctx.destination);
      this.music = ctx.createGain();
      this.music.gain.value = 0;
      this.music.connect(this.bus);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return ctx;
  }

  /** Every frame: the loop plays while a menu is up and the tab is in front. */
  update(inMenu: boolean): void {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.bus!.gain.setTargetAtTime(this.level(), t, 0.05);
    const want = inMenu && !document.hidden && this.level() > 0;
    if (want !== this.playing) {
      this.playing = want;
      if (want) this.nextAt = t + 0.05;
      this.music!.gain.setTargetAtTime(want ? 0.55 : 0, t, want ? 0.6 : 0.15);
    }
    if (!want) return;
    if (this.nextAt < t) this.nextAt = t + 0.05; // after a stall, carry on from now
    while (this.nextAt < t + 0.25) {
      this.playStep(this.step, this.nextAt);
      this.step = (this.step + 1) % LOOP_STEPS;
      this.nextAt += STEP;
    }
  }

  private playStep(step: number, at: number): void {
    const out = this.music!, bar = Math.floor(step / 16), i = step % 16;
    const [root, third] = BARS[bar];
    if (i === 0) for (const n of [0, third, 7]) this.tone(out, 'triangle', hz(root + 12 + n), at, STEP * 16, 0.045, 0.5);
    if (i === 0 || i === 8) this.tone(out, 'sine', 120, at, 0.22, 0.5, 0.005, 42);
    if (i % 4 === 2) this.hiss(out, at, 0.04, 'highpass', 7000, 0.07);
    if (i === 4 || i === 12) this.hiss(out, at, 0.12, 'bandpass', 1900, 0.09);
    if (BASS[i] >= 0) this.tone(out, 'sawtooth', hz(root - 12 + BASS[i]), at, STEP * 1.6, 0.11, 0.01, undefined, 420);
    // The melody answers in the second half of the loop.
    if (bar >= 4 && LEAD[i] >= 0) this.tone(out, 'square', hz(root + LEAD[i] + 12), at, STEP * 2.5, 0.03, 0.02, undefined, 2200);
  }

  cue(cue: UiCue): void {
    const ctx = this.ready();
    if (!ctx || this.level() === 0) return;
    const t = ctx.currentTime + 0.005, out = this.bus!;
    if (cue === 'click') this.tone(out, 'triangle', 1500, t, 0.05, 0.16, 0.002, 900);
    else if (cue === 'beep') this.tone(out, 'sine', 620, t, 0.18, 0.3, 0.005);
    else if (cue === 'go') this.tone(out, 'sine', 1240, t, 0.55, 0.35, 0.005);
    else if (cue === 'whoosh') this.hiss(out, t, 0.32, 'bandpass', 500, 0.2, 3200);
    else if (cue === 'gun') {
      for (let k = 0; k < 9; k++) {
        this.hiss(out, t + k * 0.028, 0.022, 'bandpass', 2600, 0.3);
        this.tone(out, 'square', 190 + k * 14, t + k * 0.028, 0.022, 0.07, 0.002);
      }
    } else {
      // Two blips of the throttle.
      for (const [start, peak] of [[0, 210], [0.2, 300]] as const) {
        this.tone(out, 'sawtooth', 70, t + start, 0.45, 0.2, 0.03, peak, 1300);
        this.tone(out, 'sawtooth', 141, t + start, 0.45, 0.08, 0.03, peak * 2, 2000);
      }
    }
  }

  private envelope(out: AudioNode, at: number, length: number, level: number, attack: number): GainNode {
    const g = this.audio.context!.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(level, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    g.connect(out);
    return g;
  }

  private tone(out: AudioNode, type: OscillatorType, freq: number, at: number, length: number, level: number, attack: number, to?: number, lowpass?: number): void {
    const ctx = this.audio.context!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, at + length * 0.6);
    const env = this.envelope(out, at, length, level, attack);
    if (lowpass) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = lowpass;
      osc.connect(lp).connect(env);
    } else osc.connect(env);
    osc.start(at); osc.stop(at + length);
  }

  private hiss(out: AudioNode, at: number, length: number, type: BiquadFilterType, freq: number, level: number, to?: number): void {
    const ctx = this.audio.context!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type; filter.frequency.setValueAtTime(freq, at);
    if (to) filter.frequency.exponentialRampToValueAtTime(to, at + length);
    src.connect(filter).connect(this.envelope(out, at, length, level, to ? length * 0.5 : 0.002));
    src.start(at); src.stop(at + length);
  }
}
