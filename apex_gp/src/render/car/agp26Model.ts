import * as THREE from 'three';
import type { VehicleParams } from '../../sim/vehicle/params';
import { floorPlate, latheZ, loft, mirrorZ, monotoneCubic, plate, strut, wing, type Section, type WingKey } from './geom';
import { CAR_LEN, CAR_X0, type CarMaterials } from './materials';

/**
 * AGP-26: an original 2022-era-regulation single-seater, authored in code.
 *
 * Proportions follow public 2022 F1 technical-regulation envelopes (3.6 m wheelbase, 2.0 m width,
 * 18-inch wheels, halo, ground-effect floor, wheel covers, front-wheel winglets). The shapes are
 * this project's own design: no real car's surfaces were traced or copied. See docs/CAR_MODEL.md.
 *
 * Car-local axes: +X forward, +Y up, +Z right. Origin: CG projected to the ground.
 */
export interface CarModel {
  /** Sprung body (y measured from the ground). */
  body: THREE.Group;
  /** Per wheel (FL, FR, RL, RR): parts that spin, and parts that only steer (ducts, winglets). */
  wheels: { spin: THREE.Group; fixed: THREE.Group }[];
  triangles: number;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Centre of the driver's helmet (car-local x forward from the CG, y up from the ground; m). */
export function helmetCentre(p: VehicleParams): { x: number; y: number } {
  return { x: p.wheelbase * (1 - p.weightFront) - 1.72, y: 0.765 };
}

/** Exhaust outlet (car-local x from the CG, y from the ground; m): the tail pipe under the rear wing. */
export function exhaustOutlet(p: VehicleParams): { x: number; y: number } {
  return { x: -p.wheelbase * p.weightFront - 0.58, y: 0.45 };
}

/** Driver's eye point for the cockpit camera: inside the helmet, just behind the visor. */
export function driverEye(p: VehicleParams): { x: number; y: number } {
  const h = helmetCentre(p);
  return { x: h.x + 0.03, y: h.y + 0.065 };
}

export function buildAgp26(p: VehicleParams, m: CarMaterials): CarModel {
  const F = p.wheelbase * (1 - p.weightFront); // front axle x
  const R = -p.wheelbase * p.weightFront;      // rear axle x
  const body = new THREE.Group();
  body.name = 'agp26_body';
  const add = (g: THREE.BufferGeometry, mat: THREE.Material, name: string, cast = true) => {
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = name; mesh.castShadow = cast; mesh.receiveShadow = true;
    body.add(mesh);
    return mesh;
  };
  const both = (g: THREE.BufferGeometry, mat: THREE.Material, name: string) => { add(g, mat, `${name}_R`); add(mirrorZ(g), mat, `${name}_L`); };
  const uv = { u0: CAR_X0, uLen: CAR_LEN };

  // ---------------------------------------------------------------- survival cell, nose, engine cover
  const S = (x: number, yb: number, yt: number, wm: number, wt: number, wb: number, e = 3): Section => ({ x, yb, yt, wm, wt, wb, e });
  add(loft([
    S(F + 1.15, 0.105, 0.2, 0.07, 0.05, 0.06, 2.6),
    S(F + 0.95, 0.11, 0.27, 0.1, 0.075, 0.085, 2.8),
    S(F + 0.6, 0.12, 0.36, 0.135, 0.1, 0.11),
    S(F + 0.2, 0.115, 0.46, 0.17, 0.13, 0.14),
    S(F - 0.3, 0.1, 0.58, 0.24, 0.17, 0.19),
    S(F - 0.8, 0.08, 0.66, 0.33, 0.23, 0.25),
    S(F - 1.1, 0.07, 0.665, 0.37, 0.25, 0.27),
    S(F - 1.25, 0.07, 0.57, 0.4, 0.27, 0.28),
    S(F - 1.8, 0.07, 0.56, 0.42, 0.28, 0.28),
    S(F - 2.1, 0.07, 0.74, 0.4, 0.22, 0.28),
    S(F - 2.5, 0.08, 0.77, 0.34, 0.16, 0.25),
    S(F - 3.0, 0.09, 0.67, 0.27, 0.12, 0.21),
    S(R, 0.11, 0.54, 0.19, 0.09, 0.15),
    S(R - 0.35, 0.15, 0.44, 0.12, 0.06, 0.1),
    S(R - 0.55, 0.2, 0.38, 0.07, 0.045, 0.06, 2.6),
  ], { ...uv, ring: 72, stations: 110 }), m.body, 'chassis');

  // Airbox / roll hoop above the driver, blending into the engine cover.
  add(loft([
    S(0.12, 0.7, 0.97, 0.11, 0.07, 0.13),
    S(-0.05, 0.68, 0.995, 0.13, 0.08, 0.15),
    S(-0.4, 0.64, 0.92, 0.11, 0.06, 0.15),
    S(-0.9, 0.58, 0.76, 0.07, 0.04, 0.12),
    S(-1.35, 0.5, 0.58, 0.035, 0.02, 0.05),
  ], { ...uv, ring: 48, stations: 60 }), m.body, 'airbox');
  const intake = add(new THREE.SphereGeometry(1, 24, 16), m.black, 'airbox_intake', false);
  intake.scale.set(0.02, 0.1, 0.085); intake.position.set(0.125, 0.85, 0);
  const tcam = add(new THREE.BoxGeometry(0.1, 0.03, 0.09), m.black, 't_cam');
  tcam.position.set(-0.05, 1.005, 0);

  // Cockpit opening: dark floor, a raised rim each side, and the driver's shoulders.
  add(loft([
    { x: F - 1.14, yb: 0.55, yt: 0.645, wm: 0.17, wt: 0.15, wb: 0.15, e: 3 },
    { x: F - 1.25, yb: 0.52, yt: 0.575, wm: 0.23, wt: 0.22, wb: 0.22, e: 4 },
    { x: F - 1.85, yb: 0.52, yt: 0.565, wm: 0.26, wt: 0.25, wb: 0.25, e: 4 },
    { x: F - 2.05, yb: 0.55, yt: 0.7, wm: 0.2, wt: 0.19, wb: 0.19, e: 3 },
  ], { ring: 48, stations: 30 }), m.black, 'cockpit', false);
  both(loft([
    { x: F - 1.05, yb: 0.55, yt: 0.66, wm: 0.035, wt: 0.025, wb: 0.04, cz: 0.2, e: 3 },
    { x: F - 1.35, yb: 0.52, yt: 0.69, wm: 0.055, wt: 0.04, wb: 0.06, cz: 0.28, e: 3 },
    { x: F - 1.8, yb: 0.52, yt: 0.7, wm: 0.06, wt: 0.04, wb: 0.07, cz: 0.3, e: 3 },
    { x: F - 2.1, yb: 0.55, yt: 0.72, wm: 0.05, wt: 0.03, wb: 0.06, cz: 0.24, e: 3 },
  ], { ...uv, ring: 32, stations: 30 }), m.body, 'cockpit_rim');
  add(loft([
    { x: F - 1.66, yb: 0.54, yt: 0.6, wm: 0.1, wt: 0.08, wb: 0.1, e: 2.4 },
    { x: F - 1.76, yb: 0.54, yt: 0.665, wm: 0.22, wt: 0.14, wb: 0.18, e: 2.4 },
    { x: F - 1.9, yb: 0.54, yt: 0.65, wm: 0.2, wt: 0.12, wb: 0.18, e: 2.4 },
  ], { ring: 32, stations: 16 }), m.paint, 'driver_shoulders');
  const helmet = add(new THREE.SphereGeometry(0.125, 32, 24), m.helmet, 'helmet');
  const hc = helmetCentre(p);
  helmet.position.set(hc.x, hc.y, 0);
  const visor = add(new THREE.SphereGeometry(0.128, 32, 12, -1.0, 2.0, 1.15, 0.42), m.visor, 'visor', false);
  visor.position.copy(helmet.position); visor.rotation.y = Math.PI / 2;

  // Halo: titanium hoop with a single front pillar, painted.
  const haloCurve = new THREE.CatmullRomCurve3([
    V(-0.05, 0.66, -0.36), V(0.25, 0.8, -0.36), V(0.6, 0.875, -0.27), V(0.88, 0.895, -0.11), V(0.95, 0.895, 0),
    V(0.88, 0.895, 0.11), V(0.6, 0.875, 0.27), V(0.25, 0.8, 0.36), V(-0.05, 0.66, 0.36),
  ], false, 'centripetal');
  add(new THREE.TubeGeometry(haloCurve, 80, 0.03, 12), m.paint, 'halo');
  add(strut(V(F - 0.84, 0.66, 0), V(0.95, 0.9, 0), 0.028, 1.6), m.paint, 'halo_pillar');

  // ---------------------------------------------------------------- sidepods (undercut, downwash ramp)
  // Letterbox inlet with a deep undercut beneath it; the top stays high and wide, then drops
  // down a downwash ramp and tucks in (coke bottle) ahead of the rear tyres. The inner side
  // sinks into the chassis so the pod top reads as a shoulder, not a separate tube.
  const pod: Section[] = [
    { x: 0.99, yb: 0.36, yt: 0.6, wm: 0.17, wt: 0.17, wb: 0.12, cz: 0.55, e: 6 },
    { x: 0.9, yb: 0.32, yt: 0.625, wm: 0.2, wt: 0.2, wb: 0.13, cz: 0.55, e: 5 },
    { x: 0.6, yb: 0.25, yt: 0.645, wm: 0.24, wt: 0.24, wb: 0.1, cz: 0.54, e: 4.5 },
    { x: 0.2, yb: 0.18, yt: 0.625, wm: 0.26, wt: 0.25, wb: 0.14, cz: 0.52, e: 4 },
    { x: -0.3, yb: 0.12, yt: 0.5, wm: 0.25, wt: 0.21, wb: 0.22, cz: 0.48, e: 3.5 },
    { x: -0.8, yb: 0.1, yt: 0.36, wm: 0.21, wt: 0.15, wb: 0.2, cz: 0.41, e: 3.2 },
    { x: -1.3, yb: 0.1, yt: 0.26, wm: 0.14, wt: 0.1, wb: 0.13, cz: 0.31 },
    { x: -1.7, yb: 0.12, yt: 0.2, wm: 0.07, wt: 0.05, wb: 0.06, cz: 0.22, e: 2.6 },
  ];
  both(loft(pod, { ...uv, ring: 72, stations: 90 }), m.pods, 'sidepod');
  // Recessed mouth: a dark duct set just inside the lip.
  both(loft([
    { x: 0.995, yb: 0.378, yt: 0.585, wm: 0.152, wt: 0.152, wb: 0.105, cz: 0.55, e: 6 },
    { x: 0.9, yb: 0.37, yt: 0.58, wm: 0.15, wt: 0.15, wb: 0.1, cz: 0.54, e: 6 },
  ], { ring: 56, stations: 6 }), m.black, 'sidepod_inlet');
  // Cooling louvres on the downwash ramp, following its slope.
  const podX = pod.map((k) => k.x);
  const podTop = monotoneCubic(podX, pod.map((k) => k.yt)), podCz = monotoneCubic(podX, pod.map((k) => k.cz ?? 0));
  for (let i = 0; i < 6; i++) {
    const x = -0.12 - i * 0.075;
    const slope = Math.atan2(podTop(x + 0.02) - podTop(x - 0.02), 0.04);
    const g = new THREE.BoxGeometry(0.028, 0.012, 0.2);
    g.rotateZ(slope);
    g.translate(x, podTop(x) - 0.002, podCz(x) + 0.02);
    both(g, m.black, 'sidepod_louvre');
  }

  // Mirrors on the sidepod shoulders.
  for (const s of [1, -1]) {
    const housing = add(new THREE.SphereGeometry(1, 24, 12), m.paint, 'mirror');
    housing.scale.set(0.055, 0.045, 0.1); housing.position.set(0.8, 0.77, s * 0.53);
    const glass = add(new THREE.CircleGeometry(1, 24), m.visor, 'mirror_glass', false);
    glass.scale.set(0.085, 0.036, 1); glass.rotation.y = -Math.PI / 2; glass.position.set(0.745, 0.77, s * 0.53);
    add(strut(V(0.8, 0.6, s * 0.5), V(0.8, 0.74, s * 0.53), 0.012, 2.5), m.carbon, 'mirror_stalk');
  }

  // ---------------------------------------------------------------- floor, plank, edge, diffuser
  const half: [number, number][] = [[F - 0.4, 0.22], [F - 0.58, 0.55], [F - 0.78, 0.8], [F - 1.02, 0.93], [R + 0.68, 0.93], [R + 0.46, 0.6], [R - 0.36, 0.56], [R - 0.52, 0.5]];
  const outline: [number, number][] = [...half, ...half.slice().reverse().map(([x, z]) => [x, -z] as [number, number])];
  add(floorPlate(outline, 0.035, 0.022), m.carbonMatte, 'floor');
  const plank = add(new THREE.BoxGeometry(F - 0.6 - (R + 0.1), 0.012, 0.3), m.black, 'plank', false);
  plank.position.set((F - 0.6 + R + 0.1) / 2, 0.03, 0);
  for (const s of [1, -1]) {
    // Upturned floor edge with a small edge wing.
    const lip = add(plate([[F - 1.02, 0.05], [R + 0.68, 0.05], [R + 0.62, 0.095], [F - 1.1, 0.09]], 0.008), m.carbon, 'floor_edge');
    lip.position.z = s * 0.928;
  }
  const diffLen = Math.hypot(0.9, 0.27);
  const ramp = add(new THREE.BoxGeometry(diffLen, 0.014, 1.0), m.carbonMatte, 'diffuser');
  ramp.rotation.z = Math.atan2(0.27, 0.9); ramp.position.set(R - 0.1, 0.175, 0);
  for (const zf of [-0.5, -0.25, 0, 0.25, 0.5]) {
    const fence = add(plate([[R + 0.35, 0.04], [R - 0.55, 0.31], [R - 0.55, 0.06], [R + 0.05, 0.04]], 0.008), m.carbon, 'diffuser_fence');
    fence.position.z = zf;
  }

  // ---------------------------------------------------------------- front wing (4 elements, nose-mounted)
  const sym = (keys: WingKey[]): WingKey[] => [...keys.slice().reverse().map((k) => ({ ...k, p: [k.p[0], k.p[1], -k.p[2]] as [number, number, number] })), ...keys.slice(1)];
  const nx = F + 1.18;
  // 2022-style stack: a mainplane and three slotted flaps. Each flap's leading edge tucks just
  // above and ahead of the previous trailing edge (slot gap ~1.3 cm). Inboard, the flaps sweep up
  // to meet the nose; outboard, every element rolls up into the endplate.
  type Elem = { x: number; y: number; chord: number; aoa: number; rise: number; roll: number; thick: number };
  const element = (e: Elem, zIn: number): WingKey[] => [
    { p: [e.x + 0.03, e.y + e.rise, zIn], chord: e.chord * 0.88, aoa: Math.min(e.aoa + 0.12, 0.6), thick: e.thick },
    { p: [e.x + 0.015, e.y + e.rise * 0.35, 0.3], chord: e.chord, aoa: e.aoa + 0.05, thick: e.thick },
    { p: [e.x, e.y, 0.5], chord: e.chord, aoa: e.aoa, thick: e.thick },
    { p: [e.x - 0.02, e.y, 0.82], chord: e.chord, aoa: e.aoa * 0.9, thick: e.thick },
    { p: [e.x - 0.03, e.y + e.roll * 0.2, 0.935], chord: e.chord * 0.98, aoa: e.aoa * 0.6, thick: e.thick },
    { p: [e.x - 0.035, e.y + e.roll * 0.6, 0.966], chord: e.chord * 0.96, aoa: e.aoa * 0.25, thick: e.thick * 0.8 },
    { p: [e.x - 0.04, e.y + e.roll, 0.975], chord: e.chord * 0.95, aoa: 0, thick: e.thick * 0.7, camber: 0.01 },
  ];
  const main: Elem = { x: nx, y: 0.07, chord: 0.36, aoa: 0.06, rise: 0, roll: 0.12, thick: 0.08 };
  const fwFlaps: (Elem & { mat: THREE.Material })[] = [
    { x: nx - 0.33, y: 0.105, chord: 0.2, aoa: 0.32, rise: 0.1, roll: 0.09, thick: 0.08, mat: m.carbon },
    { x: nx - 0.49, y: 0.182, chord: 0.16, aoa: 0.55, rise: 0.13, roll: 0.06, thick: 0.08, mat: m.carbon },
    { x: nx - 0.6, y: 0.28, chord: 0.13, aoa: 0.6, rise: 0.1, roll: 0.035, thick: 0.08, mat: m.accent },
  ];
  add(wing(sym(element(main, 0).map((k, i) => (i === 0 ? { ...k, p: [main.x + 0.01, main.y, 0] as [number, number, number], chord: main.chord, aoa: main.aoa } : k))), { span: 100 }), m.paint, 'fw_main');
  for (const [i, f] of fwFlaps.entries()) both(wing(element(f, 0.13), { span: 56 }), f.mat, `fw_flap${i + 1}`);
  for (const s of [1, -1]) {
    // Low, swept endplate; the element tips roll into its upper edge.
    const ep = add(plate([[nx - 0.05, 0.03], [nx - 0.68, 0.03], [nx - 0.75, 0.1], [nx - 0.74, 0.3], [nx - 0.66, 0.34], [nx - 0.5, 0.27], [nx - 0.3, 0.225], [nx - 0.08, 0.215], [nx - 0.035, 0.17], [nx - 0.03, 0.07]], 0.01), m.paint, 'fw_endplate');
    ep.position.z = s * 0.976;
    const decal = add(new THREE.PlaneGeometry(0.4, 0.1), m.decalApex, 'fw_endplate_decal', false);
    decal.position.set(nx - 0.4, 0.12, s * 0.9815); decal.rotation.y = s > 0 ? 0 : Math.PI;
    // Footplate along the endplate's base.
    const foot = add(plate([[nx - 0.08, 0.0], [nx - 0.62, 0.0], [nx - 0.6, 0.008], [nx - 0.1, 0.008]], 0.05, 0.002), m.carbon, 'fw_footplate');
    foot.position.set(0, 0.026, s * 0.958);
  }

  // ---------------------------------------------------------------- rear wing, beam wing, pylon
  // 2022-style: spoon-shaped mainplane (deepest at the centre) whose tips roll down with a large
  // radius into integrated endplates; a slotted DRS flap rides just above and ahead of the
  // mainplane trailing edge, its tips rolling down into the endplates too.
  const rx = R - 0.37;
  add(wing(sym([
    { p: [rx, 0.775, 0], chord: 0.38, aoa: 0.14, thick: 0.1 },
    { p: [rx + 0.005, 0.795, 0.25], chord: 0.37, aoa: 0.12, thick: 0.1 },
    { p: [rx + 0.01, 0.83, 0.38], chord: 0.36, aoa: 0.09, thick: 0.1 },
    { p: [rx + 0.015, 0.82, 0.45], chord: 0.38, aoa: 0.05, thick: 0.09 },
    { p: [rx + 0.02, 0.77, 0.49], chord: 0.43, aoa: 0.02, thick: 0.07, camber: 0.02 },
    { p: [rx + 0.03, 0.68, 0.505], chord: 0.5, aoa: 0, thick: 0.05, camber: 0.01 },
    { p: [rx + 0.04, 0.47, 0.505], chord: 0.58, aoa: 0, thick: 0.04, camber: 0 },
  ]), { span: 130 }), m.paint, 'rw_main');
  add(wing(sym([
    { p: [rx - 0.335, 0.848, 0], chord: 0.2, aoa: 0.55, thick: 0.1 },
    { p: [rx - 0.335, 0.865, 0.25], chord: 0.2, aoa: 0.55, thick: 0.1 },
    { p: [rx - 0.33, 0.885, 0.38], chord: 0.2, aoa: 0.52, thick: 0.1 },
    { p: [rx - 0.33, 0.877, 0.45], chord: 0.2, aoa: 0.45, thick: 0.1 },
    { p: [rx - 0.33, 0.86, 0.482], chord: 0.2, aoa: 0.35, thick: 0.09 },
    { p: [rx - 0.33, 0.835, 0.497], chord: 0.2, aoa: 0.25, thick: 0.08 },
  ]), { span: 90 }), m.accent, 'rw_flap');
  // DRS actuator fairing on the mainplane centreline, reaching the flap leading edge.
  const drs = add(new THREE.CapsuleGeometry(0.022, 0.2, 6, 16), m.paint, 'drs_pod');
  drs.rotation.z = Math.PI / 2; drs.position.set(rx - 0.25, 0.855, 0);
  add(plate([[rx - 0.12, 0.79], [rx - 0.3, 0.8], [rx - 0.31, 0.86], [rx - 0.16, 0.85]], 0.012), m.paint, 'drs_fin');
  // Endplate decals (outer faces).
  for (const s of [1, -1]) {
    const decal = add(new THREE.PlaneGeometry(0.3, 0.075), m.decalApex, 'rw_endplate_decal', false);
    decal.position.set(rx - 0.27, 0.58, s * 0.5195); decal.rotation.y = s > 0 ? 0 : Math.PI;
  }
  // Single central pylon from the crash structure to the mainplane underside.
  add(plate([[R - 0.3, 0.4], [R - 0.5, 0.38], [rx - 0.2, 0.79], [rx - 0.06, 0.79]], 0.025), m.carbon, 'rw_pylon');
  add(wing(sym([
    { p: [R - 0.42, 0.3, 0], chord: 0.15, aoa: 0.15 },
    { p: [R - 0.43, 0.3, 0.44], chord: 0.15, aoa: 0.15 },
  ]), { span: 40 }), m.carbon, 'beam_wing1');
  add(wing(sym([
    { p: [R - 0.55, 0.355, 0], chord: 0.12, aoa: 0.45 },
    { p: [R - 0.56, 0.355, 0.44], chord: 0.12, aoa: 0.45 },
  ]), { span: 40 }), m.carbon, 'beam_wing2');
  const light = add(new THREE.BoxGeometry(0.03, 0.06, 0.12), m.rainLight, 'rain_light', false);
  light.position.set(R - 0.56, 0.29, 0);
  const exhaust = add(new THREE.CylinderGeometry(0.045, 0.05, 0.16, 20, 1, true), m.metal, 'exhaust');
  exhaust.rotation.z = Math.PI / 2; exhaust.position.set(exhaustOutlet(p).x + 0.08, exhaustOutlet(p).y, 0);

  // ---------------------------------------------------------------- suspension (static geometry)
  const tf = p.trackFront / 2, tr = p.trackRear / 2;
  for (const s of [1, -1]) {
    const arm = (a: THREE.Vector3, b: THREE.Vector3, r = 0.016) => add(strut(V(a.x, a.y, s * a.z), V(b.x, b.y, s * b.z), r), m.carbon, 'suspension');
    // Front: double wishbone, pushrod, track rod.
    arm(V(F + 0.24, 0.44, 0.17), V(F, 0.53, tf - 0.13));
    arm(V(F - 0.22, 0.47, 0.19), V(F, 0.53, tf - 0.13));
    arm(V(F + 0.32, 0.2, 0.13), V(F + 0.01, 0.18, tf - 0.11));
    arm(V(F - 0.26, 0.21, 0.2), V(F + 0.01, 0.18, tf - 0.11));
    arm(V(F - 0.02, 0.19, tf - 0.14), V(F + 0.05, 0.5, 0.16), 0.014);
    arm(V(F + 0.13, 0.32, 0.15), V(F + 0.13, 0.34, tf - 0.12), 0.012);
    // Rear: double wishbone, pullrod, toe link.
    arm(V(R + 0.26, 0.44, 0.22), V(R, 0.52, tr - 0.15));
    arm(V(R - 0.2, 0.44, 0.2), V(R, 0.52, tr - 0.15));
    arm(V(R + 0.36, 0.17, 0.22), V(R, 0.17, tr - 0.13));
    arm(V(R - 0.2, 0.16, 0.2), V(R, 0.17, tr - 0.13));
    arm(V(R - 0.03, 0.5, tr - 0.16), V(R + 0.05, 0.18, 0.24), 0.014);
    arm(V(R - 0.16, 0.3, 0.2), V(R - 0.16, 0.32, tr - 0.14), 0.012);
  }

  // ---------------------------------------------------------------- wheels
  const wheels = [
    { r: p.tyreFront.radius, w: 0.305, s: -1, front: true },  // FL (left = −Z)
    { r: p.tyreFront.radius, w: 0.305, s: 1, front: true },   // FR
    { r: p.tyreRear.radius, w: 0.405, s: -1, front: false },  // RL
    { r: p.tyreRear.radius, w: 0.405, s: 1, front: false },   // RR
  ].map((wd) => buildWheel(wd.r, wd.w, wd.s, wd.front, m));

  let triangles = 0;
  const count = (o: THREE.Object3D) => o.traverse((c) => {
    const g = (c as THREE.Mesh).geometry;
    if (g) triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  count(body); wheels.forEach((w) => { count(w.spin); count(w.fixed); });
  return { body, wheels, triangles: Math.round(triangles) };
}

/** 18-inch wheel: low-profile slick with compound band, wheel cover, brake drum, and (front) winglet. */
function buildWheel(r: number, w: number, s: number, front: boolean, m: CarMaterials): { spin: THREE.Group; fixed: THREE.Group } {
  const spin = new THREE.Group(), fixed = new THREE.Group();
  const hw = w / 2, rimR = 0.2286 + 0.006;
  const mesh = (g: THREE.BufferGeometry, mat: THREE.Material, grp: THREE.Group, name: string) => {
    const o = new THREE.Mesh(g, mat); o.name = name; o.castShadow = true; o.receiveShadow = true; grp.add(o); return o;
  };
  // Tread and shoulders (outer surface only; sidewalls are separate for the texture).
  mesh(latheZ([[r - 0.045, -hw + 0.004], [r - 0.012, -hw + 0.022], [r - 0.002, -hw + 0.05], [r, -hw + 0.08], [r, hw - 0.08], [r - 0.002, hw - 0.05], [r - 0.012, hw - 0.022], [r - 0.045, hw - 0.004]], 96), m.rubber, spin, 'tyre');
  // Sidewalls (outer one textured), as flat-ish annuli from the rim to the shoulder.
  for (const side of [1, -1]) {
    const z = side * (hw - 0.004);
    const prof: [number, number][] = [[rimR + 0.004, side * (hw - 0.03)], [rimR + 0.03, z], [r - 0.045, z]];
    const g = latheZ(side > 0 ? prof : prof.slice().reverse(), 96);
    const o = mesh(g, side === s ? (front ? m.sidewallF : m.sidewallR) : m.rubber, spin, 'sidewall');
    (o.material as THREE.Material).side = THREE.DoubleSide;
  }
  // Rim lip and wheel cover (rotating, with lime marks so spin is visible).
  mesh(latheZ([[rimR - 0.012, s * (hw - 0.02)], [rimR + 0.004, s * (hw - 0.03)], [rimR + 0.004, -s * (hw - 0.03)]], 64), m.rim, spin, 'rim');
  const cover = mesh(latheZ([[0.0, s * (hw - 0.07)], [0.09, s * (hw - 0.066)], [0.19, s * (hw - 0.05)], [rimR - 0.01, s * (hw - 0.025)]], 64), m.carbon, spin, 'wheel_cover');
  (cover.material as THREE.Material).side = THREE.DoubleSide;
  for (let k = 0; k < 5; k++) {
    const mark = mesh(new THREE.BoxGeometry(0.012, 0.09, 0.004), m.accent, spin, 'cover_mark');
    const a = (k / 5) * Math.PI * 2;
    mark.position.set(Math.cos(a) * 0.15, Math.sin(a) * 0.15, s * (hw - 0.056));
    mark.rotation.z = a - Math.PI / 2;
  }
  const nut = mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.04, 6), m.metal, spin, 'wheel_nut');
  nut.rotation.x = Math.PI / 2; nut.position.z = s * (hw - 0.07);
  // Brake drum / duct on the inboard side (does not spin).
  const drum = mesh(new THREE.CylinderGeometry(0.19, 0.2, w * 0.55, 32), m.carbonMatte, fixed, 'brake_drum');
  drum.rotation.x = Math.PI / 2; drum.position.z = -s * w * 0.12;
  const disc = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.035, 32), m.disc, fixed, 'brake_disc');
  disc.rotation.x = Math.PI / 2; disc.position.z = -s * (hw - 0.02);
  if (front) {
    // Wheel-wake winglet arching over the tyre.
    mesh(wing([
      { p: [0.08, r + 0.02, -s * 0.03 - 0.12], chord: 0.17, aoa: 0.25 },
      { p: [0.05, r + 0.045, -s * 0.03], chord: 0.18, aoa: 0.2 },
      { p: [0.08, r + 0.02, -s * 0.03 + 0.12], chord: 0.17, aoa: 0.25 },
    ], { span: 30 }), m.carbon, fixed, 'wheel_winglet');
    mesh(strut(V(0.0, 0.12, -s * (hw - 0.02)), V(0.04, r + 0.03, -s * 0.12), 0.01), m.carbon, fixed, 'winglet_strut');
  }
  return { spin, fixed };
}
