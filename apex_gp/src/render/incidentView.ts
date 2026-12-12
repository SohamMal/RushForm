import * as THREE from 'three';
import type { Race } from '../sim/race/race';
import type { Incident } from '../sim/race/incidents';

/**
 * Trackside scene for incidents: debris around the car, marshals with a waved yellow flag once they
 * arrive, and a recovery truck with amber lights that drives in and works. A fixed pool of slots,
 * shared geometry and materials, and no per-frame allocation.
 */
const SLOTS = 3;
const DEBRIS = 9;

class Slot {
  readonly root = new THREE.Group();
  readonly debris: THREE.Mesh[] = [];
  readonly marshals: THREE.Group[] = [];
  readonly flags: THREE.Mesh[] = [];
  readonly truck = new THREE.Group();
  readonly beacons: THREE.MeshBasicMaterial[] = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()];
  incident = -1;

  constructor(mats: Materials, geo: Geometries) {
    this.root.visible = false;
    for (let i = 0; i < DEBRIS; i++) {
      const m = new THREE.Mesh(geo.shard, i % 3 === 0 ? mats.carbonRed : mats.carbon);
      m.castShadow = false;
      this.debris.push(m); this.root.add(m);
    }
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(geo.torso, mats.marshal); body.position.y = 1.15; g.add(body);
      const legs = new THREE.Mesh(geo.legs, mats.marshalLegs); legs.position.y = 0.45; g.add(legs);
      const head = new THREE.Mesh(geo.head, mats.helmet); head.position.y = 1.78; g.add(head);
      const pole = new THREE.Mesh(geo.pole, mats.pole); pole.position.set(0.32, 1.6, 0); g.add(pole);
      const flag = new THREE.Mesh(geo.flag, mats.yellow); flag.position.set(0.32, 2.05, 0.28); g.add(flag);
      this.flags.push(flag); this.marshals.push(g); this.root.add(g);
    }
    // Recovery truck: chassis, cab, flatbed, light bar.
    const chassis = new THREE.Mesh(geo.chassis, mats.truck); chassis.position.set(0, 0.85, 0); this.truck.add(chassis);
    const cab = new THREE.Mesh(geo.cab, mats.truck); cab.position.set(1.7, 1.55, 0); this.truck.add(cab);
    const glass = new THREE.Mesh(geo.glass, mats.glass); glass.position.set(2.25, 1.62, 0); this.truck.add(glass);
    const bed = new THREE.Mesh(geo.bed, mats.bed); bed.position.set(-1.4, 1.2, 0); this.truck.add(bed);
    for (const [i, z] of [-0.45, 0.45].entries()) {
      const lamp = new THREE.Mesh(geo.lamp, this.beacons[i]); lamp.position.set(1.55, 2.28, z); this.truck.add(lamp);
    }
    for (const x of [-1.5, 1.6]) for (const z of [-1.05, 1.05]) {
      const w = new THREE.Mesh(geo.wheel, mats.rubber); w.position.set(x, 0.5, z); w.rotation.x = Math.PI / 2; this.truck.add(w);
    }
    this.truck.visible = false;
    this.root.add(this.truck);
  }
}

interface Materials {
  carbon: THREE.Material; carbonRed: THREE.Material; marshal: THREE.Material; marshalLegs: THREE.Material;
  helmet: THREE.Material; pole: THREE.Material; yellow: THREE.Material; truck: THREE.Material; glass: THREE.Material;
  bed: THREE.Material; rubber: THREE.Material;
}
interface Geometries {
  shard: THREE.BufferGeometry; torso: THREE.BufferGeometry; legs: THREE.BufferGeometry; head: THREE.BufferGeometry;
  pole: THREE.BufferGeometry; flag: THREE.BufferGeometry; chassis: THREE.BufferGeometry; cab: THREE.BufferGeometry;
  glass: THREE.BufferGeometry; bed: THREE.BufferGeometry; lamp: THREE.BufferGeometry; wheel: THREE.BufferGeometry;
}

