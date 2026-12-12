/**
 * Automatic graphics preset.
 *
 * With no saved choice and no ?quality= in the URL, built-in (integrated) graphics start on Low
 * and everything else starts on Medium. Medium is then timed while driving, never on the menu
 * (which draws far less than a race). If it cannot keep up, Low is saved and used from the next
 * page load (presets are fixed when the renderer is created). Pressing G still cycles presets and
 * overrides it. Nothing is raised automatically: a vsync-capped frame time cannot show how much
 * headroom is left.
 */
export type Preset = 'low' | 'medium' | 'high';
export const QUALITY_KEY = 'apexgp.quality';
export const AUTO_FLAG_KEY = 'apexgp.qualityAuto2';
/** Flag of the first probe, which judged Medium on the menu: its "keep Medium" is not trusted. */
export const OLD_AUTO_FLAG_KEY = 'apexgp.qualityAuto';

/** Median frame time above which Medium is judged too slow (ms): about 55 FPS. */
export const SLOW_FRAME_MS = 18.2;
/** A frame this long missed the 60 Hz refresh (ms). */
export const LATE_FRAME_MS = 25;
/** Share of late frames that counts as stutter, even when the median frame is on time. */
export const LATE_SHARE = 0.08;
const WARMUP_MS = 1200;
const SAMPLE_FRAMES = 300;

/** Pure decision from measured frame times (ms). Returns the preset to keep using. */
export function decidePreset(current: Preset, frameMs: readonly number[]): Preset {
  if (frameMs.length < 30) return current;
  const s = frameMs.slice().sort((a, b) => a - b);
  const median = s[s.length >> 1];
  const late = s.filter((t) => t > LATE_FRAME_MS).length / s.length;
  if (median <= SLOW_FRAME_MS && late <= LATE_SHARE) return current;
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

/** True for graphics built into the processor (or software rendering), by the WebGL renderer name. */
export function isIntegratedGpu(renderer: string): boolean {
  if (/Arc\s*(\(TM\))?\s*[AB]\d{3}/i.test(renderer)) return false; // Intel's separate cards
  return /Intel|Radeon(\s*\(TM\))?\s+(Graphics|\d{3}M\b|Vega\s+\d+\s+Graphics)|Adreno|Mali|PowerVR|SwiftShader|llvmpipe/i.test(renderer);
}

/** True when the player has not chosen a preset (neither saved nor in the URL). */
export function needsAutoQuality(search: string): boolean {
  if (new URLSearchParams(search).get('quality')) return false;
  try {
    const saved = localStorage.getItem(QUALITY_KEY);
    return !saved || (saved === 'medium' && localStorage.getItem(OLD_AUTO_FLAG_KEY) === 'medium->medium');
  } catch { return false; }
}
