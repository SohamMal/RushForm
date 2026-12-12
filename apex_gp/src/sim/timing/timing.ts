import type { TrackModel } from '../track/trackModel';

/**
 * Lap and sector timing driven by the car's arc-length progress.
 *
 * Gates sit at arc lengths [0 (start/finish), ...sectorS]. A gate counts only when crossed
 * forwards and in sequence; crossing any gate backwards rewinds the expected gate, so
 * reversing over the line and driving forward again can never produce a lap. Crossing times
 * are interpolated within the fixed step for sub-step precision.
 */
export class LapTiming {
  readonly track: TrackModel;
  readonly gates: number[];
  /** Index of the next gate expected; -1 = waiting for the first start/finish crossing. */
  nextGate = -1;
  lapStartTime = 0;
  currentLapTime = 0;
  lapNumber = 0;
  lastLap = Number.NaN;
  bestLap = Number.NaN;
  currentSectors: number[];
  lastSectors: number[];
  bestSectors: number[];
  /** Current lap invalidated by leaving the track (all four wheels off) or by a reset. */
  invalid = false;
  /** The lap was spoiled by something other than track limits: a reset or a reversed gate. */
  broken = false;
  lastLapValid = false;
  /** Time-at-distance trace of the current and best valid laps (1 m bins) for the live delta. */
  private readonly trace: Float32Array;
  private bestTrace: Float32Array | null = null;
  delta = Number.NaN;
  private prevS = Number.NaN;
  private sectorStart = 0;
  /** Set after reversing over the last gate passed: its next forward crossing only re-arms. */
  private rearm = false;
  completedLaps: { lap: number; time: number; sectors: number[]; valid: boolean; broken: boolean }[] = [];

  constructor(track: TrackModel) {
    this.track = track;
    this.gates = [0, ...track.def.sectorS];
    const n = this.gates.length;
    this.currentSectors = new Array<number>(n).fill(Number.NaN);
    this.lastSectors = new Array<number>(n).fill(Number.NaN);
    this.bestSectors = new Array<number>(n).fill(Number.NaN);
    this.trace = new Float32Array(Math.ceil(track.length) + 1).fill(Number.NaN);
  }

  /** Restart: wait for the next start/finish crossing. Bests are kept. */
  resetLap(): void {
    this.nextGate = -1;
    this.rearm = false;
    this.invalid = false;
    this.broken = false;
    this.currentLapTime = 0;
    this.currentSectors.fill(Number.NaN);
    this.delta = Number.NaN;
    this.prevS = Number.NaN;
  }

  get timing(): boolean { return this.nextGate >= 0; }

  /**
   * @param s car arc length after the step; @param time sim time after the step; @param dt step.
   * @param offTrack true when all four wheels are outside the track limits.
   */
  update(s: number, time: number, dt: number, offTrack: boolean): void {
    const prev = this.prevS;
    this.prevS = s;
    if (this.timing) {
      this.currentLapTime = time - this.lapStartTime;
      if (offTrack) this.invalid = true;
      const bin = Math.floor(s);
      if (bin < this.trace.length && (this.nextGate !== 0 || s > this.track.length * 0.5)) this.trace[bin] = this.currentLapTime;
      if (this.bestTrace && bin < this.bestTrace.length && Number.isFinite(this.bestTrace[bin])) {
        this.delta = this.currentLapTime - this.bestTrace[bin];
      }
    }
    if (!Number.isFinite(prev)) return;
    const ds = this.track.deltaS(prev, s);
    if (ds === 0 || Math.abs(ds) > 50) return; // teleport / reset guard
    for (let g = 0; g < this.gates.length; g++) {
      const gs = this.gates[g];
      const a = this.track.deltaS(gs, prev), b = this.track.deltaS(gs, s);
      if (ds > 0 && a < 0 && b >= 0) {
        const frac = -a / (b - a);
        this.crossForward(g, time - dt + frac * dt);
      } else if (ds < 0 && a >= 0 && b < 0) {
        this.crossBackward(g);
      }
    }
  }

  /**
   * Backwards over a gate. Over the start/finish line right after starting: timing is cancelled
   * and restarts on the next forward crossing (no lap can count). Over the last gate passed:
   * that gate is re-armed and must be crossed forwards again without recording; the lap is invalid.
   */
  private crossBackward(g: number): void {
    if (!this.timing) return;
    const n = this.gates.length;
    if (g === 0 && this.nextGate === 1 % n && !this.rearm) { this.resetLap(); return; }
    const lastPassed = (this.nextGate - 1 + n) % n;
    if (g === lastPassed && !this.rearm) {
      this.nextGate = g;
      this.rearm = true;
      this.invalid = true;
      this.broken = true;
    }
  }

  private crossForward(g: number, t: number): void {
    const n = this.gates.length;
    if (this.nextGate === -1) {
      if (g === 0) this.startLap(t);
      return;
    }
    if (g !== this.nextGate) return;
    if (this.rearm) {
      this.rearm = false;
      this.nextGate = (g + 1) % n;
      return;
    }
    const sectorIndex = (g - 1 + n) % n; // sector that just ended
    const sectorTime = t - this.sectorStart;
    this.currentSectors[sectorIndex] = sectorTime;
    this.sectorStart = t;
    if (g === 0) {
      const lapTime = t - this.lapStartTime;
      this.lapNumber++;
      this.lastLap = lapTime;
      this.lastSectors = this.currentSectors.slice();
      this.lastLapValid = !this.invalid;
      this.completedLaps.push({ lap: this.lapNumber, time: lapTime, sectors: this.lastSectors.slice(), valid: !this.invalid, broken: this.broken });
      if (!this.invalid) {
        if (!(lapTime >= this.bestLap)) {
          this.bestLap = lapTime;
          this.bestTrace = this.trace.slice();
        }
        for (let i = 0; i < n; i++) {
          if (!(this.lastSectors[i] >= this.bestSectors[i])) this.bestSectors[i] = this.lastSectors[i];
        }
      }
      this.startLap(t);
    } else {
      this.nextGate = (g + 1) % n;
    }
  }

  private startLap(t: number): void {
    this.lapStartTime = t;
    this.sectorStart = t;
    this.nextGate = this.gates.length > 1 ? 1 : 0;
    this.rearm = false;
    this.invalid = false;
    this.broken = false;
    this.currentSectors.fill(Number.NaN);
    this.trace.fill(Number.NaN);
    this.currentLapTime = 0;
  }
}
