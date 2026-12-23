/** Typed driver command consumed by the simulation once per fixed step. */
export interface DriverCommand {
  /** -1 (full right) .. +1 (full left). Physics frame: +Y is left. */
  steer: number;
  /** 0..1 */
  throttle: number;
  /** 0..1 */
  brake: number;
  /** Held flags; the vehicle detects rising edges. */
  shiftUp: boolean;
  shiftDown: boolean;
}

export function createCommand(): DriverCommand {
  return { steer: 0, throttle: 0, brake: 0, shiftUp: false, shiftDown: false };
}

export function copyCommand(src: DriverCommand, dst: DriverCommand): DriverCommand {
  dst.steer = src.steer; dst.throttle = src.throttle; dst.brake = src.brake;
  dst.shiftUp = src.shiftUp; dst.shiftDown = src.shiftDown;
  return dst;
}

export type AssistLevel = 'off' | 'low' | 'medium' | 'high';
export const ASSIST_LEVELS: readonly AssistLevel[] = ['off', 'low', 'medium', 'high'];

/**
 * Driver aids. They modulate driver inputs and engine/brake torque; tyre and chassis
 * physics stay the same, except that traction control High gives more grip on grass and gravel. See docs/ASSISTS.md for what each level does.
 */
export interface Assists {
  autoShift: boolean;
  /** Braking assist: brakes automatically when too fast for the corner ahead (off/low/medium/high). */
  braking: AssistLevel;
  /** Anti-lock brakes: off / low (lock-up only) / medium / high (also preserves cornering grip). */
  abs: AssistLevel;
  /** Traction control: off / low (wheelspin only) / medium (combined grip) / high (+ stability). */
  tractionControl: AssistLevel;
  /** Keyboard steering assist (applied in the input layer, ignored by the simulation). */
  steering: AssistLevel;
}

export type AssistPreset = 'easy' | 'medium' | 'pro';

export function assistPreset(preset: AssistPreset): Assists {
  switch (preset) {
    case 'easy': return { autoShift: true, braking: 'high', abs: 'high', tractionControl: 'high', steering: 'high' };
    case 'medium': return { autoShift: true, braking: 'low', abs: 'medium', tractionControl: 'medium', steering: 'medium' };
    case 'pro': return { autoShift: false, braking: 'off', abs: 'off', tractionControl: 'off', steering: 'off' };
  }
}

/** Which preset these settings match, or 'custom'. */
export function matchPreset(a: Assists): AssistPreset | 'custom' {
  for (const p of ['easy', 'medium', 'pro'] as const) {
    const q = assistPreset(p);
    if (q.autoShift === a.autoShift && q.braking === a.braking && q.abs === a.abs && q.tractionControl === a.tractionControl && q.steering === a.steering) return p;
  }
  return 'custom';
}

export function defaultAssists(): Assists {
  return assistPreset('easy');
}

/** Validate settings loaded from storage; anything malformed falls back to the default. */
export function sanitizeAssists(raw: unknown): Assists {
  const d = defaultAssists();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  const lvl = (v: unknown, fb: AssistLevel): AssistLevel => (ASSIST_LEVELS as readonly unknown[]).includes(v) ? (v as AssistLevel) : fb;
  return {
    autoShift: typeof r.autoShift === 'boolean' ? r.autoShift : d.autoShift,
    braking: lvl(r.braking, d.braking),
    abs: lvl(r.abs, d.abs),
    tractionControl: lvl(r.tractionControl, d.tractionControl),
    steering: lvl(r.steering, d.steering),
  };
}