/** Deterministic 0..1 from an integer. */
const hash = (n: number): number => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export class IncidentView {
  readonly root = new THREE.Group();
  private readonly slots: Slot[] = [];

  constructor() {
    this.root.name = 'Incident scene';
    const mats: Materials = {
      carbon: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 }),
      carbonRed: new THREE.MeshStandardMaterial({ color: 0x9a1414, roughness: 0.5 }),
      marshal: new THREE.MeshStandardMaterial({ color: 0xff6a00, roughness: 0.7 }),
      marshalLegs: new THREE.MeshStandardMaterial({ color: 0xf3f3ee, roughness: 0.8 }),
      helmet: new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4 }),
      pole: new THREE.MeshStandardMaterial({ color: 0x222222 }),
      yellow: new THREE.MeshBasicMaterial({ color: 0xffd400, side: THREE.DoubleSide }),
      truck: new THREE.MeshStandardMaterial({ color: 0xe8b800, metalness: 0.2, roughness: 0.5 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x1b2a38, roughness: 0.2 }),
      bed: new THREE.MeshStandardMaterial({ color: 0x3b3f44, roughness: 0.7 }),
      rubber: new THREE.MeshStandardMaterial({ color: 0x141517 }),
    };
    const geo: Geometries = {
      shard: new THREE.BoxGeometry(0.5, 0.06, 0.22),
      torso: new THREE.BoxGeometry(0.4, 0.62, 0.28),
      legs: new THREE.BoxGeometry(0.32, 0.9, 0.24),
      head: new THREE.SphereGeometry(0.15, 10, 8),
      pole: new THREE.CylinderGeometry(0.015, 0.015, 1.1, 5),
      flag: new THREE.PlaneGeometry(0.55, 0.4),
      chassis: new THREE.BoxGeometry(5.2, 0.55, 2.0),
      cab: new THREE.BoxGeometry(1.4, 1.0, 1.9),
      glass: new THREE.BoxGeometry(0.1, 0.55, 1.6),
      bed: new THREE.BoxGeometry(2.8, 0.25, 2.0),
      lamp: new THREE.BoxGeometry(0.25, 0.14, 0.25),
      wheel: new THREE.CylinderGeometry(0.5, 0.5, 0.36, 14),
    };
    for (let i = 0; i < SLOTS; i++) { const s = new Slot(mats, geo); this.slots.push(s); this.root.add(s.root); }
  }

  update(r: Race | null): void {
    if (!r) { this.root.visible = false; return; }
    const list = r.incidents.incidents;
    let used = 0;
    for (let i = list.length - 1; i >= 0 && used < SLOTS; i--) {
      const inc = list[i];
      if (inc.cleared) continue;
      this.show(this.slots[used++], inc, r);
    }
    for (let i = used; i < SLOTS; i++) this.slots[i].root.visible = false;
    this.root.visible = used > 0;
  }

  private show(slot: Slot, inc: Incident, r: Race): void {
    const track = r.player.sim.track;
    const half = track.def.width / 2;
    const phase = r.incidents.phase(inc);
    slot.root.visible = true;
    const side = inc.lateral >= 0 ? 1 : -1;

    // Debris: scattered around the wreck, only when the crash left some.
    for (let i = 0; i < DEBRIS; i++) {
      const m = slot.debris[i];
      m.visible = inc.debris;
      if (!inc.debris) continue;
      const k = inc.id * 31 + i;
      const p = track.poseAt(track.wrapS(inc.s + (hash(k) - 0.7) * 38), inc.lateral + (hash(k + 7) - 0.5) * 9);
      m.position.set(p.x, 0.04, -p.y);
      m.rotation.y = hash(k + 13) * 6.28;
    }

    // Marshals: run in at their arrival time, stand a little off the edge and wave.
    const arrive = phase === 'down' ? 0 : 1;
    for (let i = 0; i < 2; i++) {
      const g = slot.marshals[i];
      g.visible = arrive === 1;
      if (!arrive) continue;
      const lat = side * (half + 2.6);
      const p = track.poseAt(track.wrapS(inc.s + (i === 0 ? -16 : 12)), lat);
      g.position.set(p.x, 0, -p.y);
      g.rotation.y = p.heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
      slot.flags[i].rotation.y = Math.sin(r.time * 7 + i * 1.7) * 0.7;
    }

    // Recovery truck: drives in from upstream at the track edge, parks alongside the car and works.
    const truckOn = phase === 'recovery';
    slot.truck.visible = truckOn;
    if (truckOn) {
      const t = Math.min(1, (r.time - inc.recoveryAt) / 5);
      const eased = 1 - (1 - t) * (1 - t);
      const p = track.poseAt(track.wrapS(inc.s - 70 * (1 - eased) - 8), side * (half + 1.6));
      slot.truck.position.set(p.x, 0, -p.y);
      slot.truck.rotation.y = p.heading;
      const blink = Math.floor(r.time * 6) % 2;
      slot.beacons[0].color.setHex(blink ? 0xffb000 : 0x6a4300);
      slot.beacons[1].color.setHex(blink ? 0x6a4300 : 0xffb000);
    }
  }
}
