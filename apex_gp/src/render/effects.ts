import * as THREE from 'three';
import type { Vehicle } from '../sim/vehicle/vehicle';
import type { VehicleSnapshot } from '../sim/world';
import { emitCount, wheelFx } from './effectsModel';

/**
 * Live effects from the player's car: skid marks laid on the road, tyre smoke, grass/gravel dust
 * and sparks from the floor when the car bottoms out. Rules in effectsModel.ts; this file only
 * draws. Everything is procedural.
 */

/** World position (three.js, y up) of a body-frame point (bx forward, by left) at height h. */
function bodyToWorld(s: VehicleSnapshot, bx: number, by: number, h: number, out: THREE.Vector3): THREE.Vector3 {
  const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
  return out.set(s.x + c * bx - sn * by, h, -(s.y + sn * bx + c * by));
}

// ---------------------------------------------------------------- skid marks

/** A continuous tyre mark (u along, v across): dark rubber with fine longitudinal grain and soft edges. */
function markTexture(aniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 32;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  const img = ctx.createImageData(256, 32);
  let seed = 991;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const grain = Array.from({ length: 32 }, () => 0.75 + rnd() * 0.25); // tread grooves run along the mark
  for (let y = 0; y < 32; y++) {
    const v = (y - 15.5) / 16, edge = Math.max(0, 1 - v ** 4);
    for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      img.data[i] = 12; img.data[i + 1] = 12; img.data[i + 2] = 13;
      img.data[i + 3] = Math.round(255 * edge * grain[y] * (0.88 + rnd() * 0.12));
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

const MARK_SEGMENTS = 6000;
const MARK_STEP = 0.35; // m between mark vertices

class SkidMarks {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly col: THREE.BufferAttribute;
  private readonly uv: THREE.BufferAttribute;
  private next = 0;
  /** Per wheel: last edge (left x,z / right x,z), distance along, and whether a mark is in progress. */
  private readonly last = [0, 1, 2, 3].map(() => ({ on: false, lx: 0, lz: 0, rx: 0, rz: 0, cx: 0, cz: 0, u: 0, a: 0 }));

  constructor(aniso: number) {
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(MARK_SEGMENTS * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(MARK_SEGMENTS * 16), 4).setUsage(THREE.DynamicDrawUsage);
    this.uv = new THREE.BufferAttribute(new Float32Array(MARK_SEGMENTS * 8), 2).setUsage(THREE.DynamicDrawUsage);
    const nrm = new Float32Array(MARK_SEGMENTS * 12);
    for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
    const idx = new Uint32Array(MARK_SEGMENTS * 6);
    for (let k = 0; k < MARK_SEGMENTS; k++) {
      const q = k * 4;
      idx.set([q, q + 1, q + 2, q + 1, q + 3, q + 2], k * 6);
    }
    g.setAttribute('position', this.pos);
    g.setAttribute('color', this.col);
    g.setAttribute('uv', this.uv);
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const map = markTexture(aniso);
    const m = new THREE.MeshStandardMaterial({
      map, vertexColors: true, transparent: true, depthWrite: false, roughness: 0.85, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'skid-marks';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 4;
  }

  /** Continue (or start) wheel i's mark at contact centre (x, z) with heading `head` (three.js yaw), half width hw. */
  add(i: number, x: number, z: number, headX: number, headZ: number, hw: number, alpha: number): void {
    const L = this.last[i];
    // Lateral direction in the ground plane, perpendicular to the wheel heading.
    const px = -headZ * hw, pz = headX * hw;
    if (!L.on) {
      Object.assign(L, { on: true, lx: x + px, lz: z + pz, rx: x - px, rz: z - pz, cx: x, cz: z, u: 0, a: 0 });
      return;
    }
    const d = Math.hypot(x - L.cx, z - L.cz);
    if (d < MARK_STEP) return;
    if (d > 4) { this.lift(i); return; } // teleport (reset) or a frame hitch: don't draw a long smear
    const k = this.next, y = 0.012, u1 = L.u + d / 3;
    this.pos.array.set([L.lx, y, L.lz, L.rx, y, L.rz, x + px, y, z + pz, x - px, y, z - pz], k * 12);
    this.uv.array.set([L.u, 0, L.u, 1, u1, 0, u1, 1], k * 8);
    this.col.array.set([1, 1, 1, L.a, 1, 1, 1, L.a, 1, 1, 1, alpha, 1, 1, 1, alpha], k * 16);
    this.pos.addUpdateRange(k * 12, 12); this.pos.needsUpdate = true;
    this.uv.addUpdateRange(k * 8, 8); this.uv.needsUpdate = true;
    this.col.addUpdateRange(k * 16, 16); this.col.needsUpdate = true;
    this.next = (k + 1) % MARK_SEGMENTS;
    Object.assign(L, { lx: x + px, lz: z + pz, rx: x - px, rz: z - pz, cx: x, cz: z, u: u1, a: alpha });
  }

  /** End wheel i's mark: the last segment fades to nothing. */
  lift(i: number): void { this.last[i].on = false; }

  clear(): void {
    (this.col.array as Float32Array).fill(0);
    this.col.clearUpdateRanges(); this.col.needsUpdate = true;
    for (let i = 0; i < 4; i++) this.lift(i);
  }

  get segments(): number { return this.next; }
}

// ---------------------------------------------------------------- particles

const VERT = /* glsl */ `
attribute float size;
attribute float alpha;
attribute vec3 pcolor;
uniform float uScale;
varying float vAlpha;
varying vec3 vColor;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * uScale / max(0.1, -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
  vAlpha = alpha;
  vColor = pcolor;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform float uHard;
varying float vAlpha;
varying vec3 vColor;
#include <fog_pars_fragment>
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r2 = dot(d, d) * 4.0;
  if (r2 > 1.0) discard;
  // Soft puff (smoke) or hot core (sparks).
  float a = mix(pow(1.0 - r2, 1.5), pow(1.0 - r2, 3.0), uHard) * vAlpha;
  gl_FragColor = vec4(vColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** `trail` (s): also draw each particle as a line from where it was `trail` seconds ago (spark streaks). */
interface PoolSpec { capacity: number; additive: boolean; hard: number; trail?: number }

/** A fixed pool of CPU-simulated point particles. */
class ParticlePool {
  readonly points: THREE.Points;
  readonly lines: THREE.LineSegments | null = null;
  private readonly lp: Float32Array | null = null;
  private readonly lc: Float32Array | null = null;
  private readonly trail: number;
  readonly material: THREE.ShaderMaterial;
  private readonly n: number;
  private readonly p: Float32Array; // position
  private readonly c: Float32Array; // colour
  private readonly sz: Float32Array;
  private readonly al: Float32Array;
  private readonly v: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly size0: Float32Array;
  private readonly size1: Float32Array;
  private readonly a0: Float32Array;
  private readonly drag: Float32Array;
  private readonly grav: Float32Array;
  private readonly c0: Float32Array; // start colour (hot sparks)
  private readonly c1: Float32Array; // end colour
  private next = 0;
  alive = 0;

  constructor(spec: PoolSpec) {
    const n = (this.n = spec.capacity);
    this.p = new Float32Array(n * 3); this.c = new Float32Array(n * 3); this.c0 = new Float32Array(n * 3); this.c1 = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.sz = new Float32Array(n); this.al = new Float32Array(n);
    this.life = new Float32Array(n); this.maxLife = new Float32Array(n);
    this.size0 = new Float32Array(n); this.size1 = new Float32Array(n); this.a0 = new Float32Array(n);
    this.drag = new Float32Array(n); this.grav = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pcolor', new THREE.BufferAttribute(this.c, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.sz, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: true,
      blending: spec.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 600 }, uHard: { value: spec.hard } }]),
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = spec.additive ? 11 : 10;
    this.trail = spec.trail ?? 0;
    if (this.trail > 0) {
      this.lp = new Float32Array(n * 6); this.lc = new Float32Array(n * 6);
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.BufferAttribute(this.lp, 3).setUsage(THREE.DynamicDrawUsage));
      lg.setAttribute('color', new THREE.BufferAttribute(this.lc, 3).setUsage(THREE.DynamicDrawUsage));
      this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
      }));
      this.lines.frustumCulled = false;
      this.lines.renderOrder = 12;
    }
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, o: {
    life: number; size0: number; size1: number; alpha: number; drag: number; gravity: number;
    r: number; g: number; b: number; r0?: number; g0?: number; b0?: number;
  }): void {
    const i = this.next;
    this.next = (i + 1) % this.n;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.c.set([o.r0 ?? o.r, o.g0 ?? o.g, o.b0 ?? o.b], i * 3);
    this.c1.set([o.r, o.g, o.b], i * 3);
    this.c0.set([o.r0 ?? o.r, o.g0 ?? o.g, o.b0 ?? o.b], i * 3);
    this.life[i] = 0; this.maxLife[i] = o.life;
    this.size0[i] = o.size0; this.size1[i] = o.size1; this.a0[i] = o.alpha;
    this.drag[i] = o.drag; this.grav[i] = o.gravity;
  }

  /** Advance every particle by dt; `cool` blends the start colour into the end colour over life. */
  update(dt: number, wind: THREE.Vector3): void {
    let alive = 0;
    const g = this.points.geometry;
    for (let i = 0; i < this.n; i++) {
      const m = this.maxLife[i];
      if (m <= 0) continue;
      const t = (this.life[i] += dt);
      if (t >= m) { this.maxLife[i] = 0; this.al[i] = 0; this.sz[i] = 0; if (this.lc) this.lc.fill(0, i * 6, i * 6 + 6); continue; }
      alive++;
      const u = t / m, j = i * 3, k = Math.exp(-this.drag[i] * dt);
      this.v[j] = wind.x + (this.v[j] - wind.x) * k;
      this.v[j + 1] = (this.v[j + 1] - this.grav[i] * dt) * (this.grav[i] > 0 ? 1 : k);
      this.v[j + 2] = wind.z + (this.v[j + 2] - wind.z) * k;
      this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt;
      if (this.p[j + 1] < 0.02 && this.v[j + 1] < 0) { this.p[j + 1] = 0.02; this.v[j + 1] *= -0.35; this.v[j] *= 0.7; this.v[j + 2] *= 0.7; }
      this.sz[i] = this.size0[i] + (this.size1[i] - this.size0[i]) * Math.sqrt(u);
      // Quick fade-in, long fade-out.
      this.al[i] = this.a0[i] * Math.min(1, u * 12) * (1 - u) * (1 - u * 0.5);
      if (this.c0[j] !== this.c1[j] || this.c0[j + 1] !== this.c1[j + 1]) {
        // Sparks cool from white-hot to orange.
        const h = Math.max(0, 1 - u * 1.6);
        this.c[j] = this.c1[j] + (this.c0[j] - this.c1[j]) * h;
        this.c[j + 1] = this.c1[j + 1] + (this.c0[j + 1] - this.c1[j + 1]) * h;
        this.c[j + 2] = this.c1[j + 2] + (this.c0[j + 2] - this.c1[j + 2]) * h;
      }
    }
    if (this.lp && this.lc) {
      // Streak: head at the particle, tail where it was `trail` s ago; the tail fades to black (additive = invisible).
      for (let i = 0; i < this.n; i++) {
        if (this.maxLife[i] <= 0) continue;
        const j = i * 3, q = i * 6, a = this.al[i];
        this.lp[q] = this.p[j]; this.lp[q + 1] = this.p[j + 1]; this.lp[q + 2] = this.p[j + 2];
        this.lp[q + 3] = this.p[j] - this.v[j] * this.trail; this.lp[q + 4] = this.p[j + 1] - this.v[j + 1] * this.trail; this.lp[q + 5] = this.p[j + 2] - this.v[j + 2] * this.trail;
        this.lc[q] = Math.min(1, this.c[j] * 0.45) * a; this.lc[q + 1] = Math.min(1, this.c[j + 1] * 0.4) * a; this.lc[q + 2] = Math.min(1, this.c[j + 2] * 0.4) * a;
        this.lc[q + 3] = 0; this.lc[q + 4] = 0; this.lc[q + 5] = 0;
      }
      const lg = this.lines!.geometry;
      (lg.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (lg.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    }
    this.alive = alive;
    for (const name of ['position', 'pcolor', 'size', 'alpha']) (g.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
  }

  clear(): void { this.maxLife.fill(0); this.al.fill(0); this.sz.fill(0); this.lc?.fill(0); this.alive = 0; }
}

// ---------------------------------------------------------------- car effects

export class CarEffects {
  readonly group = new THREE.Group();
  private readonly marks: SkidMarks;
  private readonly smoke: ParticlePool;
  private readonly sparks: ParticlePool;
  private readonly carry = [0, 1, 2, 3].map(() => ({ smoke: { v: 0 }, dust: { v: 0 }, sparks: { v: 0 } }));
  private readonly tmp = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private readonly lastPos = new THREE.Vector3();
  private hasLast = false;
  private readonly wind = new THREE.Vector3(0.6, 0, 0.3);
  private readonly size = new THREE.Vector2();
  private rnd = 12345;
  /** Smoothed skid-mark intensity per wheel (slip flickers around the threshold; marks should not). */
  private readonly markLevel = [0, 0, 0, 0];

  constructor(aniso: number, quality: 'low' | 'medium' | 'high') {
    const scale = quality === 'low' ? 0.5 : quality === 'high' ? 1.5 : 1;
    this.marks = new SkidMarks(aniso);
    this.smoke = new ParticlePool({ capacity: Math.round(1400 * scale), additive: false, hard: 0 });
    this.sparks = new ParticlePool({ capacity: Math.round(700 * scale), additive: true, hard: 1, trail: 0.02 });
    this.group.name = 'car-effects';
    this.group.add(this.marks.mesh, this.smoke.points, this.sparks.points, this.sparks.lines!);
  }

  private rand(): number {
    this.rnd ^= this.rnd << 13; this.rnd ^= this.rnd >>> 17; this.rnd ^= this.rnd << 5;
    return (this.rnd >>> 0) / 4294967296;
  }

  /** After a reset/teleport: stop marks joining across the jump. Marks already laid stay. */
  reset(): void {
    for (let i = 0; i < 4; i++) { this.marks.lift(i); this.markLevel[i] = 0; }
    this.smoke.clear(); this.sparks.clear();
    this.hasLast = false;
  }

  get stats(): { markSegments: number; smoke: number; sparks: number } {
    return { markSegments: this.marks.segments, smoke: this.smoke.alive, sparks: this.sparks.alive };
  }

  update(dt: number, s: VehicleSnapshot, v: Vehicle, camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer): void {
    if (dt <= 0) return;
    // Point size: pixels per metre at 1 m distance.
    renderer.getDrawingBufferSize(this.size);
    const pxPerM = this.size.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    this.smoke.material.uniforms.uScale.value = pxPerM;
    this.sparks.material.uniforms.uScale.value = pxPerM;

    // Car velocity in the world from the rendered pose.
    bodyToWorld(s, 0, 0, 0, this.tmp);
    if (this.hasLast) this.vel.subVectors(this.tmp, this.lastPos).divideScalar(dt);
    else this.vel.set(0, 0, 0);
    if (this.vel.lengthSq() > 120 * 120) this.vel.set(0, 0, 0); // teleport
    this.lastPos.copy(this.tmp); this.hasLast = true;
    const speed = v.speed;
    const hx = Math.cos(s.yaw), hz = -Math.sin(s.yaw); // car heading in three.js x/z

    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i];
      const susp = w.isFront ? v.p.suspensionFront : v.p.suspensionRear;
      const fx = wheelFx({ phi: w.forces.phi, slipRatio: w.slipRatio, surface: w.surface.surface, compression: w.compression, bumpTravel: susp.bumpTravel }, speed);
      const c = bodyToWorld(s, w.bx, w.by, 0, this.tmp);
      const cx = c.x, cz = c.z;

      // Skid mark along the wheel's heading.
      const lvl = (this.markLevel[i] += (fx.mark - this.markLevel[i]) * Math.min(1, dt * (fx.mark > this.markLevel[i] ? 25 : 6)));
      if (lvl > 0.03) {
        const a = s.yaw + s.wheelSteer[i];
        this.marks.add(i, cx, cz, Math.cos(a), -Math.sin(a), w.isFront ? 0.15 : 0.2, Math.min(0.85, lvl * 0.85));
      } else this.marks.lift(i);

      const K = this.carry[i];
      for (let n = emitCount(fx.smoke, dt, K.smoke); n > 0; n--) {
        const r = this.rand.bind(this);
        this.smoke.spawn(cx + (r() - 0.5) * 0.3, 0.2, cz + (r() - 0.5) * 0.3,
          this.vel.x * 0.25 + (r() - 0.5) * 1.6, 0.5 + r() * 0.7, this.vel.z * 0.25 + (r() - 0.5) * 1.6,
          { life: 1.4 + r() * 1.6, size0: 0.4 + r() * 0.3, size1: 2.4 + r() * 3, alpha: 0.12 + r() * 0.08, drag: 1.4, gravity: 0, r: 0.8, g: 0.81, b: 0.84 });
      }
      for (let n = emitCount(fx.dust, dt, K.dust); n > 0; n--) {
        const r = this.rand.bind(this), gravel = fx.dustKind === 3;
        const tone = gravel ? [0.62, 0.55, 0.43] : [0.42, 0.4, 0.28];
        this.smoke.spawn(cx - hx * 0.4 + (r() - 0.5) * 0.4, 0.15, cz - hz * 0.4 + (r() - 0.5) * 0.4,
          this.vel.x * 0.35 + (r() - 0.5) * 2, 0.8 + r() * (gravel ? 2.2 : 1.2), this.vel.z * 0.35 + (r() - 0.5) * 2,
          { life: (gravel ? 1.6 : 1.0) + r() * 0.8, size0: 0.35, size1: gravel ? 2.6 : 1.6, alpha: gravel ? 0.42 : 0.28, drag: 1.8, gravity: 0, r: tone[0], g: tone[1], b: tone[2] });
      }
      for (let n = emitCount(fx.sparks, dt, K.sparks); n > 0; n--) {
        // From the skid blocks under the floor, on the centreline towards this axle.
        const r = this.rand.bind(this);
        const o = bodyToWorld(s, w.bx * 0.55 + (r() - 0.5) * 0.6, (r() - 0.5) * 0.3, 0.03, this.tmp);
        this.sparks.spawn(o.x, o.y, o.z,
          this.vel.x * (0.45 + r() * 0.25) + (r() - 0.5) * 5, 0.6 + r() * 3.2, this.vel.z * (0.45 + r() * 0.25) + (r() - 0.5) * 5,
          { life: 0.2 + r() * 0.35, size0: 0.06, size1: 0.03, alpha: 1, drag: 0.6, gravity: 9.81, r: 1.8, g: 0.32, b: 0.04, r0: 4.5, g0: 2.3, b0: 0.7 });
      }
    }
    this.smoke.update(dt, this.wind);
    this.sparks.update(dt, this.wind);
  }
}
