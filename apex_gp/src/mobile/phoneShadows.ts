import type { PresetSpec } from '../render/scene';

/** Real shadows on a phone: nicer, about 40 % more work per frame, so off until asked for. Read when the game loads. */
const KEY = 'rushform.mobileShadows.v1';

export const PHONE_SHADOWS: Partial<PresetSpec> = { cascades: 2, shadowFar: 200, shadowMapSize: 1024 };

export function phoneShadows(): boolean { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } }
export function setPhoneShadows(on: boolean): void { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* not kept */ } }
