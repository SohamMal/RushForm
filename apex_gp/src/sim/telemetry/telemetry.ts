/**
 * Fixed-channel telemetry recorder. Channels are written into a preallocated Float32Array
 * ring buffer (no per-sample allocation). Exported as CSV for offline analysis.
 */
export const WHEEL_NAMES = ['fl', 'fr', 'rl', 'rr'] as const;

const BASE_CHANNELS = [
  't', 'x', 'y', 'yaw', 's', 'lateral',
  'speed_kmh', 'vx', 'vy', 'rpm', 'gear', 'throttle', 'brake', 'steer', 'road_wheel_deg',
  'yaw_rate', 'sideslip_deg', 'ax_g', 'ay_g', 'heave_mm', 'pitch_deg', 'roll_deg',
  'downforce_f', 'downforce_r', 'drag', 'tc_factor', 'lap_time', 'lap_delta',
  // Settings and raw input, so recorded incidents can be interpreted and replayed (2026-12-04).
  // Assist levels: 0 off, 1 low, 2 medium, 3 high. input_device: 0 keyboard, 1 gamepad,
  // 2 autopilot, blank = not reported. input_keys: bitmask 1 left, 2 right, 4 throttle, 8 brake.
  'assist_abs', 'assist_tc', 'assist_braking', 'assist_steering', 'auto_shift', 'brake_bias',
  'input_device', 'input_keys',
] as const;
const WHEEL_CHANNELS = ['fz', 'fx', 'fy', 'slip_ratio', 'slip_angle_deg', 'omega', 'susp_mm', 'usage', 'surface', 'temp_c', 'wear'] as const;

export const TELEMETRY_CHANNELS: readonly string[] = [
  ...BASE_CHANNELS,
  ...WHEEL_NAMES.flatMap((w) => WHEEL_CHANNELS.map((c) => `${w}_${c}`)),
];

export type ChannelName = string;

export class TelemetryRecorder {
  readonly channels = TELEMETRY_CHANNELS;
  readonly width = TELEMETRY_CHANNELS.length;
  readonly capacity: number;
  private readonly data: Float32Array;
  private head = 0;
  private count = 0;
  /** Scratch row filled by the producer before commit(). */
  readonly row: Float64Array;
  private readonly index = new Map<string, number>();

  constructor(capacity: number) {
    this.capacity = capacity;
    this.data = new Float32Array(capacity * this.width);
    this.row = new Float64Array(this.width);
    TELEMETRY_CHANNELS.forEach((c, i) => this.index.set(c, i));
  }

  channelIndex(name: string): number {
    const i = this.index.get(name);
    if (i === undefined) throw new Error(`Unknown telemetry channel ${name}`);
    return i;
  }

  commit(): void {
    this.data.set(this.row, this.head * this.width);
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  clear(): void { this.head = 0; this.count = 0; }

  get size(): number { return this.count; }

  /** Value of channel c in the i-th oldest retained sample. */
  get(i: number, c: number): number {
    const start = (this.head - this.count + this.capacity) % this.capacity;
    return this.data[((start + i) % this.capacity) * this.width + c];
  }

  /** Copy the most recent n samples of one channel into out (oldest first); returns count written. */
  recent(c: number, out: Float32Array): number {
    const n = Math.min(out.length, this.count);
    for (let i = 0; i < n; i++) out[i] = this.get(this.count - n + i, c);
    return n;
  }

  toCSV(): string {
    const lines: string[] = [this.channels.join(',')];
    for (let i = 0; i < this.count; i++) {
      const parts: string[] = [];
      for (let c = 0; c < this.width; c++) {
        const v = this.get(i, c);
        parts.push(Number.isFinite(v) ? String(Math.round(v * 10000) / 10000) : '');
      }
      lines.push(parts.join(','));
    }
    return lines.join('\n');
  }
}
