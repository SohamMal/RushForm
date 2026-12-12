import * as THREE from 'three';

/**
 * The driver's gloved hands and suit sleeves (original design, built in code). Each glove is one
 * seamless surface: tapered capsules (fingers, thumb, palm, cuff) blended as a distance field and
 * meshed with surface nets, then coloured by region.
 *
 * Glove space is the grip's: origin on the grip axis, +Y up the grip, +X away from the driver,
 * `side` +1 is the right hand (outwards is +Z), -1 the left.
 */
type V3 = THREE.Vector3;
interface Bone { a: V3; b: V3; ra: number; rb: number }

const CELL = 0.003;
const BLEND = 0.0045;
/** Where the sleeve meets the glove, right hand (mirror z for the left). */
export const CUFF = new THREE.Vector3(-0.108, -0.062, 0.062);

function bones(side: number): Bone[] {
  const out: Bone[] = [];
  const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z * side);
  const chain = (pts: V3[], radii: number[]) => {
    for (let i = 1; i < pts.length; i++) out.push({ a: pts[i - 1], b: pts[i], ra: radii[i - 1], rb: radii[i] });
  };
  /** A point around the grip: 0 deg outwards, 90 away from the driver, -90 towards them. */
  const around = (deg: number, r: number, y: number) => {
    const t = (deg * Math.PI) / 180;
    return P(r * Math.sin(t), y, r * Math.cos(t));
  };
  const wrist = P(-0.072, -0.038, 0.042);
  const rows = [{ y: 0.031, r: 0.0100, end: 205 }, { y: 0.011, r: 0.0104, end: 215 }, { y: -0.009, r: 0.0100, end: 208 }, { y: -0.028, r: 0.0088, end: 190 }];
  for (const f of rows) {
    const knuckle = around(-12, 0.037, f.y);
    chain([wrist, knuckle], [0.022, f.r * 1.45]);
    chain(
      [knuckle, around(35, 0.033, f.y), around(85, 0.031, f.y - 0.001), around(140, 0.0295, f.y - 0.002), around(f.end, 0.028, f.y - 0.003)],
      [f.r * 1.3, f.r, f.r * 1.04, f.r * 0.92, f.r * 0.86],
    );
  }
  // Thumb: from the heel of the hand, up over the face of the wheel.
  chain([wrist, P(-0.047, 0.004, 0.016), P(-0.031, 0.031, -0.006), P(-0.027, 0.036, -0.034)], [0.022, 0.0148, 0.0115, 0.0095]);
  chain([wrist, CUFF.clone().multiply(new THREE.Vector3(1, 1, side))], [0.027, 0.033]);
  return out;
}

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
function boneDistance(p: V3, bone: Bone): number {
  const ab = tmpA.subVectors(bone.b, bone.a), ap = tmpB.subVectors(p, bone.a);
  const t = Math.max(0, Math.min(1, ap.dot(ab) / ab.lengthSq()));
  return ap.addScaledVector(ab, -t).length() - (bone.ra + (bone.rb - bone.ra) * t);
}

function field(p: V3, list: readonly Bone[]): number {
  let d = 1;
  for (const b of list) {
    const e = boneDistance(p, b);
    const h = Math.max(0, BLEND - Math.abs(d - e)) / BLEND;
    d = Math.min(d, e) - (h * h * BLEND) / 4;
  }
  return d;
}

