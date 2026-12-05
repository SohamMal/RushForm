import * as THREE from 'three';

/**
 * Geometry builders for the code-authored car (see docs/CAR_MODEL.md).
 * Car-local axes: +X forward, +Y up, +Z right. Units: metres.
 */

/** Monotone cubic (Fritsch–Carlson) interpolation of y(x); xs strictly increasing or decreasing. */
export function monotoneCubic(xs: number[], ys: number[]): (x: number) => number {
  const n = xs.length;
  if (n === 1) return () => ys[0];
  const dir = xs[n - 1] > xs[0] ? 1 : -1;
  const X = xs.map((v) => v * dir);
  const d: number[] = [], m: number[] = new Array<number>(n);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (X[i + 1] - X[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return (xRaw: number) => {
    const x = xRaw * dir;
    if (x <= X[0]) return ys[0];
    if (x >= X[n - 1]) return ys[n - 1];
    let i = 0;
    while (i < n - 2 && x > X[i + 1]) i++;
    const h = X[i + 1] - X[i], t = (x - X[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/**
 * Key cross-section of a lofted body. The section is a "tapered superellipse": vertical extent
 * yb..yt, half-width wm at mid-height narrowing to wt at the top and wb at the bottom.
 * e is the superellipse exponent (2 = ellipse, larger = boxier). cz offsets the centre sideways.
 */
export interface Section { x: number; yb: number; yt: number; wm: number; wt: number; wb: number; e?: number; cz?: number }

export interface LoftOptions {
  /** Points around each section. */
  ring?: number;
  /** Stations along the length (resampled smoothly between key sections). */
  stations?: number;
  /** Global u mapping: u = (x - u0) / uLen. Lets several parts share one livery texture. */
  u0?: number; uLen?: number;
  capStart?: boolean; capEnd?: boolean;
}

/** Point on a section at angle a (a = 0 bottom, π/2 right side, π top, 3π/2 left side). */
function sectionPoint(s: Required<Section>, a: number, out: THREE.Vector3, x: number): THREE.Vector3 {
  const sn = -Math.cos(a); // -1 bottom, +1 top
  const cs = Math.sin(a);  // +1 right (+Z), -1 left
  const p = 2 / s.e;
  const cy = (s.yt + s.yb) / 2, hh = (s.yt - s.yb) / 2;
  const yN = Math.sign(sn) * Math.abs(sn) ** p;
  const w = yN >= 0 ? s.wm + (s.wt - s.wm) * yN * yN : s.wm + (s.wb - s.wm) * yN * yN;
  const z = s.cz + w * Math.sign(cs) * Math.abs(cs) ** p;
  return out.set(x, cy + hh * yN, z);
}

/** Smooth loft through key sections, with UVs (u along length, v around the ring: 0 bottom, .25 right, .5 top, .75 left). */
export function loft(keys: Section[], opt: LoftOptions = {}): THREE.BufferGeometry {
  const ring = opt.ring ?? 64, stations = opt.stations ?? 90;
  const xs = keys.map((k) => k.x);
  const f = (sel: (k: Section) => number) => monotoneCubic(xs, keys.map(sel));
  const fyb = f((k) => k.yb), fyt = f((k) => k.yt), fwm = f((k) => k.wm), fwt = f((k) => k.wt), fwb = f((k) => k.wb);
  const fe = f((k) => k.e ?? 3), fcz = f((k) => k.cz ?? 0);
  const x0 = xs[0], x1 = xs[xs.length - 1];
  const u0 = opt.u0 ?? Math.min(x0, x1), uLen = opt.uLen ?? Math.abs(x1 - x0);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i <= stations; i++) {
    // Cosine spacing packs stations near the ends, where curvature is highest.
    const t = (1 - Math.cos((i / stations) * Math.PI)) / 2;
    const x = x0 + (x1 - x0) * t;
    const s: Required<Section> = { x, yb: fyb(x), yt: fyt(x), wm: fwm(x), wt: fwt(x), wb: fwb(x), e: fe(x), cz: fcz(x) };
    for (let k = 0; k <= ring; k++) {
      sectionPoint(s, (k / ring) * Math.PI * 2, v, x);
      pos.push(v.x, v.y, v.z);
      uv.push((x - u0) / uLen, k / ring);
    }
  }
  const W = ring + 1;
  const forward = x1 > x0;
  for (let i = 0; i < stations; i++) {
    for (let k = 0; k < ring; k++) {
      const a = i * W + k, b = a + 1, c = a + W, d = c + 1;
      // Ring runs bottom → right → top → left; with x increasing this winding faces outward.
      if (forward) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
  }
  const cap = (station: number, flip: boolean) => {
    const base = station * W;
    let cx = 0, cy = 0, czs = 0;
    for (let k = 0; k < ring; k++) { cx += pos[(base + k) * 3]; cy += pos[(base + k) * 3 + 1]; czs += pos[(base + k) * 3 + 2]; }
    const centre = pos.length / 3;
    pos.push(cx / ring, cy / ring, czs / ring); uv.push(uv[base * 2], 0.5);
    for (let k = 0; k < ring; k++) { if (flip) idx.push(centre, base + k + 1, base + k); else idx.push(centre, base + k, base + k + 1); }
  };
  if (opt.capStart !== false) cap(0, !forward);
  if (opt.capEnd !== false) cap(stations, forward);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Spanwise key of a swept wing element. p is the leading-edge point. */
export interface WingKey { p: [number, number, number]; chord: number; aoa: number; thick?: number; camber?: number }

/**
 * Sweep an inverted (downforce) airfoil along a smooth spanwise path. aoa (rad) raises the
 * trailing edge. The section plane follows the path, so tips can roll down into endplates.
 */
export function wing(keys: WingKey[], opt: { span?: number; chordPts?: number } = {}): THREE.BufferGeometry {
  const spanN = opt.span ?? 80, cn = opt.chordPts ?? 18;
  const curve = new THREE.CatmullRomCurve3(keys.map((k) => new THREE.Vector3(...k.p)), false, 'centripetal');
  const ts = keys.map((_, i) => i / (keys.length - 1));
  const fc = monotoneCubic(ts, keys.map((k) => k.chord));
  const fa = monotoneCubic(ts, keys.map((k) => k.aoa));
  const ft = monotoneCubic(ts, keys.map((k) => k.thick ?? 0.1));
  const fk = monotoneCubic(ts, keys.map((k) => k.camber ?? 0.05));
  // Airfoil loop: upper surface TE→LE, then lower LE→TE (c in 0..1 from LE).
  const loop: [number, number][] = [];
  for (let i = cn; i >= 0; i--) loop.push([(1 - Math.cos((i / cn) * Math.PI)) / 2, 1]);
  for (let i = 1; i <= cn; i++) loop.push([(1 - Math.cos((i / cn) * Math.PI)) / 2, -1]);
  const L = loop.length;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const P = new THREE.Vector3(), T = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
  const back = new THREE.Vector3(-1, 0, 0);
  for (let j = 0; j <= spanN; j++) {
    const u = j / spanN;
    curve.getPointAt(u, P);
    curve.getTangentAt(u, T);
    const t = curve.getUtoTmapping(u, 0);
    const chord = fc(t), aoa = fa(t), th = ft(t), cam = fk(t);
    // Chord direction: rearward, projected perpendicular to the span, then rotated to raise the TE.
    C.copy(back).addScaledVector(T, -back.dot(T)).normalize();
    N.crossVectors(C, T).normalize(); // thickness direction (up on a horizontal wing)
    const ca = Math.cos(aoa), sa = Math.sin(aoa);
    const cx = C.x * ca + N.x * sa, cy = C.y * ca + N.y * sa, cz = C.z * ca + N.z * sa;
    const nx = N.x * ca - C.x * sa, ny = N.y * ca - C.y * sa, nz = N.z * ca - C.z * sa;
    for (let i = 0; i < L; i++) {
      const [c, side] = loop[i];
      const yt = 5 * th * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4);
      const yc = -cam * 4 * c * (1 - c); // camber downward (inverted wing)
      const along = c * chord, off = (yc + side * yt) * chord;
      pos.push(P.x + cx * along + nx * off, P.y + cy * along + ny * off, P.z + cz * along + nz * off);
      uv.push(i / (L - 1), u);
    }
  }
  for (let j = 0; j < spanN; j++) {
    for (let i = 0; i < L - 1; i++) {
      const a = j * L + i, b = a + 1, c = a + L, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  // Tip caps (fan from first loop point).
  for (const [j, flip] of [[0, false], [spanN, true]] as const) {
    const base = j * L;
    for (let i = 1; i < L - 2; i++) { if (flip) idx.push(base, base + i, base + i + 1); else idx.push(base, base + i + 1, base + i); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Mirror a geometry across the car's centre plane (z → −z), fixing winding. */
export function mirrorZ(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const m = g.clone();
  m.scale(1, 1, -1);
  const index = m.getIndex();
  if (index) {
    const a = index.array as Uint16Array | Uint32Array;
    for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; }
    index.needsUpdate = true;
  }
  // Mirror the ring coordinate too (v → 1 − v), so a mirrored left-side part samples the
  // left-side region of a livery texture exactly as a natively built left loft would.
  const uv = m.getAttribute('uv');
  if (uv) { for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); uv.needsUpdate = true; }
  m.computeVertexNormals();
  return m;
}

/** Thin plate from a 2D outline in the x-y plane, extruded across z (thickness), with soft bevel. */
export function plate(outline: [number, number][], thickness: number, bevel = 0.004): THREE.BufferGeometry {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-4, thickness - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 12 });
  g.translate(0, 0, -thickness / 2 + bevel);
  return g;
}

/** Horizontal plate from a plan outline in the x-z plane (outline given as [x, z]), thickness along y. */
export function floorPlate(outline: [number, number][], y: number, thickness: number, bevel = 0.006): THREE.BufferGeometry {
  const s = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-4, thickness - 2 * bevel), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 16 });
  g.rotateX(-Math.PI / 2); // shape y → −z, extrude z → +y
  g.translate(0, y + bevel, 0);
  return g;
}

/** Streamlined strut between two points (elliptical section, flattened along `flat`). */
export function strut(a: THREE.Vector3, b: THREE.Vector3, r: number, aspect = 2.2): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, 12, 1);
  g.scale(aspect, 1, 1); // flatten: wide in local x (will face the airflow after orientation)
  const dir = b.clone().sub(a).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  // Re-orient so the long axis of the ellipse lies along car X as much as possible.
  const lx = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  const want = new THREE.Vector3(1, 0, 0).addScaledVector(dir, -dir.x);
  if (want.lengthSq() > 1e-6) {
    want.normalize();
    const ang = Math.atan2(new THREE.Vector3().crossVectors(lx, want).dot(dir), lx.dot(want));
    q.premultiply(new THREE.Quaternion().setFromAxisAngle(dir, ang));
  }
  g.applyQuaternion(q);
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

/** Lathe profile [radius, axial] revolved around the Z axis (the wheel axle). */
export function latheZ(profile: [number, number][], segs = 64): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segs);
  g.rotateX(Math.PI / 2);
  return g;
}
