/**
 * Render sharpness on a phone. A phone's frame rate is often held down by something sharpness cannot change: its
 * processor, or battery saver's 30 frames a second. So sharpness is given up only while that buys frames, and put
 * back when it did not. (The computer's version, render/dynamicResolution.ts, holds 60 at any sharpness.)
 */
const LEVELS = [1, 0.85, 0.7];
const WINDOW = 40;
const HOLD_MS = 1200;
/** Slower than ~45 frames a second is worth trading sharpness for. */
const SLOW_MS = 22;
/** Faster than this at a lower level: try the sharper one again. */
const FAST_MS = 17.5;
const RETRY_MS = 20_000;
const GIVE_UP_MS = 90_000;

export class PhoneResolution {
  private level = 0;
  private readonly times: number[] = [];
  private sinceChange = 0;
  private wait = 0;
  /** Median frame time at full sharpness, before the first step down. */
  private before = 0;

  constructor(private readonly onChange: (scale: number) => void) {}

  get scale(): number { return LEVELS[this.level]; }

  frame(frameMs: number, visible: boolean): void {
    if (!visible || !(frameMs > 0) || frameMs > 250) return;
    this.times.push(frameMs);
    if (this.times.length > WINDOW) this.times.shift();
    this.sinceChange += frameMs;
    this.wait -= frameMs;
    if (this.times.length < WINDOW || this.sinceChange < HOLD_MS) return;
    const median = this.times.slice().sort((a, b) => a - b)[WINDOW >> 1];
    if (median > SLOW_MS) {
      if (this.level < LEVELS.length - 1) {
        if (this.wait > 0) return;
        if (this.level === 0) this.before = median;
        this.set(this.level + 1);
      } else if (median > this.before * 0.88) {
        // Least sharp and hardly faster: sharpness is not what it is waiting for.
        this.wait = GIVE_UP_MS;
        this.set(0);
      }
    } else if (this.level > 0 && median < FAST_MS && this.sinceChange > RETRY_MS) this.set(this.level - 1);
  }

  private set(level: number): void {
    this.level = level;
    this.sinceChange = 0;
    this.times.length = 0;
    this.onChange(this.scale);
  }
}
