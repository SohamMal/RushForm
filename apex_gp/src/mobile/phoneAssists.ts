import { assistPreset, matchPreset, type AssistPreset, type Assists } from '../sim/commands';

/**
 * Driving help on a phone. Easy and Medium are the computer's. Pro differs: a touch pedal is either pressed or
 * not and there are no gear buttons, so it keeps the automatic gearbox and the least help with which such a pedal
 * can be driven at all (tests/touch.test.ts laps each one). Braking into the corners is still up to the player.
 */
export function phonePreset(p: AssistPreset): Assists {
  return p === 'pro' ? { autoShift: true, braking: 'off', abs: 'medium', tractionControl: 'medium', steering: 'medium' } : assistPreset(p);
}

export function matchPhonePreset(a: Assists): AssistPreset | 'custom' {
  for (const p of ['easy', 'medium', 'pro'] as const) {
    const q = phonePreset(p);
    if ((Object.keys(q) as (keyof Assists)[]).every((k) => q[k] === a[k])) return p;
  }
  return 'custom';
}

/** Saved settings a phone cannot drive with: it has no gear buttons, and with no steering help a centimetre of thumb is full lock. */
export function fitPhone(a: Assists): void {
  if (matchPreset(a) === 'pro') Object.assign(a, phonePreset('pro'));
  a.autoShift = true;
  if (a.steering === 'off') a.steering = 'low';
}

/** Less tyre help than a pressed-or-not pedal can be driven with cleanly (tests/touch.test.ts). */
export const hardOnPhone = (a: Assists): boolean => [a.abs, a.tractionControl].some((l) => l === 'off' || l === 'low');
