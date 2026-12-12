import * as THREE from 'three';
import type { TrackModel } from '../sim/track/trackModel';
import type { Race, RaceCar } from '../sim/race/race';
import { TEAMS } from '../sim/race/roster';

/** At most this many boxes show a crew at once (the player's first); everything is instanced, so cost does not grow with it. */
const MAX_CREWS = 3;
/** The crew shows from this far before its box until the car has left it (m). */
const SHOW_BEFORE = 150, SHOW_AFTER = 16;
/** Crew frame: x along the car's heading, z to the car's right. Wheel hubs sit at x = ±1.65. */
const AXLE = 1.65;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ramp = (p: number, a: number, b: number) => { const t = clamp01((p - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Height the jacks raise the car (m), and how the jack goes up (start of the stop) and down (just before the release). */
const JACK_LIFT = 0.1;
const jackUp = (p: number) => ramp(p, 0.02, 0.1) * (1 - ramp(p, 0.82, 0.9));

interface Job { car: RaceCar; box: number; progress: number; sign: 'up' | 'down'; working: boolean }

/**
 * The pit stop crew: per wheel a gun man and a tyre man, a jack man at the nose and tail, a front-wing man and the
 * lollipop man. They stand ready as the car comes in, work to the stop's real progress (Stint.serviceFraction), and
 * stand back as the car is released. Repeated shapes share one draw per geometry, for every box at once.
 */
export class PitCrew {
  readonly root = new THREE.Group();
  private readonly crew = new THREE.Group();
  private readonly dummy = new THREE.Object3D();
  private readonly base = new THREE.Matrix4();
  private readonly out = new THREE.Matrix4();
  private readonly tint = new THREE.Color();
  private readonly blocks = this.batch(new THREE.BoxGeometry(), 420);
  /** Unit cylinder along +Y, narrower at the far end: every arm and leg segment. */
  private readonly limbs = this.batch(new THREE.CylinderGeometry(0.8, 1, 1, 10, 1, true), 1100);
  /** Unit ball: joints, gloves and helmets. */
  private readonly balls = this.batch(new THREE.SphereGeometry(1, 14, 10), 1500);
  private readonly torsos = this.batch(torsoGeometry(), 90);
  private readonly visors = this.batch(new THREE.SphereGeometry(1, 16, 8, -1.1, 2.2, 1.2, 0.6), 60, 0.12);
  private readonly wheels = this.batch(new THREE.TorusGeometry(0.26, 0.105, 12, 28), 40);
  private readonly rims = this.batch(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 24).rotateX(Math.PI / 2), 40, 0.3);
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private nb = 0; private nl = 0; private ns = 0; private nt = 0; private nv = 0; private nw = 0; private nr = 0;
  private last = -1;
  private signature = '';
  private readonly lifts = new Map<number, number>();
  constructor(private readonly track: TrackModel) {
    this.root.name = 'pit-box';
    this.crew.name = 'tyre-crew';
    this.crew.add(this.blocks, this.limbs, this.balls, this.torsos, this.visors, this.wheels, this.rims);
    this.root.add(this.crew);
    this.root.visible = false;
  }

  private batch(geo: THREE.BufferGeometry, max: number, roughness = 0.75) {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness, metalness: roughness < 0.5 ? 0.45 : 0 }), max);
    m.count = 0;
    m.frustumCulled = false;
    return m;
  }

  /** One instance, in the current job's crew frame. Rotations: yaw about up, then lean about the box's own x. */
  private part(m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, w: number, h: number, d: number, colour: number, yaw = 0, lean = 0) {
    if (i >= m.instanceMatrix.count) return;
    const t = this.dummy;
    t.position.set(x, y, z); t.rotation.set(lean, yaw, 0, 'YXZ'); t.scale.set(w, h, d); t.updateMatrix();
    this.out.multiplyMatrices(this.base, t.matrix);
    m.setMatrixAt(i, this.out); m.setColorAt(i, this.tint.setHex(colour));
  }
  private block(x: number, y: number, z: number, w: number, h: number, d: number, colour: number, yaw = 0, lean = 0) {
    this.part(this.blocks, this.nb++, x, y, z, w, h, d, colour, yaw, lean);
  }
  private ball(p: THREE.Vector3, rx: number, ry: number, rz: number, colour: number, yaw = 0) {
    this.part(this.balls, this.ns++, p.x, p.y, p.z, rx, ry, rz, colour, yaw);
  }
  /** A tapered segment from p (radius r) to q, with a ball at each end so the joints stay round. */
  private limb(p: THREE.Vector3, q: THREE.Vector3, r: number, colour: number) {
    const t = this.dummy;
    t.position.addVectors(p, q).multiplyScalar(0.5);
    this.tint.setHex(colour);
    const length = this.b.subVectors(q, p).length();
    t.quaternion.setFromUnitVectors(this.up, this.b.normalize());
    t.scale.set(r, length, r);
    t.updateMatrix();
    if (this.nl < this.limbs.instanceMatrix.count) {
      this.limbs.setMatrixAt(this.nl, this.out.multiplyMatrices(this.base, t.matrix));
      this.limbs.setColorAt(this.nl++, this.tint);
    }
    this.ball(p, r, r, r, colour);
    this.ball(q, r * 0.8, r * 0.8, r * 0.8, colour);
  }

  /**
   * A crew member at (x, z) looking along (fx, fz). crouch 0 standing, 1 kneeling; lean 0 upright to 1 bent right
   * over. The hands reach `reach` metres ahead at height `handY`. Returns the point between the hands.
   */
  private person(x: number, z: number, fx: number, fz: number, crouch: number, lean: number, kit: Kit, reach: number, handY: number) {
    const yaw = Math.atan2(fx, fz);
    /** A point `side` metres to the member's right, `y` up, `f` ahead. */
    const at = (side: number, y: number, f: number) => new THREE.Vector3(x + f * fx - side * fz, y, z + f * fz + side * fx);
    const bend = Math.min(1.25, 0.08 + lean * 1.5 + crouch * 0.25);
    const hipY = 0.93 - crouch * 0.5, hipF = -crouch * 0.16;
    const chestY = hipY + Math.cos(bend) * 0.46, chestF = hipF + Math.sin(bend) * 0.46;
    const kneeling = crouch > 0.6;
    for (const s of [-1, 1]) {
      const back = kneeling && s < 0;
      const hip = at(s * 0.11, hipY, hipF);
      const foot = at(s * 0.17, 0.09, back ? -0.45 : 0.04 + crouch * 0.14);
      const knee = back ? at(s * 0.16, 0.11, 0.0) : at(s * 0.16, (hipY + 0.09) / 2 + crouch * 0.07, (hipF + 0.04) / 2 + 0.06 + crouch * 0.34);
      this.limb(hip, knee, 0.095, kit.suit);
      this.limb(knee, foot, 0.075, kit.suit);
      const toe = at(s * 0.17, 0.055, (back ? -0.45 : 0.04 + crouch * 0.14) + 0.07);
      this.ball(toe, 0.075, 0.06, 0.14, 0x121417, yaw);
      this.ball(knee, 0.085, 0.085, 0.085, kit.trim);
    }
    // Torso, belt and the team stripe across the shoulders.
    const hips = at(0, hipY, hipF), chest = at(0, chestY, chestF);
    this.ball(hips, 0.17, 0.12, 0.13, 0x14161b, yaw);
    this.part(this.torsos, this.nt++, hips.x, hips.y, hips.z, 1, 1, 1, kit.suit, yaw, bend);
    this.a.lerpVectors(hips, chest, 0.82);
    this.block(this.a.x, this.a.y, this.a.z, 0.4, 0.06, 0.27, kit.trim, yaw, bend);
    // Arms: elbows out and down, black gloves.
    const hands = at(0, handY, reach);
    for (const s of [-1, 1]) {
      const shoulder = at(s * 0.22, chestY - 0.02, chestF);
      const hand = at(s * 0.13, handY, reach);
      const elbow = new THREE.Vector3().lerpVectors(shoulder, hand, 0.5).add(at(s * 0.1, -0.1, -0.05).sub(at(0, 0, 0)));
      this.limb(shoulder, elbow, 0.072, kit.suit);
      this.limb(elbow, hand, 0.056, kit.suit);
      this.ball(hand, 0.055, 0.05, 0.075, 0x101215, yaw);
    }
    // Head: neck, full-face helmet with a dark visor and a stripe over the top.
    const headY = chestY + 0.23 - lean * 0.06, headF = chestF + 0.04 + lean * 0.14;
    const head = at(0, headY, headF);
    this.ball(at(0, headY - 0.12, headF - 0.02), 0.07, 0.07, 0.07, 0x121417);
    this.ball(head, 0.138, 0.145, 0.152, kit.helmet, yaw);
    this.part(this.visors, this.nv++, head.x, head.y, head.z, 0.143, 0.15, 0.157, 0x1b2a3c, yaw);
    this.ball(at(0, headY + 0.022, headF), 0.035, 0.132, 0.15, kit.trim, yaw);
    return hands;
  }

  /** A wheel and tyre standing upright, its axle across the car. */
  private tyre(x: number, y: number, z: number, band: number) {
    this.part(this.wheels, this.nw++, x, y, z, 1, 1, 1.75, 0x17181a);
    this.part(this.rims, this.nr++, x, y, z, 1, 1, 1, 0x8d949e);
    for (const face of [-0.19, 0.19]) this.part(this.wheels, this.nw++, x, y, z + face, 0.84, 0.84, 0.07, band);
  }

  /** The cars that have a crew right now: the player's first, then whoever is in or near a box. */
  private jobs(r: Race): Job[] {
    const pit = this.track.pit;
    if (!pit) return [];
    const out: Job[] = [];
    const cars = [r.player, ...r.cars.filter((c) => c !== r.player)];
    for (const car of cars) {
      const s = car.stint;
      if (!s || car.retired || !(s.active || car === r.player)) continue;
      const box = pit.boxS(s.box), here = pit.rel(car.sim.s);
      if (!s.active && !(car === r.player && here > pit.def.entryS - SHOW_BEFORE && here < pit.def.exitS + 50)) continue;
      if (here - box < -SHOW_BEFORE || here - box > SHOW_AFTER) continue;
      const working = s.phase === 'Changing tyres';
      const done = s.phase === 'Pit exit' || (s.phase === 'On track');
      out.push({ car, box, working, progress: working ? s.serviceFraction : done ? 1 : s.phase === 'Hold for traffic' ? 1 : 0, sign: done ? 'down' : 'up' });
      if (out.length === MAX_CREWS) break;
    }
    return out;
  }

  /** How far (m) a car is raised on the jacks right now; 0 for cars not being serviced. Applied by the car's view. */
  lift(carIndex: number): number { return this.lifts.get(carIndex) ?? 0; }

  update(r: Race | null) {
    const pit = this.track.pit;
    this.lifts.clear();
    if (!r || !pit || !r.player.stint) { this.root.visible = false; return; }
    const jobs = this.jobs(r);
    for (const j of jobs) if (j.working) this.lifts.set(j.car.index, JACK_LIFT * jackUp(j.progress));
    this.root.visible = jobs.length > 0;
    if (!jobs.length) { this.signature = ''; return; }
    const sig = jobs.map((j) => `${j.car.index}:${j.box}`).join();
    const moving = jobs.some((j) => j.working);
    if (sig === this.signature && !moving && this.last >= 0 && r.time >= this.last && r.time - this.last < 0.25) return;
    if (sig === this.signature && moving && r.time >= this.last && r.time - this.last < 0.03) return;
    this.last = r.time; this.signature = sig;
    this.nb = this.nl = this.ns = this.nt = this.nv = this.nw = this.nr = 0;
    for (const j of jobs) this.build(j);
    for (const [mesh, count] of [[this.blocks, this.nb], [this.limbs, this.nl], [this.balls, this.ns], [this.torsos, this.nt], [this.visors, this.nv], [this.wheels, this.nw], [this.rims, this.nr]] as const) {
      mesh.count = count; mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private build(j: Job) {
    const L = this.track.length;
    const pose = this.track.poseAt(((j.box % L) + L) % L, -this.track.pit!.workRight);
    this.base.makeRotationY(pose.heading).setPosition(pose.x, 0, -pose.y);
    const p = j.progress, reach = Math.min(1, p * 8, (1 - p) * 8) * (j.working ? 1 : 0);
    const off = ramp(p, 0.10, 0.40), on = ramp(p, 0.45, 0.80);
    const busy = j.working && p > 0.08 && p < 0.86;
    const buzz = busy ? Math.sin(p * 220) * 0.03 : 0;
    const team = TEAMS[j.car.driver.team];
    const hex = (c: string) => Number.parseInt(c.slice(1), 16);
    const kit: Kit = { suit: hex(team.base), trim: hex(team.accent), helmet: hex(team.base) };
    const band = j.car.stint ? BANDS[j.car.stint.compound] : BANDS.soft;
    // Each wheel: the gunner kneels at the hub, one man takes the old wheel away, one brings the new one.
    for (const axle of [-AXLE, AXLE]) for (const side of [-1, 1]) {
      const inward = -side;
      const gz = side * (2.35 - reach * 0.85);
      const hands = this.person(axle + 0.08, gz, 0, inward, 0.3 + reach * 0.45, 0.15 + reach * 0.3 + buzz, kit, 0.45, 0.72 - reach * 0.33);
      // Wheel gun and its air hose back to the gantry.
      this.block(hands.x, hands.y, hands.z + inward * 0.06, 0.12, 0.13, 0.26, 0x2b2f36);
      this.block(hands.x, hands.y, hands.z + inward * 0.25, 0.07, 0.07, 0.14, 0xc9ced6);
      this.block(hands.x, hands.y - 0.11, hands.z - inward * 0.04, 0.06, 0.14, 0.07, 0x101215);
      // Old wheel: waits at the hub, then is carried out and back.
      const oldZ = side * (1.55 + off * 0.95), oldX = axle + 0.62;
      this.person(oldX + 0.06, side * (2.3 + off * 0.75 - reach * 0.3), 0, inward, 0.1 + reach * 0.3, 0.2 + reach * 0.2, kit, 0.42, 0.62);
      if (j.working && p >= 0.1 && p < 0.8) this.tyre(oldX - 0.3 * (1 - off), 0.42, oldZ, band);
      // New wheel: carried in, fitted, and the carrier steps back.
      const newZ = side * (2.55 - on * 1.05), newX = axle - 0.62;
      this.person(newX - 0.06, side * (3.0 - on * 0.6), 0, inward, 0.15 + reach * 0.25, 0.2 + reach * 0.2, kit, 0.45, 0.62);
      if (!j.working || p < 0.8) this.tyre(newX + 0.3 * on, 0.42, newZ, band);
    }
    // Two steadiers hold the car at the sidepods.
    for (const side of [-1, 1]) this.person(0.1, side * (2.2 - reach * 0.95), 0, -side, 0.25 + reach * 0.3, 0.2 + reach * 0.25, kit, 0.45, 0.75);
    // Jack men at the nose and the tail pump the jack, crouched over the handle.
    const pump = (p < 0.1 || p > 0.8) && j.working ? Math.sin(p * 90) * 0.12 : 0;
    const jack = j.working ? jackUp(p) : 0;
    for (const end of [-1, 1]) {
      this.person(end * (3.65 - reach * 0.35), 0, -end, 0, 0.3 + pump * 0.5, 0.3 + pump, kit, 0.5, 0.68);
      this.block(end * 2.72, 0.13 + jack * JACK_LIFT, 0, 0.45, 0.1, 0.85, 0xf4bb36);
      this.block(end * 2.98, 0.34 + jack * JACK_LIFT * 0.5, 0, 0.55, 0.07, 0.09, 0x2b2f36);
      this.block(end * 3.18, 0.66, 0, 0.06, 0.06, 0.5, 0x101215);
      this.block(end * 3.18, 0.45, 0, 0.05, 0.42, 0.05, 0x2b2f36);
    }
    // Front wing man adjusts the wing in the middle of the stop.
    const wing = j.working && p > 0.3 && p < 0.7 ? Math.sin(p * 40) * 0.08 : 0;
    this.person(2.95, 1.45, -0.5, -0.87, 0.55, 0.25 + wing, kit, 0.45, 0.45);
    // Overhead gantry: a team-colour boom over the box, red while the car is held, green at the release.
    const held = j.sign === 'up';
    this.block(4.2, 1.35, 3.0, 0.14, 2.7, 0.14, 0x23262d);
    this.block(4.2, 2.72, 1.3, 0.2, 0.14, 3.5, 0x23262d);
    this.block(0.9, 2.72, 2.95, 6.8, 0.1, 0.12, kit.suit);
    this.block(4.2, 2.45, -0.1, 0.16, 0.4, 0.72, 0x14161b);
    for (const z of [-0.25, 0.08]) this.ball(this.a.set(4.11, 2.45, z), 0.04, 0.1, 0.1, held ? 0xff2a2a : 0x2dff6a);
  }
}

interface Kit { suit: number; trim: number; helmet: number }

/** Tyre wall colour by compound. */
const BANDS = { soft: 0xe8362f, medium: 0xf5c518, hard: 0xf2f2f2, intermediate: 0x30ca67, wet: 0x3489ed } as const;

/** Waist to shoulders, from the hips at the origin: flattened front to back, wide at the chest. */
function torsoGeometry(): THREE.BufferGeometry {
  const profile = [[0, 0], [0.155, 0.02], [0.15, 0.14], [0.175, 0.27], [0.215, 0.39], [0.21, 0.46], [0.14, 0.53], [0, 0.55]].map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(profile, 18).scale(1.08, 1, 0.68);
}
