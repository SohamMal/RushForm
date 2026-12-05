import type { VehicleParams } from './vehicle/params';

/**
 * Simple lateral-capability estimate of a car, a(v) = mu * (g + k v^2), shared by everything that
 * needs to "know" the car's grip without running the tyre model: the safe-speed profile (test
 * driver, braking assist) and the keyboard steering assist.
 * mu: 92 % of the weaker axle's peak friction (load sensitivity and combined slip cost the rest;
 * checked against the ramp-steer scenario: 1.95 g at 72 km/h, 4.5 g at 252 km/h).
 * k: downforce per unit mass per (m/s)^2.
 * peakSlip: front tyre slip angle (rad) at peak lateral force, pure cornering at nominal load
 * (brush model: tan(alpha) = 3 mu / C_alpha per unit load). Used to size the steering assist.
 */
export interface GripEstimate { mu: number; k: number; peakSlip?: number }

export function estimateGrip(p: VehicleParams): GripEstimate {
  return {
    mu: 0.92 * Math.min(p.tyreFront.mu, p.tyreRear.mu),
    k: (0.5 * p.aero.airDensity * p.aero.clA) / p.mass,
    peakSlip: Math.atan((3 * p.tyreFront.mu) / p.tyreFront.cAlpha),
  };
}

export const lateralCapability = (e: GripEstimate, v: number): number => e.mu * (9.81 + e.k * v * v);
