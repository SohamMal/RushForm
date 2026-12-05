/**
 * Fixed-timestep accumulator. The caller supplies real elapsed time; the loop runs whole
 * simulation steps and returns the interpolation factor for rendering between the previous
 * and current simulation states.
 */
export class FixedStepLoop {
  readonly dt: number;
  /** Cap on real time consumed per frame (s); excess is dropped (prevents spiral of death after tab switches). */
  readonly maxFrameTime: number;
  private accumulator = 0;
  stepsLastFrame = 0;
  droppedTime = 0;

  constructor(hz: number, maxFrameTime = 0.1) {
    this.dt = 1 / hz;
    this.maxFrameTime = maxFrameTime;
  }

  /** Advance by real frame time, invoking step() for each fixed step. Returns alpha in [0, 1). */
  advance(frameTime: number, step: (dt: number) => void): number {
    if (!(frameTime > 0)) frameTime = 0;
    if (frameTime > this.maxFrameTime) {
      this.droppedTime += frameTime - this.maxFrameTime;
      frameTime = this.maxFrameTime;
    }
    this.accumulator += frameTime;
    let n = 0;
    // Small epsilon absorbs float accumulation error (e.g. 0.1 / 0.002 = 49.9999...).
    while (this.accumulator >= this.dt - 1e-9) {
      step(this.dt);
      this.accumulator -= this.dt;
      n++;
    }
    this.stepsLastFrame = n;
    if (this.accumulator < 0) this.accumulator = 0;
    return this.accumulator / this.dt;
  }

  reset(): void { this.accumulator = 0; }
}
