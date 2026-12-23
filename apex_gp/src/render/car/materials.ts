import * as THREE from 'three';
import { TEAMS, type Team } from '../../sim/race/roster';

/**
 * Materials and the original "Apex GP" livery for the code-authored car.
 * Everything here is original: invented team, invented wordmarks, no real sponsors.
 *
 * Livery textures are painted in loft UV space: u runs along the car (rear → front over
 * CAR_X0..CAR_X0+CAR_LEN), v runs around each section (0 bottom, .25 right, .5 top, .75 left).
 */
export const CAR_X0 = -2.5;
export const CAR_LEN = 5.75;

/** Livery: a team's colours and the car's race number. The default is the player's Apex GP car. */
export interface Livery { team: Team; number: number; helmet?: string }
export const DEFAULT_LIVERY: Livery = { team: TEAMS[0], number: 26 };

interface Painter { ctx: CanvasRenderingContext2D; W: number; H: number; ux: (x: number) => number; vy: (v: number) => number }

/** Canvas painter in logical W x H units; `scale` sets the pixel resolution (for lighter AI liveries). */
function painter(W: number, H: number, scale = 1): [HTMLCanvasElement, Painter] {
  const c = document.createElement('canvas');
  c.width = Math.round(W * scale); c.height = Math.round(H * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  if (scale !== 1) ctx.scale(scale, scale);
  return [c, { ctx, W, H, ux: (x) => ((x - CAR_X0) / CAR_LEN) * W, vy: (v) => (1 - v) * H }];
}

function tex(c: HTMLCanvasElement, aniso: number, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  return t;
}

/** Text readable on the right side (v≈.25) or, rotated 180°, on the left side (v≈.75). */
function sideText(p: Painter, text: string, x: number, v: number, px: number, color: string, left: boolean, font = 'Arial Black, Arial, sans-serif'): void {
  const { ctx } = p;
  ctx.save();
  ctx.translate(p.ux(x), p.vy(v));
  if (left) ctx.rotate(Math.PI);
  ctx.font = `900 ${px}px ${font}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** A swoosh band between two v-curves, mirrored onto both sides. */
function band(p: Painter, xs: number[], vLo: number[], vHi: number[], color: string): void {
  const { ctx } = p;
  for (const mirror of [false, true]) {
    const m = (v: number) => (mirror ? 1 - v : v);
    ctx.beginPath();
    xs.forEach((x, i) => (i ? ctx.lineTo(p.ux(x), p.vy(m(vLo[i]))) : ctx.moveTo(p.ux(x), p.vy(m(vLo[i])))));
    for (let i = xs.length - 1; i >= 0; i--) ctx.lineTo(p.ux(xs[i]), p.vy(m(vHi[i])));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
}

export function bodyLivery(aniso: number, lv: Livery = DEFAULT_LIVERY, res = 4096): THREE.Texture {
  const NAVY = lv.team.base, NAVY_DARK = lv.team.dark, LIME = lv.team.accent, WHITE = lv.team.stripe;
  const num = String(lv.number);
  const [c, p] = painter(4096, 1024, res / 4096);
  const { ctx, W, H } = p;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, NAVY_DARK); g.addColorStop(0.5, NAVY); g.addColorStop(1, NAVY_DARK);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Underside: bare carbon tone.
  ctx.fillStyle = '#121418'; ctx.fillRect(0, p.vy(0.1), W, H - p.vy(0.1)); ctx.fillRect(0, 0, W, p.vy(0.9));
  // Lime spine along the top, widening over the nose.
  band(p, [CAR_X0, -1.2, 0.0, 1.2, 2.2, 3.3], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5], [0.515, 0.52, 0.52, 0.53, 0.56, 0.6], LIME);
  // Side swoosh from the nose back along the chassis.
  band(p, [3.3, 2.6, 1.8, 1.2, 0.6], [0.3, 0.3, 0.33, 0.36, 0.4], [0.36, 0.37, 0.38, 0.4, 0.41], LIME);
  band(p, [3.3, 2.6, 1.8, 1.2, 0.6], [0.285, 0.288, 0.318, 0.348, 0.392], [0.3, 0.3, 0.33, 0.36, 0.4], WHITE);
  // Engine cover: lime fade band.
  band(p, [-0.3, -0.8, -1.4, -1.9], [0.36, 0.34, 0.33, 0.33], [0.42, 0.4, 0.38, 0.36], LIME);
  // Race number on the nose sides and engine cover; wordmarks.
  for (const left of [false, true]) {
    const v = left ? 0.75 : 0.25;
    sideText(p, num, -0.75, left ? 0.665 : 0.335, 88, WHITE, left);
    sideText(p, lv.team.name, 1.55, v + (left ? -0.06 : 0.06), 70, WHITE, left);
  }
  // Number on top of the nose, reading from the front.
  ctx.save();
  ctx.translate(p.ux(2.9), p.vy(0.5));
  ctx.rotate(-Math.PI / 2);
  ctx.font = '900 120px Arial Black, Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = NAVY_DARK;
  ctx.fillText(num, 0, 0);
  ctx.restore();
  return tex(c, aniso);
}

export function podLivery(aniso: number, lv: Livery = DEFAULT_LIVERY, res = 4096): THREE.Texture {
  const NAVY = lv.team.base, LIME = lv.team.accent, WHITE = lv.team.stripe;
  const [c, p] = painter(4096, 1024, res / 4096);
  const { ctx, W, H } = p;
  ctx.fillStyle = NAVY; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#121418'; ctx.fillRect(0, p.vy(0.12), W, H - p.vy(0.12)); ctx.fillRect(0, 0, W, p.vy(0.88));
  // Lime leading-edge lip and a downwash stripe sweeping back along the pod top.
  band(p, [1.0, 0.75, 0.2, -0.6, -1.4], [0.36, 0.36, 0.38, 0.4, 0.42], [0.47, 0.44, 0.42, 0.43, 0.44], LIME);
  ctx.fillStyle = LIME; ctx.fillRect(p.ux(0.9), p.vy(0.62), p.ux(1.0) - p.ux(0.9), p.vy(0.38) - p.vy(0.62));
  for (const left of [false, true]) {
    sideText(p, lv.team.name, -0.1, left ? 0.75 : 0.25, 110, WHITE, left);
    sideText(p, 'KESTREL ENGINEERING', -0.15, left ? 0.82 : 0.18, 44, WHITE, left, 'Arial, sans-serif');
  }
  return tex(c, aniso);
}

/** Twill carbon weave, used as colour map (subtle) and roughness map. */
export function carbonTextures(aniso: number): { map: THREE.Texture; rough: THREE.Texture } {
  const n = 256, cell = 16;
  const [c, p] = painter(n, n);
  const [rc, rp] = painter(n, n);
  for (let y = 0; y < n; y += cell / 2) {
    for (let x = 0; x < n; x += cell / 2) {
      const k = (Math.floor(x / (cell / 2)) + Math.floor(y / (cell / 2))) % 4;
      const along = k < 2;
      const grad = p.ctx.createLinearGradient(x, y, along ? x + cell / 2 : x, along ? y : y + cell / 2);
      grad.addColorStop(0, '#1a1c20'); grad.addColorStop(0.5, '#2b2e33'); grad.addColorStop(1, '#16181b');
      p.ctx.fillStyle = grad; p.ctx.fillRect(x, y, cell / 2, cell / 2);
      rp.ctx.fillStyle = along ? '#5a5a5a' : '#808080'; rp.ctx.fillRect(x, y, cell / 2, cell / 2);
    }
  }
  const map = tex(c, aniso), rough = tex(rc, aniso, false);
  for (const t of [map, rough]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(24, 24); }
  return { map, rough };
}

/** Tyre sidewall: dark rubber with a coloured compound band and generic wordmark. */
export function sidewallTexture(aniso: number, band: string): THREE.Texture {
  const [c, p] = painter(2048, 64);
  const { ctx, W, H } = p;
  ctx.fillStyle = '#141416'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = band; ctx.fillRect(0, H * 0.38, W, H * 0.16);
  ctx.font = '900 22px Arial Black, Arial, sans-serif';
  ctx.fillStyle = '#d9d9d6'; ctx.textBaseline = 'middle';
  for (let i = 0; i < 2; i++) ctx.fillText('APEX  RACE  SLICK', W * (0.12 + i * 0.5), H * 0.76);
  return tex(c, aniso);
}

/** Transparent wordmark decal (e.g. for endplates). */
export function wordmarkDecal(aniso: number, text: string, color: string): THREE.Texture {
  const [c, p] = painter(1024, 256);
  p.ctx.font = '900 150px Arial Black, Arial, sans-serif';
  p.ctx.textAlign = 'center'; p.ctx.textBaseline = 'middle';
  p.ctx.fillStyle = color;
  p.ctx.fillText(text, 512, 132);
  return tex(c, aniso);
}

export interface CarMaterials {
  body: THREE.MeshPhysicalMaterial;
  pods: THREE.MeshPhysicalMaterial;
  paint: THREE.MeshPhysicalMaterial;
  accent: THREE.MeshPhysicalMaterial;
  carbon: THREE.MeshPhysicalMaterial;
  carbonMatte: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  sidewallF: THREE.MeshStandardMaterial;
  sidewallR: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  helmet: THREE.MeshPhysicalMaterial;
  visor: THREE.MeshPhysicalMaterial;
  rainLight: THREE.MeshStandardMaterial;
  disc: THREE.MeshStandardMaterial;
  decalApex: THREE.MeshPhysicalMaterial;
}

/** The materials a livery changes (everything else is shared between cars). */
export type LiveryMaterials = Pick<CarMaterials, 'body' | 'pods' | 'paint' | 'accent' | 'helmet' | 'decalApex' | 'rainLight'>;

export function createLiveryMaterials(aniso: number, lv: Livery = DEFAULT_LIVERY, res = 4096): LiveryMaterials {
  // Painted carbon: a dielectric base under a hard clear coat; the coat carries the sharp reflections.
  const coat = { clearcoat: 1, clearcoatRoughness: 0.04, metalness: 0.12, roughness: 0.32 };
  const t = lv.team;
  return {
    body: new THREE.MeshPhysicalMaterial({ ...coat, map: bodyLivery(aniso, lv, res) }),
    pods: new THREE.MeshPhysicalMaterial({ ...coat, map: podLivery(aniso, lv, res) }),
    paint: new THREE.MeshPhysicalMaterial({ ...coat, color: t.base }),
    accent: new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.08, metalness: 0.1, roughness: 0.35, color: t.accent }),
    helmet: new THREE.MeshPhysicalMaterial({ color: lv.helmet ?? t.accent, clearcoat: 1, clearcoatRoughness: 0.05, roughness: 0.3, metalness: 0.1 }),
    decalApex: new THREE.MeshPhysicalMaterial({ map: wordmarkDecal(aniso, t.name, t.accent), transparent: true, alphaTest: 0.3, roughness: 0.38, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, polygonOffset: true, polygonOffsetFactor: -2 }),
    rainLight: new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a1a, emissiveIntensity: 2.2 }),
  };
}

export function createCarMaterials(aniso: number, lv: Livery = DEFAULT_LIVERY): CarMaterials {
  const carbonT = carbonTextures(aniso);
  const l = createLiveryMaterials(aniso, lv);
  return {
    body: l.body,
    pods: l.pods,
    paint: l.paint,
    accent: l.accent,
    carbon: new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: carbonT.map, roughnessMap: carbonT.rough, roughness: 0.55, metalness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
    carbonMatte: new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.75, metalness: 0.1 }),
    black: new THREE.MeshStandardMaterial({ color: 0x07080a, roughness: 0.9 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1f2023, roughness: 0.88, metalness: 0 }), // slicks read dark grey, not black
    sidewallF: new THREE.MeshStandardMaterial({ map: sidewallTexture(aniso, '#d8262f'), roughness: 0.85 }),
    sidewallR: new THREE.MeshStandardMaterial({ map: sidewallTexture(aniso, '#d8262f'), roughness: 0.85 }),
    rim: new THREE.MeshStandardMaterial({ color: 0x24272b, metalness: 0.9, roughness: 0.3 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x8a7a68, metalness: 1, roughness: 0.35 }),
    helmet: l.helmet,
    visor: new THREE.MeshPhysicalMaterial({ color: 0x0c0f14, metalness: 0.9, roughness: 0.05, clearcoat: 1 }),
    rainLight: l.rainLight,
    disc: new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.6, metalness: 0.5 }),
    decalApex: l.decalApex,
  };
}
