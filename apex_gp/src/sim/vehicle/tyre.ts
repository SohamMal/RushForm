import type { TyreParams } from './params';

/**
 * Combined-slip brush tyre (Fiala-style), isotropic in normalised slip space.
 *
 *   phiX = C_kappa * kappa    / (3 muX Fz)
 *   phiY = C_alpha * tanAlpha / (3 muY Fz)
 *   phi  = |(phiX, phiY)|
 *   g(phi) = 1 - (1 - phi)^3                 phi < 1   (adhesion + partial sliding)
 *          = r + (1 - r) exp(-(phi-1)/d)     phi >= 1  (full sliding, friction falls to r * peak)
 *   Fx = g muX Fz phiX/phi,  Fy = g muY Fz phiY/phi
 *
 * Properties (unit-tested):
 *  - small slip: Fx ~= C_kappa kappa, Fy ~= C_alpha tanAlpha;
 *  - (Fx/(muX Fz))^2 + (Fy/(muY Fz))^2 = g^2 <= 1  (friction ellipse);
 *  - force direction follows the slip direction, so braking and cornering share one budget.
 *
 * The sliding fall-off is an extension of the classic brush model (which has constant
 * friction once fully sliding) to give a peak-then-drop characteristic. Not calibrated.
 */
export interface TyreForces {
  fx: number;
  fy: number;
  /** Fraction of the available friction ellipse in use (0..1). */
  usage: number;
  /** Normalised combined slip (1 = fully sliding contact patch). */
  phi: number;
  /** Its longitudinal and lateral components (signed). */
  phiX: number;
  phiY: number;
  /** Effective friction coefficients used (after load sensitivity and surface grip). */
  muX: number;
  muY: number;
  /** Load-scaled stiffnesses used (N per unit slip / N per rad). */
  cKappa: number;
  cAlpha: number;
}

export function createTyreForces(): TyreForces {
  return { fx: 0, fy: 0, usage: 0, phi: 0, phiX: 0, phiY: 0, muX: 0, muY: 0, cKappa: 0, cAlpha: 0 };
}

/** Peak friction coefficient after load sensitivity (clamped to a sane band). */
export function loadSensitiveMu(t: TyreParams, fz: number): number {
  const f = 1 - t.loadSensitivity * (fz / t.nominalLoad - 1);
  return t.mu * (f < 0.6 ? 0.6 : f > 1.15 ? 1.15 : f);
}

export function brushTyre(t: TyreParams, fz: number, kappa: number, tanAlpha: number, surfaceGrip: number, out: TyreForces): TyreForces {
  if (!(fz > 1)) {
    out.fx = 0; out.fy = 0; out.usage = 0; out.phi = 0; out.phiX = 0; out.phiY = 0;
    out.muX = 0; out.muY = 0; out.cKappa = 0; out.cAlpha = 0;
    return out;
  }
  const mu = loadSensitiveMu(t, fz) * surfaceGrip;
  const muX = mu * t.muXScale, muY = mu;
  const stiffScale = Math.pow(fz / t.nominalLoad, -t.stiffnessLoadExponent);
  const cK = t.cKappa * fz * stiffScale;
  const cA = t.cAlpha * fz * stiffScale;
  const phiX = (cK * kappa) / (3 * muX * fz);
  const phiY = (cA * tanAlpha) / (3 * muY * fz);
  const phi = Math.sqrt(phiX * phiX + phiY * phiY);
  out.muX = muX; out.muY = muY; out.cKappa = cK; out.cAlpha = cA; out.phi = phi; out.phiX = phiX; out.phiY = phiY;
  if (phi < 1e-12) { out.fx = 0; out.fy = 0; out.usage = 0; return out; }
  let g: number;
  if (phi < 1) {
    const q = 1 - phi;
    g = 1 - q * q * q;
  } else {
    g = t.slideRatio + (1 - t.slideRatio) * Math.exp(-(phi - 1) / t.slideDecay);
  }
  out.fx = (g * muX * fz * phiX) / phi;
  out.fy = (g * muY * fz * phiY) / phi;
  out.usage = g;
  return out;
}

/** d(g)/d(phi) normalised to 1 at phi = 0: the local stiffness fraction used for implicit wheel-spin integration. */
export function brushStiffnessFraction(phi: number): number {
  if (phi >= 1) return 0;
  const q = 1 - phi;
  return q * q;
}
