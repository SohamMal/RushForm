/**
 * Automatic graphics preset on first launch.
 *
 * With no saved choice and no ?quality= in the URL, the game starts on Medium and times frames
 * for a few seconds while the main menu is up (the 3D scene renders behind it). If Medium cannot
 * hold about 55 FPS, Low is saved and the page reloads once (presets are fixed when the renderer
 * is created). The result is saved like a manual choice, so it is never re-run; pressing G
 * still cycles presets and overrides it. Medium is never raised to High automatically: a
 * vsync-capped frame time cannot show how much headroom is left.
 */
export type Preset = 'low' | 'medium' | 'high';
export const QUALITY_KEY = 'apexgp.quality';
export const AUTO_FLAG_KEY = 'apexgp.qualityAuto';

/** Median frame time above which Medium is judged too slow (ms): about 55 FPS. */
export const SLOW_FRAME_MS = 18.2;
const WARMUP_MS = 1200;
const SAMPLE_FRAMES = 150;

/** Pure decision from measured frame times (ms). Returns the preset to keep using. */
export function decidePreset(current: Preset, frameMs: readonly number[]): Preset {
  if (frameMs.length < 30) return current;
  const s = frameMs.slice().sort((a, b) => a - b);
  const median = s[s.length >> 1];
  if (median <= SLOW_FRAME_MS) return current;
  return current === 'high' ? 'medium' : 'low';
}

/** Frame-time probe driven from the game loop. */
export class AutoQualityProbe {
  private readonly times: number[] = [];
  private elapsed = 0;
  done = false;

  constructor(private readonly current: Preset, private readonly onDecide: (p: Preset) => void) {}

  /** Feed one frame. `frameMs` is the real time since the last frame; `visible` false skips it. */
  frame(frameMs: number, visible: boolean): void {
    if (this.done || !visible || !(frameMs > 0) || frameMs > 250) return;
    this.elapsed += frameMs;
    if (this.elapsed < WARMUP_MS) return;
    this.times.push(frameMs);
    if (this.times.length >= SAMPLE_FRAMES) {
      this.done = true;
      this.onDecide(decidePreset(this.current, this.times));
    }
  }
}

/** True when no preset has been chosen yet (neither saved nor in the URL). */
export function needsAutoQuality(search: string): boolean {
  if (new URLSearchParams(search).get('quality')) return false;
  try { return !localStorage.getItem(QUALITY_KEY); } catch { return false; }
}
