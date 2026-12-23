import * as THREE from 'three';
import { loft, type Section } from './car/geom';
import type { Race } from '../sim/race/race';

/**
 * The race-control safety car (original design, authored in code): a long-bonnet GT coupe in silver
 * with a lime race-control livery, roof light bar, rear wing and open wheel arches.
 * Local axes: +X forward, +Y up, +Z right. Origin on the ground at the middle of the car.
 */
const AXLES = [-1.4, 1.36], WHEEL_Y = 0.36, WHEEL_R = 0.36, WHEEL_Z = 0.86, ARCH_R = 0.43;
const SILVER = '#d5d9de', LIME = '#d4ed00', INK = '#11131a';

const S = (x: number, yb: number, yt: number, wm: number, wt: number, wb: number, e = 3): Section => ({ x, yb, yt, wm, wt, wb, e });
const BODY: Section[] = [
  S(-2.32, 0.42, 0.82, 0.72, 0.66, 0.6, 4),
  S(-2.15, 0.28, 0.93, 0.92, 0.8, 0.78, 4),
  S(-1.4, 0.2, 0.96, 1.0, 0.8, 0.86, 4),
  S(-0.7, 0.19, 0.9, 0.93, 0.8, 0.84, 4),
  S(0.2, 0.19, 0.88, 0.92, 0.8, 0.84, 4),
  S(0.8, 0.2, 0.86, 0.95, 0.74, 0.85, 3.5),
  S(1.45, 0.2, 0.79, 0.97, 0.66, 0.86, 3.5),
  S(2.05, 0.23, 0.68, 0.9, 0.6, 0.8, 3.5),
  S(2.33, 0.3, 0.56, 0.74, 0.5, 0.64, 3.5),
];
const CABIN: Section[] = [
  S(-1.6, 0.86, 0.93, 0.62, 0.56, 0.66),
  S(-1.05, 0.84, 1.17, 0.72, 0.52, 0.8),
  S(-0.5, 0.84, 1.3, 0.75, 0.55, 0.84),
  S(0.0, 0.84, 1.29, 0.75, 0.55, 0.84),
  S(0.55, 0.83, 1.08, 0.74, 0.55, 0.83),
  S(0.95, 0.81, 0.87, 0.68, 0.6, 0.76),
];

/** Paint and lettering. u runs along the body, v round it: 0 underside, .25 right, .5 top, .75 left. */
function liveryTexture(): THREE.CanvasTexture {
  const W = 1024, H = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error('2D canvas unavailable');
  const X = (x: number) => ((x + 2.32) / 4.65) * W, Y = (v: number) => (1 - v) * H;
  c.fillStyle = SILVER; c.fillRect(0, 0, W, H);
  c.fillStyle = INK; // sills and underside
  c.fillRect(0, Y(0.13), W, H - Y(0.13)); c.fillRect(0, 0, W, Y(0.87));
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const side of [1, -1]) {
    c.save();
    c.translate(X(-0.02), Y(side > 0 ? 0.235 : 0.765));
    if (side < 0) c.rotate(Math.PI);
    // Lime speed stripe with chevrons behind the lettering.
    c.fillStyle = LIME; c.fillRect(-330, 22, 660, 15);
    for (let i = 0; i < 5; i++) {
      c.fillStyle = i % 2 ? INK : LIME;
      c.beginPath();
      const x = -215 + i * 26;
      c.moveTo(x, 20); c.lineTo(x + 18, 20); c.lineTo(x + 46, -40); c.lineTo(x + 28, -40);
      c.fill();
    }
    c.fillStyle = INK;
    c.font = 'italic 900 50px system-ui, sans-serif';
    c.fillText('SAFETY CAR', 40, -22);
    c.font = 'italic 900 22px system-ui, sans-serif';
    c.fillText('RUSHFORM RACE CONTROL', 40, 7);
    c.restore();
  }
  // Bonnet: reads from the front.
  c.save();
  c.translate(X(1.45), Y(0.5));
  c.rotate(-Math.PI / 2);
  c.fillStyle = LIME; c.fillRect(-160, 38, 320, 12);
  c.fillStyle = INK;
  c.font = 'italic 900 50px system-ui, sans-serif';
  c.fillText('SAFETY CAR', 0, 0);
  c.font = 'italic 900 24px system-ui, sans-serif';
  c.fillText('RUSHFORM', 0, -42);
  c.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Push body vertices out of the wheel wells, which leaves a clean round arch over each wheel. */
