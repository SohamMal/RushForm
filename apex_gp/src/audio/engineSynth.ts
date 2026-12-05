/**
 * Procedural engine sound: a 1.6 L V6 (4-stroke, 3 firings per crank revolution, even firing),
 * synthesised sample by sample. No recordings are used.
 *
 * Each firing is an exhaust pulse: a short raised-cosine pressure pulse (its width a fixed share
 * of the firing interval, so the spectrum scales with rpm like a real engine) that also excites a
 * bank of exhaust/airbox resonances. Pulse strength follows load, with a little cycle-to-cycle
 * jitter. A load-dependent soft clipper adds rasp, a quiet turbo whistle and hybrid-motor whine
 * sit on top, and on the overrun (closed throttle, high rpm) occasional unburnt-fuel pops crackle.
 *
 * SELF-CONTAINED ON PURPOSE: this class is stringified (`EngineSynth.toString()`) into the
 * AudioWorklet, so it must not reference anything outside itself (no imports, no module
 * constants). The same class is unit-tested directly in Node.
 */
export class EngineSynth {
  sampleRate: number;
  /** Crank angle in revolutions within the 2-revolution cycle [0, 2). */
  phase = 0;
  private nextFiring = 0;
  /** Index of the current pulse within the cycle (0..5): each cylinder sounds a little different. */
  private cyl = 0;
  private pulseT = 1e9; // samples since the last firing
  private pulseLen = 1;
  private pulseAmp = 0;
  private seed = 12345;
  // Three resonators (exhaust primary, collector, airbox): RBJ band-pass biquads.
  private rb = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  private rs = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  private turboPh = 0;
  private ersPh = 0;
  private dcX = 0;
  private dcY = 0;
  private smoothRpm = 0;
  private smoothLoad = 0;
  private popEnv = 0;
  private popNoise = 0;
  private lastRpmForCoef = -1;
  private cylGain = [1.0, 0.94, 1.04, 0.97, 1.02, 0.95];

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
  }

  private rand(): number {
    // xorshift32, deterministic (tests depend on it)
    let x = this.seed | 0;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.seed = x;
    return ((x >>> 0) / 4294967296);
  }

  /** Resonator centre frequencies shift slightly with rpm (hot gas, pipe pressure). */
  private setCoefficients(rpm: number): void {
    const sr = this.sampleRate;
    const f = [380 + rpm * 0.012, 1150 + rpm * 0.02, 2700];
    const q = [2.2, 3.0, 4.5];
    for (let i = 0; i < 3; i++) {
      const w = (2 * Math.PI * Math.min(f[i], sr * 0.45)) / sr;
      const alpha = Math.sin(w) / (2 * q[i]);
      const a0 = 1 + alpha;
      const o = i * 5;
      this.rb[o] = alpha / a0; // b0  (b1 = 0, b2 = -b0)
      this.rb[o + 1] = 0;
      this.rb[o + 2] = -alpha / a0;
      this.rb[o + 3] = (-2 * Math.cos(w)) / a0; // a1
      this.rb[o + 4] = (1 - alpha) / a0; // a2
    }
  }

  /**
   * Render one block. rpm: engine speed; load 0..1 (throttle after traction control);
   * cut 0..1 (ignition cut during a gear shift); gain: output scale.
   */
  render(out: Float32Array, rpm: number, load: number, cut: number, gain: number): void {
    const sr = this.sampleRate;
    const n = out.length;
    // Per-sample smoothing (~5 ms): avoids zipper noise when block-rate parameters jump.
    for (let i = 0; i < n; i++) {
      this.smoothRpm += (Math.max(0, rpm) - this.smoothRpm) * 0.004;
      this.smoothLoad += (load - this.smoothLoad) * 0.003;
      const r = Math.max(600, this.smoothRpm);
      if (Math.abs(r - this.lastRpmForCoef) > 50) { this.setCoefficients(r); this.lastRpmForCoef = r; }
      const revPerSample = r / 60 / sr;
      const firingInterval = 1 / 3; // revolutions between firings
      const ld = Math.min(1, Math.max(0, this.smoothLoad));

      this.phase += revPerSample;
      if (this.phase >= this.nextFiring) {
        this.nextFiring += firingInterval;
        if (this.nextFiring >= 2) { this.nextFiring -= 2; this.phase -= 2; }
        this.cyl = (this.cyl + 1) % 6;
        this.pulseT = 0;
        this.pulseLen = Math.max(4, (firingInterval / revPerSample) * 0.42);
        const jitter = 1 + (this.rand() - 0.5) * 0.12;
        let amp = (0.18 + 0.82 * ld) * jitter * this.cylGain[this.cyl];
        amp *= 1 - 0.93 * Math.min(1, Math.max(0, cut));
        this.pulseAmp = amp;
        // Overrun: closed throttle at high rpm, unburnt fuel occasionally ignites in the exhaust.
        if (ld < 0.08 && r > 6500 && this.rand() < 0.035 + (cut > 0.5 ? 0.15 : 0)) {
          this.popEnv = 0.55 + this.rand() * 0.45;
        }
      }

      // Exhaust pressure pulse: raised cosine over pulseLen samples.
      let x = 0;
      if (this.pulseT < this.pulseLen) {
        const u = this.pulseT / this.pulseLen;
        x = this.pulseAmp * 0.5 * (1 - Math.cos(2 * Math.PI * u));
      }
      this.pulseT++;
      // Combustion/mechanical noise riding on the pulse.
      const noise = (this.rand() * 2 - 1) * (0.05 + 0.1 * ld) * (x > 0 ? 1 : 0.15);

      // Resonator bank excited by the pulse.
      let res = 0;
      const exc = x + noise;
      const mix = [0.9, 0.55 + 0.25 * ld, 0.25 + 0.25 * ld];
      for (let k = 0; k < 3; k++) {
        const o = k * 5, s = k * 4;
        const y = this.rb[o] * exc + this.rb[o + 2] * this.rs[s + 1] - this.rb[o + 3] * this.rs[s + 2] - this.rb[o + 4] * this.rs[s + 3];
        this.rs[s + 1] = this.rs[s]; this.rs[s] = exc;
        this.rs[s + 3] = this.rs[s + 2]; this.rs[s + 2] = y;
        res += y * mix[k];
      }

      // Overrun pops: a short burst of noise, decaying fast.
      let pop = 0;
      if (this.popEnv > 1e-3) {
        this.popNoise = this.popNoise * 0.6 + (this.rand() * 2 - 1) * 0.4;
        pop = this.popNoise * this.popEnv * 1.6;
        this.popEnv *= 0.9965;
      }

      // Rasp: soft clip with drive growing with load and rpm.
      const drive = 1.4 + 2.6 * ld + r / 12000;
      let s = Math.tanh((x * 0.9 + res * 2.2 + pop) * drive) / Math.tanh(drive);

      // Turbo whistle and hybrid (MGU-K) whine: quiet tonal layers.
      this.turboPh += (2600 + r * 0.32) / sr;
      this.ersPh += (r * 0.21) / sr;
      if (this.turboPh > 1) this.turboPh -= 1;
      if (this.ersPh > 1) this.ersPh -= 1;
      s += Math.sin(2 * Math.PI * this.turboPh) * 0.018 * ld * Math.min(1, r / 9000);
      s += Math.sin(2 * Math.PI * this.ersPh) * 0.012 * Math.min(1, r / 6000);

      // DC blocker.
      const y = s - this.dcX + 0.995 * this.dcY;
      this.dcX = s; this.dcY = y;
      out[i] = y * gain;
    }
  }
}
