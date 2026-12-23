import * as THREE from 'three';
import { Rng } from '../../sim/math/rng';
import type { Ground } from './themes';

/** Ground for circuits that are not on green grass: sun-dried grass tint, or a sand texture. */
export function groundTexture(kind: Ground, aniso: number, dim = 1): { map?: THREE.Texture; tint: THREE.Color } | null {
  if (kind === 'grass') return null;
  if (kind === 'dry') return { tint: new THREE.Color(1.75, 1.22, 0.7) };
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const rng = new Rng(808);
  if (kind === 'city') {
    // Dusty paving: worn concrete slabs.
    ctx.fillStyle = '#8f8678'; ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = rng.next(); ctx.fillStyle = v < 0.5 ? `rgba(70,60,50,${v * 0.22})` : `rgba(214,200,176,${(v - 0.5) * 0.3})`; ctx.fillRect(x * 64, y * 64, 63, 63); }
    for (let i = 0; i < 12000; i++) { const v = rng.next(); ctx.fillStyle = v < 0.5 ? `rgba(50,44,38,${v * 0.3})` : `rgba(225,212,190,${(v - 0.5) * 0.3})`; ctx.fillRect(rng.next() * 512, rng.next() * 512, 1 + rng.next() * 2, 1 + rng.next() * 2); }
    ctx.strokeStyle = 'rgba(48,42,36,0.35)'; ctx.lineWidth = 1.5;
    for (let i = 0; i <= 8; i++) { ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, 512); ctx.moveTo(0, i * 64); ctx.lineTo(512, i * 64); ctx.stroke(); }
  } else {
  ctx.fillStyle = kind === 'sand' ? '#b9945f' : '#c2ab74'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26000; i++) {
    const tuft = kind === 'dune' && rng.next() < 0.14, v = rng.next();
    ctx.fillStyle = tuft ? `rgba(112,122,62,${0.3 + v * 0.4})` : v < 0.5 ? `rgba(120,92,54,${v * 0.45})` : `rgba(240,218,170,${(v - 0.5) * 0.6})`;
    ctx.fillRect(rng.next() * 512, rng.next() * 512, 1 + rng.next() * 3, tuft ? 3 + rng.next() * 5 : 1 + rng.next() * 2);
  }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.repeat.set(720, 720);
  return { map: t, tint: new THREE.Color(dim, dim, dim * 1.08) };
}
