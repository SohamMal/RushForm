import * as THREE from 'three';
import type { SkyTheme } from './track/themes';

/** A sky at a point of the lap; between two of them the light and weather blend. */
export interface ClimateKey { s: number; sky: SkyTheme }

const hex = (a: number, b: number, t: number): number => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
const num = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The sky a share `t` of the way from `a` to `b` (both need a painted dome). */
export function mixSky(a: SkyTheme, b: SkyTheme, t: number): SkyTheme {
  if (t <= 0 || a === b) return a;
  if (t >= 1) return b;
  const p = a.dome!, q = b.dome!, turn = ((((b.azimuth - a.azimuth) % 360) + 540) % 360) - 180;
  return {
    elevation: num(a.elevation, b.elevation, t), azimuth: a.azimuth + turn * t, sun: hex(a.sun, b.sun, t), sunIntensity: num(a.sunIntensity, b.sunIntensity, t),
    haze: hex(a.haze, b.haze, t), fogNear: num(a.fogNear, b.fogNear, t), fogFar: num(a.fogFar, b.fogFar, t), turbidity: num(a.turbidity, b.turbidity, t), clouds: num(a.clouds, b.clouds, t),
    fill: [hex(a.fill[0], b.fill[0], t), hex(a.fill[1], b.fill[1], t), num(a.fill[2], b.fill[2], t)],
    dome: { zenith: hex(p.zenith, q.zenith, t), mid: hex(p.mid, q.mid, t), glow: hex(p.glow, q.glow, t), clouds: num(p.clouds, q.clouds, t), cloudColour: hex(p.cloudColour, q.cloudColour, t), stars: p.stars && q.stars, heaped: num(p.heaped ?? 0, q.heaped ?? 0, t), galaxy: num(p.galaxy ?? 0, q.galaxy ?? 0, t) },
  };
}

/** Which two keys surround track position `s`, and how far between them it is. */
export function climateAt(keys: readonly ClimateKey[], s: number, length: number): { i: number; j: number; t: number } {
  const n = keys.length;
  let i = n - 1;
  for (let q = 0; q < n; q++) if (keys[q].s <= s) i = q;
  if (s < keys[0].s) i = n - 1;
  const j = (i + 1) % n, span = (keys[j].s - keys[i].s + length) % length || length;
  return { i, j, t: Math.min(1, ((s - keys[i].s + length) % length) / span) };
}

export const sunDirection = (sky: SkyTheme, out = new THREE.Vector3()): THREE.Vector3 => out.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - sky.elevation), THREE.MathUtils.degToRad(sky.azimuth));