function cutArches(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(p.getZ(i)) < 0.5) continue;
    for (const ax of AXLES) {
      const dx = p.getX(i) - ax, dy = p.getY(i) - WHEEL_Y;
      if (Math.hypot(dx, dy) < ARCH_R && Math.abs(dx) < ARCH_R) p.setY(i, WHEEL_Y + Math.sqrt(ARCH_R * ARCH_R - dx * dx));
    }
  }
  geo.computeVertexNormals();
  return geo;
}

export class SafetyCar {
  readonly root = new THREE.Group();
  private readonly lamps = [new THREE.MeshBasicMaterial({ toneMapped: false }), new THREE.MeshBasicMaterial({ toneMapped: false })];
  private readonly wheels: THREE.Group[] = [];

  constructor() {
    this.root.name = 'Race control car';
    const paint = new THREE.MeshPhysicalMaterial({ map: liveryTexture(), metalness: 0.25, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 });
    const solid = new THREE.MeshPhysicalMaterial({ color: SILVER, metalness: 0.25, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x101820, roughness: 0.06, metalness: 0.4, clearcoat: 1 });
    const black = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.55 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.9 });
    const rim = new THREE.MeshStandardMaterial({ color: 0x8d949e, roughness: 0.3, metalness: 0.8 });
    const lime = new THREE.MeshStandardMaterial({ color: LIME, roughness: 0.4 });
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = this.root) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const box = (l: number, h: number, w: number, mat: THREE.Material, x: number, y: number, z = 0) => add(new THREE.BoxGeometry(l, h, w), mat, x, y, z);

    add(cutArches(loft(BODY, { ring: 96, stations: 150, u0: -2.32, uLen: 4.65 })), paint);
    add(loft(CABIN, { ring: 56, stations: 60 }), glass);
    // Painted roof panel and pillars over the glass.
    add(loft([S(-0.78, 1.21, 1.27, 0.5, 0.45, 0.52), S(-0.45, 1.25, 1.315, 0.57, 0.52, 0.6), S(0.02, 1.24, 1.305, 0.57, 0.52, 0.6), S(0.2, 1.2, 1.25, 0.5, 0.45, 0.52)], { ring: 32, stations: 24 }), black);

    for (const side of [-1, 1]) {
      // Wheel wells, arch trims, side skirts, mirrors, lights and bonnet vents.
      for (const ax of AXLES) {
        box(0.82, 0.5, 0.1, black, ax, 0.4, side * 0.62);
        const trim = add(new THREE.TorusGeometry(ARCH_R + 0.005, 0.022, 8, 32, Math.PI), black, ax, WHEEL_Y, side * 0.975);
        trim.scale.z = 1.6;
      }
      box(1.85, 0.09, 0.08, black, -0.02, 0.22, side * 0.92);
      box(0.1, 0.04, 0.2, black, 0.62, 0.93, side * 0.86);
      add(new THREE.SphereGeometry(1, 16, 10), solid, 0.64, 0.98, side * 1.02).scale.set(0.11, 0.07, 0.13);
      const head = add(new THREE.SphereGeometry(1, 16, 8), new THREE.MeshStandardMaterial({ color: 0xdfe9f5, emissive: 0x9db8d8, emissiveIntensity: 0.7, roughness: 0.1 }), 2.13, 0.62, side * 0.6);
      head.scale.set(0.16, 0.055, 0.16);
      head.rotation.y = side * 0.5;
      box(0.05, 0.07, 0.42, new THREE.MeshStandardMaterial({ color: 0x8a0f12, emissive: 0xff2424, emissiveIntensity: 0.8 }), -2.3, 0.74, side * 0.45);
      box(0.3, 0.02, 0.14, black, 0.98, 0.868, side * 0.36).rotation.z = -0.08;
      const pipe = add(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 16), rim, -2.3, 0.4, side * 0.42);
      pipe.rotation.z = Math.PI / 2;
      // Rear wing: end plates and pylons.
      box(0.36, 0.14, 0.03, black, -2.08, 1.17, side * 0.9);
      box(0.1, 0.24, 0.05, black, -2.0, 1.02, side * 0.45);
    }
    box(0.3, 0.035, 1.8, black, -2.1, 1.15);
    box(0.06, 0.02, 1.8, lime, -2.25, 1.175);
    // Nose: grille with vertical slats, splitter, rear diffuser and number plate.
    box(0.06, 0.2, 0.86, black, 2.31, 0.42);
    for (let i = -6; i <= 6; i++) box(0.02, 0.18, 0.018, rim, 2.345, 0.42, i * 0.065);
    box(0.34, 0.04, 1.5, black, 2.18, 0.22);
    box(0.34, 0.14, 1.4, black, -2.18, 0.3);

    // Roof light bar: two amber banks either side of a centre lamp.
    box(0.26, 0.05, 1.22, black, -0.25, 1.36);
    for (const [i, z] of [-0.36, 0.36].entries()) {
      box(0.2, 0.09, 0.46, black, -0.25, 1.42, z);
      for (let k = -2; k <= 2; k++) for (const x of [-0.355, -0.145]) box(0.02, 0.055, 0.065, this.lamps[i], x, 1.42, z + k * 0.085);
    }
    box(0.16, 0.08, 0.2, lime, -0.25, 1.42);

    // Wheels: tyre, rim, five twin spokes and a lime brake caliper.
    for (const x of AXLES) for (const side of [-1, 1]) {
      const wheel = new THREE.Group();
      wheel.position.set(x, WHEEL_Y, side * WHEEL_Z);
      this.root.add(wheel);
      this.wheels.push(wheel);
      const profile = [[0.245, -0.13], [0.33, -0.135], [0.355, -0.1], [WHEEL_R, 0], [0.355, 0.1], [0.33, 0.135], [0.245, 0.13]].map(([r, y]) => new THREE.Vector2(r, y));
      add(new THREE.LatheGeometry(profile, 36), rubber, 0, 0, 0, wheel).rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.245, 0.245, 0.2, 32, 1, true), rim, 0, 0, 0, wheel).rotation.x = Math.PI / 2;
      add(new THREE.CircleGeometry(0.245, 32), black, 0, 0, side * 0.04, wheel).rotation.y = side > 0 ? 0 : Math.PI;
      add(new THREE.TorusGeometry(0.245, 0.014, 8, 36), rim, 0, 0, side * 0.115, wheel);
      for (let k = 0; k < 10; k++) {
        const a = (Math.floor(k / 2) / 5) * Math.PI * 2 + (k % 2 ? 0.13 : -0.13);
        const spoke = add(new THREE.BoxGeometry(0.21, 0.028, 0.03), rim, Math.cos(a) * 0.13, Math.sin(a) * 0.13, side * 0.1, wheel);
        spoke.rotation.z = a;
      }
      add(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 16), rim, 0, 0, side * 0.115, wheel).rotation.x = Math.PI / 2;
      box(0.11, 0.18, 0.05, lime, x - 0.15, WHEEL_Y + 0.05, side * (WHEEL_Z + 0.055));
    }
    this.root.visible = false;
  }

  update(r: Race | null) {
    this.root.visible = !!r && !r.control.paceCarInGarage && (r.control.flag === 'safety' || r.control.flag === 'restart');
    if (!r || !this.root.visible) return;
    const p = r.player.sim.track.poseAt(r.control.paceDistance, r.control.paceLateral);
    this.root.position.set(p.x, 0, -p.y);
    this.root.rotation.y = p.heading;
    const roll = -r.control.paceDistance / WHEEL_R;
    for (const w of this.wheels) w.rotation.z = roll % (Math.PI * 2);
    const blink = Math.floor(r.time * 5) % 2;
    this.lamps.forEach((m, i) => m.color.setHex(i === blink ? 0xffb000 : 0x4a2600));
  }
}
