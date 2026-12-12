import * as THREE from 'three';
import type { TrackModel } from '../sim/track/trackModel';
import type { Race, RaceCar } from '../sim/race/race';

/** At most this many boxes show a crew at once (the player's first); everything is instanced, so cost does not grow with it. */
const MAX_CREWS = 3;
/** The crew shows from this far before its box until the car has left it (m). */
const SHOW_BEFORE = 150, SHOW_AFTER = 16;
/** Crew-frame limits: x along the car's heading, z to the car's right. Wheel hubs sit at x = ±1.65. */
const AXLE = 1.65, HUB_Z = 1.0, HAND_Z = 2.5;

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
  private readonly blocks = this.batch(new THREE.BoxGeometry(), 520);
  private readonly helmets = this.batch(new THREE.SphereGeometry(1, 12, 8), 48);
  private readonly wheels = this.batch(new THREE.TorusGeometry(0.27, 0.10, 8, 20), 40);
  private nb = 0; private nh = 0; private nw = 0;
  private last = -1;
  private signature = '';
  private readonly lifts = new Map<number, number>();
  constructor(private readonly track: TrackModel) {
    this.root.name = 'pit-box';
    this.crew.name = 'tyre-crew';
    this.crew.add(this.blocks, this.helmets, this.wheels);
    this.root.add(this.crew);
    this.root.visible = false;
  }

  private batch(geo: THREE.BufferGeometry, max: number) {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.75 }), max);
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

  /** A crew member at (x, z) looking along (fx, fz); crouch 0 standing, 1 low; suit colour; a gun in the hands if asked. */
  private person(x: number, z: number, fx: number, fz: number, crouch: number, lean: number, suit: number, gun: boolean) {
    const yaw = Math.atan2(fx, fz);
    const at = (a: number, f: number) => [x + f * fx - a * fz, z + f * fz + a * fx] as const;
    const legH = 0.45 * (1 - crouch * 0.35), y = 0.78 - crouch * 0.26;
    for (const a of [-0.11, 0.11]) {
      const [lx, lz] = at(a, 0), [bx, bz] = at(a, 0.09);
      this.block(lx, legH / 2, lz, 0.15, legH, 0.2, 0x182936, yaw);
      this.block(bx, 0.07, bz, 0.19, 0.13, 0.34, 0x10171c, yaw);
    }
    const [tx, tz] = at(0, 0.02 + lean * 0.15);
    this.block(tx, y, tz, 0.42, 0.56, 0.30, suit, yaw, lean);
    const [hx, hz] = at(0, 0.06 + lean * 0.35);
    this.part(this.helmets, this.nh++, hx, y + 0.42 - lean * 0.1, hz, 0.20, 0.21, 0.19, 0xe0eef1);
    const [vx, vz] = at(0, 0.2 + lean * 0.35);
    this.block(vx, y + 0.43 - lean * 0.1, vz, 0.31, 0.095, 0.065, 0x182231, yaw);
    for (const a of [-0.22, 0.22]) {
      const [ax, az] = at(a, 0.22 + lean * 0.2);
      this.block(ax, y - 0.01, az, 0.12, 0.14, 0.44, suit, yaw, lean * 1.2);
    }
    if (gun) { const [gx, gz] = at(0.16, 0.55); this.block(gx, y - 0.13, gz, 0.15, 0.13, 0.38, 0xf4bb36, yaw); }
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
    this.nb = this.nh = this.nw = 0;
    for (const j of jobs) this.build(j);
    for (const [mesh, count] of [[this.blocks, this.nb], [this.helmets, this.nh], [this.wheels, this.nw]] as const) {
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
    const buzz = busy ? Math.sin(p * 220) * 0.04 : 0;
    // Wheels: the gun man at the hub, the tyre man takes the old wheel out and puts the new one on.
    for (const axle of [-AXLE, AXLE]) for (const side of [-1, 1]) {
      const fz = -side;
      this.person(axle, side * (2.55 - reach * 1.35), 0, fz, 0.35 + reach * 0.3, 0.2 + reach * 0.25 + buzz, 0x168ba3, true);
      const cx = axle + 0.72, cz = side * (3.1 - reach * 0.7);
      this.person(cx, cz, 0, fz, 0.2, 0.25 + reach * 0.15, 0x145b80, false);
      // The tyre in the carrier's hands: the old one coming off, then the new one going on.
      const away = p < 0.45 ? off : 1 - on;
      const z = HUB_Z + (HAND_Z - HUB_Z) * away + (p < 0.1 || p > 0.8 ? 0 : 0);
      if (p < 0.8 || !j.working) this.part(this.wheels, this.nw++, cx - 0.3 * (1 - away), 0.39, side * (p < 0.1 || !j.working ? HAND_Z + 0.5 : z), 1, 1, 1.6, 0x181a1b);
    }
    // Jack men at the nose and the tail pump the jack, crouched over the handle.
    const pump = (p < 0.1 || p > 0.8) && j.working ? Math.sin(p * 90) * 0.12 : 0;
    const jack = j.working ? jackUp(p) : 0;
    for (const end of [-1, 1]) {
      const x = end * (3.05 - reach * 0.35);
      this.person(x, 0, -end, 0, 0.45 + pump, 0.3, 0x145b80, false);
      this.block(end * 2.7, 0.18 + jack * JACK_LIFT, 0, 0.6, 0.3, 0.9, 0xf4bb36);
      this.block(end * 3.35, 0.55, 0, 0.9, 0.05, 0.05, 0x20262b, 0, 0);
    }
    // Front wing man adjusts the wing in the middle of the stop.
    const wing = j.working && p > 0.3 && p < 0.7 ? Math.sin(p * 40) * 0.1 : 0;
    this.person(3.0, 1.15, -1, 0, 0.5, 0.25 + wing, 0x168ba3, false);
    // Lollipop man: sign up while the car is held, lowered at the release.
    const lx = 4.9 - reach * 0.4;
    this.person(lx, 0, -1, 0, 0, 0, 0x145b80, false);
    const up = j.sign === 'up' ? 1 : 0, signY = 0.55 + up * 1.35;
    this.block(lx - 0.35, 0.95 + up * 0.5, 0.1, 0.05, 1.9 - (1 - up) * 0.7, 0.05, 0x20262b);
    this.block(lx - 0.35, signY + 0.45, 0.1, 0.04, 0.5, 0.5, up ? 0xd02a2a : 0x2fbf5f);
  }
}
