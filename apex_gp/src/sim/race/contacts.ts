import type { Vehicle } from '../vehicle/vehicle';
import type { Simulation } from '../world';

/**
 * Car-to-car contact (planar), the same impulse model as the barrier response in world.ts.
 * Each car body is approximated by three circles along its centreline (radius = half the body
 * width; centres at 0 and +-1.85 m, which spans the 5.6 m body). Overlapping circles are pushed
 * apart (half each) and a restitution + Coulomb-friction impulse is applied at the contact point,
 * changing both cars' linear and yaw velocities. A documented approximation: no wheel interlocking,
 * no damage, no vertical motion.
 */
const RESTITUTION = 0.2;
const FRICTION = 0.3;
const OFFSETS = [1.85, 0, -1.85];

export interface ContactCar { readonly sim: Simulation; readonly inPit?: boolean; readonly finished?: boolean }

/** Number of contacts (impulses) since the start, for tests/telemetry. */
export const contactStats: { impulses: number; onContact: ((i: number, j: number, speed: number) => void) | null } = { impulses: 0, onContact: null };

export function resolveCarContacts(cars: readonly ContactCar[], report?: (i:number,j:number,speed:number)=>void): void {
  const n = cars.length;
  for (let i = 0; i < n; i++) {
    if (cars[i].finished || cars[i].inPit) continue;
    const a = cars[i].sim.vehicle;
    for (let j = i + 1; j < n; j++) {
      if (cars[j].finished || cars[j].inPit) continue;
      const b = cars[j].sim.vehicle;
      const dx0 = b.x - a.x, dy0 = b.y - a.y;
      if (dx0 * dx0 + dy0 * dy0 > 49) continue; // > 7 m apart: cannot touch
      const hit = resolvePair(a, b);
      if (hit > 0) report?.(i,j,hit);
      if (hit > 0 && contactStats.onContact) contactStats.onContact(i, j, hit);
      if (hit >= 0) {
        cars[i].sim.writeSnapshot(cars[i].sim.curr);
        cars[j].sim.writeSnapshot(cars[j].sim.curr);
      }
    }
  }
}

/** Returns -1 for no overlap, else the largest closing speed (m/s) resolved (0 if only separated). */
function resolvePair(a: Vehicle, b: Vehicle): number {
  const ra = a.p.bodyWidth / 2, rb = b.p.bodyWidth / 2;
  const ca = Math.cos(a.yaw), sa = Math.sin(a.yaw), cb = Math.cos(b.yaw), sb = Math.sin(b.yaw);
  let hit = -1;
  for (const oa of OFFSETS) {
    for (const ob of OFFSETS) {
      const ax = a.x + ca * oa, ay = a.y + sa * oa;
      const bx = b.x + cb * ob, by = b.y + sb * ob;
      let nx = bx - ax, ny = by - ay;
      const d = Math.hypot(nx, ny);
      const pen = ra + rb - d;
      if (pen <= 0 || d < 1e-6) continue;
      nx /= d; ny /= d;
      if (hit < 0) hit = 0;
      // Separate (half each).
      a.x -= nx * pen * 0.5; a.y -= ny * pen * 0.5;
      b.x += nx * pen * 0.5; b.y += ny * pen * 0.5;
      // Contact point and lever arms.
      const px = ax + nx * ra, py = ay + ny * ra;
      const rax = px - a.x, ray = py - a.y, rbx = px - b.x, rby = py - b.y;
      // World velocities of the contact point on each body.
      let avx = ca * a.vx - sa * a.vy, avy = sa * a.vx + ca * a.vy;
      let bvx = cb * b.vx - sb * b.vy, bvy = sb * b.vx + cb * b.vy;
      const vax = avx - a.r * ray, vay = avy + a.r * rax;
      const vbx = bvx - b.r * rby, vby = bvy + b.r * rbx;
      const rvx = vbx - vax, rvy = vby - vay;
      const vn = rvx * nx + rvy * ny;
      if (vn >= 0) continue; // already separating
      contactStats.impulses++;
      if (-vn > hit) hit = -vn;
      const ma = a.p.mass, mb = b.p.mass, Ia = a.p.inertiaYaw, Ib = b.p.inertiaYaw;
      const rna = rax * ny - ray * nx, rnb = rbx * ny - rby * nx;
      const jn = (-(1 + RESTITUTION) * vn) / (1 / ma + 1 / mb + (rna * rna) / Ia + (rnb * rnb) / Ib);
      const tx = -ny, ty = nx;
      const vt = rvx * tx + rvy * ty;
      const rta = rax * ty - ray * tx, rtb = rbx * ty - rby * tx;
      let jt = -vt / (1 / ma + 1 / mb + (rta * rta) / Ia + (rtb * rtb) / Ib);
      const jtMax = FRICTION * jn;
      jt = jt > jtMax ? jtMax : jt < -jtMax ? -jtMax : jt;
      const jx = jn * nx + jt * tx, jy = jn * ny + jt * ty;
      avx -= jx / ma; avy -= jy / ma;
      bvx += jx / mb; bvy += jy / mb;
      a.r -= (rax * jy - ray * jx) / Ia;
      b.r += (rbx * jy - rby * jx) / Ib;
      a.vx = ca * avx + sa * avy; a.vy = -sa * avx + ca * avy;
      b.vx = cb * bvx + sb * bvy; b.vy = -sb * bvx + cb * bvy;
    }
  }
  return hit;
}
