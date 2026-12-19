import * as THREE from 'three';
import { Rng } from '../../sim/math/rng';
import type { Ground } from './themes';

/** Ground for circuits that are not on green grass: sun-dried grass tint, or a sand texture. */
export function groundTexture(kind: Ground, aniso: number, dim = 1): { map?: THREE.Texture; tint: THREE.Color } | null {
  if (kind === 'grass') return null;
  if (kind === 'dry') return { tint: new THREE.Color(1.75, 1.22, 0.7) };
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const rng = new Rng(808);
  ctx.fillStyle = kind === 'sand' ? '#b9945f' : '#c2ab74'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26000; i++) {
    const tuft = kind === 'dune' && rng.next() < 0.14, v = rng.next();
    ctx.fillStyle = tuft ? `rgba(112,122,62,${0.3 + v * 0.4})` : v < 0.5 ? `rgba(120,92,54,${v * 0.45})` : `rgba(240,218,170,${(v - 0.5) * 0.6})`;
    ctx.fillRect(rng.next() * 512, rng.next() * 512, 1 + rng.next() * 3, tuft ? 3 + rng.next() * 5 : 1 + rng.next() * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.repeat.set(720, 720);
  return { map: t, tint: new THREE.Color(dim, dim, dim * 1.08) };
}
