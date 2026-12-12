/**
 * Procedural engine sound: a 1.6 L turbo V6 (4-stroke, 3 firings per crank revolution),
 * synthesised sample by sample. No recordings are used.
 *
 * The tone is built from "engine orders": sine partials at every half multiple of crank speed.
 * The firing order (3) and its multiples lead, the bank order (1.5, 4.5, ...) sits under them and
 * the rest add the unevenness of a real engine, without which it sounds like a buzzer. Each
 * partial is shaped by fixed exhaust/body resonances, so the colour changes as the revs climb
 * through them. On top: exhaust roar (noise pulsing with the firings), turbo whistle that spools,
 * a quiet hybrid whine, a bark on upshifts, a throttle blip on downshifts, rev-limiter stutter
 * and overrun pops. Partials fade out below Nyquist, so they do not alias.
 *
 * SELF-CONTAINED ON PURPOSE: this class is stringified (`EngineSynth.toString()`) into the
 * AudioWorklet, so it must not reference anything outside itself (no imports, no module
 * constants). The same class is unit-tested directly in Node.
 */
export class EngineSynth {
  sampleRate: number;
  /** Crank angle in revolutions within the 2-revolution cycle [0, 2). */
  phase = 0;
  private seed = 12345;
  private smoothRpm = 0;
  private smoothLoad = 0;
  private smoothCut = 0;
  private lastCut = 0;
  private blip = 0;
  private spool = 0;
  private turboPh = 0;
  private ersPh = 0;
  private limiterPh = 0;
  private popEnv = 0;
  private popNoise = 0;
  private wander = 0;
  private rough = 0;
  private roarLow = 0;
  private roarBand = 0;
  private dcX = 0;
  private dcY = 0;
  private ctl = 0;
  private level = 0;
  // Per partial k (order k/2): current amplitude, per-sample step, and a fixed start phase.
  private amp: number[] = [];
  private step: number[] = [];
  private pc: number[] = [];
  private ps: number[] = [];

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
    for (let k = 1; k <= 72; k++) {
      // Spread phases (golden angle) so the partials do not stack into one sharp spike.
      const p = k * 2.399963;
      this.amp.push(0); this.step.push(0); this.pc.push(Math.cos(p)); this.ps.push(Math.sin(p));
    }
  }

  private rand(): number {
    // xorshift32, deterministic (tests depend on it)
    let x = this.seed | 0;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.seed = x;
    return ((x >>> 0) / 4294967296);
  }

  /** New partial amplitudes for this rpm and load; reached linearly over the next `samples`. */
  private retune(rpm: number, load: number, samples: number): void {
    const crank = rpm / 60;
    const nyq = this.sampleRate * 0.42;
    let energy = 0;
    const target: number[] = [];
    for (let k = 1; k <= this.amp.length; k++) {
      const order = k / 2;
      const f = order * crank;
      // Source strength of this order.
      let a: number;
      if (k % 6 === 0) a = Math.pow(3 / order, 0.55);            // firing order 3, 6, 9...
      else if (k % 3 === 0) a = 0.5 * Math.pow(1.5 / order, 0.5); // bank order 1.5, 4.5...
      else a = (k % 2 === 0 ? 0.38 : 0.3) * Math.pow(3 / (order + 2), 0.35);
      // Off throttle the upper partials die first.
      a *= 1 / (1 + Math.pow(f / (1300 + 4200 * load), 2));
      // Exhaust and body resonances (fixed in Hz).
      const bump = (f0: number, width: number) => 1 / (1 + Math.pow((f - f0) / width, 2));
      a *= 0.35 + 1.1 * bump(280, 180) + 1.0 * bump(850, 260) + 0.9 * bump(1750, 450) + (0.25 + 0.6 * load) * bump(3200, 700);
      a *= Math.min(1, (f * f) / (70 * 70)); // no inaudible rumble
      if (f >= nyq) a = 0;
      else if (f > nyq * 0.8) a *= (nyq - f) / (nyq * 0.2);
      energy += a * a * 0.5;
      target.push(a);
    }
    // Hold the tone at a steady loudness across the rev range, rising gently with rpm.
    const norm = (0.62 + 0.38 * Math.min(1, rpm / 12000)) / Math.sqrt(energy + 1e-9);
    for (let i = 0; i < target.length; i++) this.step[i] = (target[i] * norm - this.amp[i]) / samples;
  }

  /**
   * Render one block. rpm: engine speed; load 0..1 (throttle after traction control);
   * cut 0..1 (ignition cut during a gear shift); gain: output scale.
   */
  render(out: Float32Array, rpm: number, load: number, cut: number, gain: number): void {
    const sr = this.sampleRate;
    const n = out.length;
    const cutNow = Math.min(1, Math.max(0, cut));
    // Shift events: a bark as the ignition cuts on an upshift, a blip on a downshift.
    if (cutNow > 0.5 && this.lastCut <= 0.5 && this.smoothRpm > 5000) {
      if (load > 0.5) this.popEnv = 0.7;
      else this.blip = 1;
    }
    this.lastCut = cutNow;

    for (let i = 0; i < n; i++) {
      // ~12 ms rpm glide: gear changes sweep quickly instead of jumping.
      this.smoothRpm += (Math.max(0, rpm) - this.smoothRpm) * 0.0018;
      this.smoothLoad += (load - this.smoothLoad) * 0.002;
      this.smoothCut += (cutNow - this.smoothCut) * 0.008;
      this.blip *= 0.99985;
      const r = Math.max(600, this.smoothRpm);
      const ld = Math.min(1, Math.max(0, this.smoothLoad, this.blip * 0.75));

      if (this.ctl-- <= 0) {
        this.ctl = 63;
        this.retune(r, ld, 64);
        // Slow random drift in speed and strength: no two cycles are identical.
        this.wander += (this.rand() - 0.5 - this.wander) * 0.08;
        this.rough += (this.rand() - 0.5 - this.rough) * 0.25;
      }

      this.phase += (r / 60 / sr) * (1 + 0.012 * this.wander);
      if (this.phase >= 2) this.phase -= 2;

      // Partials: rotate one phasor by half a revolution of the crank for each step up in order.
      const th = Math.PI * this.phase;
      const bc = Math.cos(th), bs = Math.sin(th);
      let c = 1, s = 0, tone = 0;
      for (let k = 0; k < this.amp.length; k++) {
        const nc = c * bc - s * bs;
        s = c * bs + s * bc;
        c = nc;
        const a = (this.amp[k] += this.step[k]);
        tone += a * (s * this.pc[k] + c * this.ps[k]);
      }

      // Exhaust roar: band-limited noise that swells with each firing.
      const fire = 0.5 + 0.5 * Math.cos(2 * Math.PI * 3 * this.phase);
      const noise = this.rand() * 2 - 1;
      this.roarLow += (noise - this.roarLow) * 0.3;
      this.roarBand += (this.roarLow - this.roarBand) * 0.06;
      const roar = (this.roarLow - this.roarBand) * (0.25 + 0.75 * fire * fire) * (0.9 + 1.8 * ld);

      // Rev limiter: fuel cut chops the note ~28 times a second.
      this.limiterPh += 28 / sr;
      if (this.limiterPh > 1) this.limiterPh -= 1;
      const limited = r > 12350 && ld > 0.6 && this.limiterPh < 0.45 ? 0.5 : 1;

      // Overrun pops: closed throttle at high revs.
      if (ld < 0.08 && r > 6500 && this.rand() < 2.2 / sr) this.popEnv = 0.25 + this.rand() * 0.4;
      let pop = 0;
      if (this.popEnv > 1e-3) {
        this.popNoise = this.popNoise * 0.75 + (this.rand() * 2 - 1) * 0.25;
        pop = this.popNoise * this.popEnv * 2.4;
        this.popEnv *= 0.997;
      }

      // Level: throttle opens the engine up; the ignition cut drops it.
      const want = (0.2 + 0.36 * ld) * (1 - 0.85 * this.smoothCut) * limited;
      this.level += (want - this.level) * 0.01;
      let v = (tone * (0.55 + 0.75 * fire + 0.6 * this.rough) + roar) * this.level;
      v = Math.tanh(v * (2.6 + 2.4 * ld)) / (1.0 + 0.2 * ld) + pop * 0.3;

      // Turbo whistle follows a spool that lags the throttle; hybrid motor whine tracks the revs.
      this.spool += (ld * Math.min(1, r / 9000) - this.spool) * (2.5 / sr);
      this.turboPh += (1800 + this.spool * 3600) / sr;
      this.ersPh += (r * 0.21) / sr;
      if (this.turboPh > 1) this.turboPh -= 1;
      if (this.ersPh > 1) this.ersPh -= 1;
      v += Math.sin(2 * Math.PI * this.turboPh) * 0.016 * this.spool;
      v += Math.sin(2 * Math.PI * this.ersPh) * 0.005 * Math.min(1, r / 6000);

      // DC blocker.
      const y = v - this.dcX + 0.995 * this.dcY;
      this.dcX = v; this.dcY = y;
      out[i] = y * gain * 1.2; // about as loud in the mix as the other sound layers expect
    }
  }
}