/** Surface nets over the field: one vertex per cell the surface crosses, one quad per crossed edge. */
function meshField(list: readonly Bone[], colourAt: (p: V3, out: THREE.Color) => void): THREE.BufferGeometry {
  const box = new THREE.Box3();
  for (const b of list) for (const [c, r] of [[b.a, b.ra], [b.b, b.rb]] as const) {
    box.expandByPoint(tmpA.copy(c).addScalar(r + 2 * CELL));
    box.expandByPoint(tmpA.copy(c).addScalar(-r - 2 * CELL));
  }
  const size = box.getSize(new THREE.Vector3());
  const n = [size.x, size.y, size.z].map((s) => Math.ceil(s / CELL) + 1);
  const [nx, ny, nz] = n;
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const values = new Float32Array(nx * ny * nz);
  const p = new THREE.Vector3();
  const point = (i: number, j: number, k: number) => p.set(box.min.x + i * CELL, box.min.y + j * CELL, box.min.z + k * CELL);
  // Sample in blocks: a block whose centre is further from the surface than its own radius (with a
  // margin for the blend) cannot cross it, so it is filled with that one value.
  const B = 5, reach = CELL * (B - 1) * 0.87 + BLEND;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const mid = field(point(i + (B - 1) / 2, j + (B - 1) / 2, k + (B - 1) / 2), list);
    const empty = Math.abs(mid) > reach;
    for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) {
      values[at(a, b, c)] = empty ? mid : field(point(a, b, c), list);
    }
  }

  const positions: number[] = [], normals: number[] = [], colours: number[] = [], index: number[] = [];
  const vertex = new Int32Array(nx * ny * nz).fill(-1);
  const colour = new THREE.Color(), normal = new THREE.Vector3(), sum = new THREE.Vector3();
  const corner = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1]; // bit 0 x, 1 y, 2 z
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const first = values[at(i, j, k)];
    let mixed = false;
    for (let c = 1; c < 8; c++) if (values[at(i, j, k) + corner[c]] < 0 !== first < 0) { mixed = true; break; }
    if (!mixed) continue;
    let crossings = 0;
    sum.set(0, 0, 0);
    for (let axis = 0; axis < 3; axis++) for (let e = 0; e < 4; e++) {
      const lo = (e & 1 ? 1 << ((axis + 1) % 3) : 0) | (e >> 1 ? 1 << ((axis + 2) % 3) : 0);
      const v0 = values[at(i, j, k) + corner[lo]], v1 = values[at(i, j, k) + corner[lo | (1 << axis)]];
      if (v0 < 0 === v1 < 0) continue;
      const t = [lo & 1, (lo >> 1) & 1, (lo >> 2) & 1];
      t[axis] = v0 / (v0 - v1);
      sum.x += t[0]; sum.y += t[1]; sum.z += t[2];
      crossings++;
    }
    point(i, j, k).addScaledVector(sum, CELL / crossings);
    // Surface normal: the field's gradient across this cell.
    normal.set(0, 0, 0);
    for (let c = 0; c < 8; c++) {
      const v = values[at(i, j, k) + corner[c]];
      normal.x += c & 1 ? v : -v; normal.y += c & 2 ? v : -v; normal.z += c & 4 ? v : -v;
    }
    normal.normalize();
    const x = p.x, y = p.y, z = p.z;
    colourAt(p, colour);
    vertex[at(i, j, k)] = positions.length / 3;
    positions.push(x, y, z);
    normals.push(normal.x, normal.y, normal.z);
    colours.push(colour.r, colour.g, colour.b);
  }

  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
  const triangle = (a: number, b: number, c: number) => {
    va.fromArray(positions, a * 3);
    vb.fromArray(positions, b * 3).sub(va);
    vc.fromArray(positions, c * 3).sub(va);
    const outward = vb.cross(vc).dot(va.fromArray(normals, a * 3)) >= 0;
    index.push(a, outward ? b : c, outward ? c : b);
  };
  const step = [1, nx, nx * ny];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const here = at(i, j, k);
    for (let axis = 0; axis < 3; axis++) {
      if (values[here] < 0 === values[here + step[axis]] < 0) continue;
      const u = step[(axis + 1) % 3], v = step[(axis + 2) % 3];
      const quad = [vertex[here - u - v], vertex[here - v], vertex[here], vertex[here - u]];
      if (quad.some((x) => x < 0)) continue;
      triangle(quad[0], quad[1], quad[2]);
      triangle(quad[0], quad[2], quad[3]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geo.setIndex(index);
  return geo;
}

const WHITE = new THREE.Color(0xdfe2e6), GRIP = new THREE.Color(0x24262b), SEAM = new THREE.Color(0x6d737d);

export function gloveMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 });
}

export function gloveGeometry(side: number, accent: THREE.Color): THREE.BufferGeometry {
  const cuff = CUFF.clone().multiply(new THREE.Vector3(1, 1, side));
  const wrist = new THREE.Vector3(-0.072, -0.038, 0.042 * side);
  const arm = tmpB.clone().subVectors(cuff, wrist).normalize();
  const rel = new THREE.Vector3();
  return meshField(bones(side), (p, out) => {
    const r = Math.hypot(p.x, p.z); // distance from the grip axis
    const along = rel.subVectors(p, wrist).dot(arm);
    out.copy(WHITE);
    if (r < 0.029) out.copy(GRIP); // suede palm and finger pads
    // Gaps between the fingers, on the front and inner side.
    else if (p.y > -0.03 && p.y < 0.035 && p.x > -0.008 && Math.abs(((p.y + 0.039) % 0.02) - 0.01) > 0.0088) out.copy(SEAM);
    if (p.z * side > 0.026 && p.x > -0.028 && p.x < 0.006) out.copy(accent); // knuckle guard
    if (along > 0.012 && along < 0.026) out.copy(accent); // wrist strap
    else if (along >= 0.026) out.copy(GRIP);
  });
}

/** Forearm of unit length along +Y (elbow at 0): tapering, with creases near both ends and a stripe. */
export function sleeveGeometry(suit: THREE.Color, accent: THREE.Color): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [];
  const rows = 48;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const crease = Math.sin(t * 70) * 0.0022 * (Math.max(0, 1 - t * 2.6) + Math.max(0, (t - 0.68) * 2.6));
    profile.push(new THREE.Vector2(0.052 - 0.019 * t + crease + 0.006 * Math.sin(Math.PI * Math.min(1, t * 1.4)), t));
  }
  const geo = new THREE.LatheGeometry(profile, 24);
  const pos = geo.getAttribute('position');
  const colours = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i);
    const c = t > 0.93 || (t > 0.55 && t < 0.62) ? accent : suit;
    colours.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geo.computeVertexNormals();
  return geo;
}
