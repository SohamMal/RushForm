/**
 * Dynamic resolution: lowers the render resolution a little while the frame rate is below target,
 * and raises it again when there is room, so a preset can hold ~60 FPS on a weaker GPU instead of
 * dropping to a lower preset.
 *
 * Fed with real frame times. Decisions use the median of the last WINDOW frames (one hitch does
 * not count) and are at most one STEP per HOLD_MS, because every change reallocates the render
 * targets. Going down: median slower than SLOW_MS (~57 FPS). Going up: median faster than FAST_MS,
 * or, when the frame rate sits at the target (a vsync cap hides any headroom), a trial step up
 * every so often. A trial that turns out too slow is undone at once and the next trial waits twice
 * as long (up to MAX_PROBE_MS), so the scale does not keep bouncing at a vsync-capped 60 FPS.
 */
export const DYNRES_MIN = 0.7;
const STEP = 0.05;
const WINDOW = 30;
const HOLD_MS = 1000;
/** Median frame time above which the scale goes down (~57 FPS). */
export const SLOW_MS = 17.5;
/** Median frame time below which there is clear headroom (~69 FPS). */
const FAST_MS = 14.5;
/** Median frame time that counts as "holding the target" (vsync-capped 60 FPS is ~16.7 ms). */
const AT_TARGET_MS = 17.2;
const FIRST_PROBE_MS = 4000;
const MAX_PROBE_MS = 32000;

export class DynamicResolution {
  /** Current scale on the render resolution, DYNRES_MIN..1. */
  scale = 1;
  private readonly times: number[] = [];
  private sinceChange = 0;
  private probeWait = FIRST_PROBE_MS;
  private sinceProbe = 0;
  /** True right after a trial step up, until it is judged. */
  private trial = false;

  constructor(private readonly onChange: (scale: number) => void, private readonly min = DYNRES_MIN) {}

  /** Feed one frame: real time since the last frame (ms) and whether the page is visible. */
  frame(frameMs: number, visible: boolean): void {
    if (!visible || !(frameMs > 0) || frameMs > 250) return; // hidden tab, first frame, a stall: ignore
    this.times.push(frameMs);
    if (this.times.length > WINDOW) this.times.shift();
    this.sinceChange += frameMs;
    this.sinceProbe += frameMs;
    if (this.times.length < WINDOW || this.sinceChange < HOLD_MS) return;
    const s = this.times.slice().sort((a, b) => a - b);
    const median = s[s.length >> 1];
    if (median > SLOW_MS) {
      if (this.trial) this.probeWait = Math.min(MAX_PROBE_MS, this.probeWait * 2);
      this.trial = false;
      this.set(this.scale - STEP);
      return;
    }
    if (this.trial) { this.trial = false; this.probeWait = FIRST_PROBE_MS; } // the trial step held
    if (this.scale >= 1) return;
    if (median < FAST_MS) { this.set(this.scale + STEP); return; }
    if (median <= AT_TARGET_MS && this.sinceProbe >= this.probeWait) {
      this.trial = true;
      this.sinceProbe = 0;
      this.set(this.scale + STEP);
    }
  }

  private set(v: number): void {
    const next = Math.round(Math.min(1, Math.max(this.min, v)) * 100) / 100;
    this.sinceChange = 0;
    this.times.length = 0; // judge the new scale on its own frames
    if (next === this.scale) return;
    this.scale = next;
    this.onChange(next);
  }
}
