import type { AssistLevel } from '../sim/commands';
import { lateralCapability, type GripEstimate } from '../sim/gripEstimate';

/**
 * Pure (DOM-free) shaping of digital keyboard inputs into analogue driver commands.
 * Lives in the input layer: it changes what the "driver" asks for, never the vehicle physics.
 */
export interface DigitalKeys { left: boolean; right: boolean; throttle: boolean; brake: boolean }

/**
 * Steering-assist margin added to the kinematic angle the car needs at its approximate lateral
 * capability, as a fraction of the front tyre's peak slip angle. Smaller = the front tyres are
 * kept further below their peak. (Body sideslip adds to front slip angle, so even "high" leaves
 * some real slip.) The fractions reproduce the original fixed margins (0.06 / 0.1 / 0.16 rad) on
 * the original tyre (peak 0.171 rad); sizing them by the tyre keeps them below the peak when the
 * tyre changes (2026-12-05: the stiffer tyre peaks at 0.10 rad, and the fixed Medium margin let
 * the fronts run past it, so the car pushed wide on corner exit).
 */
const STEER_MARGIN: Record<AssistLevel, number> = { off: Infinity, low: 0.936, medium: 0.585, high: 0.351 };
/** Peak slip of the original tyre, used when the grip estimate carries none. */
const DEFAULT_PEAK_SLIP = 0.171;
/**
 * Seconds of key hold to reach the grip angle: 0.4 s up to 90 km/h, rising to 0.5 s at 250 km/h.
 * Tuned with tools/human-keys.ts (keyboard driver with 0.1 s reaction, 0.1 s minimum tap, assist
 * off): 0 spins in 6 runs, against 2 of 3 runs that never finished a lap with the old rate.
 * 0.25 s at low speed (quicker chicanes) brought spins back.
 */
const turnInTime = (v: number) => 0.4 + 0.1 * Math.min(1, Math.max(0, (v - 25) / 45));
/** Extra road-wheel angle (rad, ~2°) over the kinematic angle: the front slip at peak grip. */
const TURN_IN_SLIP = 0.035;

export class KeyboardShaper {
  steering: AssistLevel = 'high';
  steer = 0;
  throttle = 0;
  brake = 0;
  private readonly maxRoadWheel: number;
  private readonly wheelbase: number;
  private readonly grip: GripEstimate;

  /**
   * `grip` should come from `estimateGrip(carParams)`. The default reproduces the old fixed
   * estimate (1.6 g + 0.00245 v^2), which held the 2026-12-04 car to ~60 % of its grip at speed.
   */
  constructor(maxRoadWheel: number, wheelbase: number, grip: GripEstimate = { mu: 1.6, k: 0.00153 }) {
    this.maxRoadWheel = maxRoadWheel;
    this.wheelbase = wheelbase;
    this.grip = grip;
  }

  /** Fraction of full lock the steering assist allows at speed v (m/s). 1 = no limit. */
  steerLimit(v: number): number {
    const margin = STEER_MARGIN[this.steering];
    if (!Number.isFinite(margin) || v <= 5) return 1;
    return Math.min(1, Math.max(0.12, this.gripAngle(v, margin * (this.grip.peakSlip ?? DEFAULT_PEAK_SLIP)) / this.maxRoadWheel));
  }

  /** Road-wheel angle (rad) the car needs to corner at its approximate lateral capability, plus `margin`. */
  private gripAngle(v: number, margin: number): number {
    const aLat = lateralCapability(this.grip, v); // grows with downforce
    return Math.atan((this.wheelbase * aLat) / (v * v)) + margin;
  }

  /**
   * Turn-in rate (fraction of full lock per second). At low speed it is the old 3/(1 + v/50). At
   * speed it is also capped so that holding the key for turnInTime(v) reaches the angle the tyres
   * can use (plus a few degrees of slip), whatever the assist level. Before this, with the assist
   * off, a 0.19 s press at 265 km/h gave 4.4 deg where the corner needed ~2 deg: the fronts
   * saturated at 4.7 g, the car pointed into the inside of Curva Grande and the player had to
   * release, so long fast corners became a series of over-corrections onto the grass
   * (telemetry 2026-12-03 19:03).
   */
  turnInRate(v: number): number {
    const base = 3.0 / (1 + v / 50);
    if (v <= 5) return base;
    return Math.min(base, Math.max(0.3, this.gripAngle(v, TURN_IN_SLIP) / this.maxRoadWheel / turnInTime(v)));
  }

  update(dt: number, speed: number, k: DigitalKeys): void {
    const v = Math.abs(speed);
    const target = (k.left ? 1 : 0) - (k.right ? 1 : 0);
    const goal = target * this.steerLimit(v);
    const returning = Math.sign(goal) !== Math.sign(this.steer) || Math.abs(goal) < Math.abs(this.steer);
    // Self-centring also slows with speed: a fast return made small held angles impossible
    // (the key had to chatter and the car weaved at 200+ km/h). At high speed the turn-in and
    // return rates are nearly equal; when return was faster, tapping a key averaged ~20 % less
    // lock than wanted and the car drifted wide in fast sweepers (found at 260+ km/h, 740 kW).
    // Returning stays a little faster than turning in (1.5x, at least 0.8/s) so corrections and
    // catching a slide stay quick, but not so much faster that tapping loses lock.
    const turnIn = this.turnInRate(v);
    const rate = returning ? Math.min(5 / (1 + v / 25), Math.max(1.5 * turnIn, 0.8)) : turnIn;
    const ds = goal - this.steer;
    this.steer += Math.sign(ds) * Math.min(Math.abs(ds), rate * dt);
    const ramp = (cur: number, on: boolean, up: number, down: number) => {
      const t = on ? 1 : 0;
      return t > cur ? Math.min(t, cur + up * dt) : Math.max(t, cur - down * dt);
    };
    this.throttle = ramp(this.throttle, k.throttle, 5, 8);
    // Full pedal is passed through. Braking-while-turning is managed by the ABS assist level
    // (high keeps tyre usage below the limit so the car still turns), not by capping the pedal:
    // the old 30 % cap left the car unable to slow on corner entry.
    this.brake = ramp(this.brake, k.brake, 7, 8);
  }

  reset(): void { this.steer = 0; this.throttle = 0; this.brake = 0; }
}
