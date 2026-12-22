import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VehicleParams } from '../sim/vehicle/params';
import type { VehicleSnapshot } from '../sim/world';
import { applyBodyPose } from './coords';
import { buildAgp26, helmetCentre } from './car/agp26Model';
import { SteeringWheel } from './car/steeringWheel';
import { sidewallTexture, createCarMaterials, createLiveryMaterials, type CarMaterials, type Livery } from './car/materials';
import { buildCarLods, mergeByMaterialIn, mergeForShadow, mergeShadowCasters, shadowProxy, type LodLevel } from './car/carLod';

export interface CarViewOptions {
  /** Reuse another car's geometry (only livery materials differ): much cheaper for a grid of cars. */
  template?: CarView;
  livery?: Livery;
  /** Livery texture width in pixels (default 4096; opponents use less). */
  liveryRes?: number;
  /** Build the animated steering wheel (only the player's car needs it). Default true. */
  cockpit?: boolean;
}

/**
 * Car presentation.
 *
 * The body is the code-authored AGP-26 model (`render/car/`, see docs/CAR_MODEL.md), built at the
 * simulated car's dimensions. If `visuals.json` names a GLB, `tryLoadGlb` swaps it in instead;
 * wheel nodes named wheel_FL/FR/RL/RR are re-parented to the simulated wheel transforms.
 *
 * Car-local three axes: +X forward, +Y up, +Z right (= physics −Y). Origin: CG projected to ground.
 */
/** Bake a static group into one mesh per material (fewer draw calls). Shadow flags follow the parts. */
function mergeByMaterial(group: THREE.Group): THREE.Group {
  group.updateMatrixWorld(true);
  const buckets = new Map<string, { mat: THREE.Material; cast: boolean; geos: THREE.BufferGeometry[] }>();
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.Material;
    const key = `${mat.uuid}:${mesh.castShadow}`;
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    g.applyMatrix4(mesh.matrixWorld);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.getAttribute('position').count) * 2), 2));
    g.clearGroups();
    const b = buckets.get(key) ?? { mat, cast: mesh.castShadow, geos: [] };
    b.geos.push(g);
    buckets.set(key, b);
  });
  const out = new THREE.Group();
  out.name = group.name;
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.cast; mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}

export class CarView {
  readonly root = new THREE.Group();
  /** Sprung body: pitches/rolls about the CG. */
  readonly bodyPivot = new THREE.Group();
  private readonly body: THREE.Group;
  private readonly steerGroups: THREE.Group[] = [];
  private readonly spinGroups: THREE.Group[] = [];
  private readonly cg: number;
  readonly triangles: number;
  /** Driver's steering wheel (turns with the input; shift lights and gear display). Null for opponents. */
  readonly steeringWheel: SteeringWheel | null;
  /** Materials of this car (the template's shared ones plus its own livery). */
  readonly mats: CarMaterials;
  private readonly wheelParts: { spin: THREE.Group; fixed: THREE.Group }[];
  /** Livery material swap from the template's materials to this car's (opponents only). */
  private readonly swap = new Map<THREE.Material, THREE.Material>();
  /** Simplified levels built from this car (template only); see buildLods(). */
  lods: LodLevel[] | null = null;
  /** Metres the car is raised on the pit jacks (render only; the simulation does not know). */
  lift = 0;
  /** Per level (0 = full model): the objects to show for it. Filled by attachLods(). */
  private readonly levels: THREE.Object3D[][] = [];
  /** Current detail level, 0 = full. */
  detail = 0;
  /** Rear (rain) light: dim normally, flashing while the hybrid system harvests. */
  private readonly rearLight: THREE.MeshStandardMaterial;
  private readonly wallMaterials: THREE.MeshStandardMaterial[];
  private readonly maps: Record<import('../sim/race/stint').Compound, THREE.Texture>;
  private compound = 'soft';
  setDriverHead(visible: boolean): void {
    const head = this.body.getObjectByName('driver_head');
    if (head) head.visible = visible;
  }
  setCompound(compound: import('../sim/race/stint').Compound) {
    if (this.compound === compound) return;
    this.compound = compound;
    for (const mat of this.wallMaterials) mat.map = this.maps[compound];
  }
  private flashClock = 0;

  constructor(p: VehicleParams, anisotropy = 8, opts: CarViewOptions = {}) {
    this.cg = p.cgHeight;
    const a = p.wheelbase * (1 - p.weightFront), b = p.wheelbase * p.weightFront;
    this.root.add(this.bodyPivot);
    this.bodyPivot.position.y = this.cg;
    this.bodyPivot.rotation.order = 'YZX';

    const tpl = opts.template;
    let wheels: { spin: THREE.Group; fixed: THREE.Group }[];
    if (tpl) {
      const own = createLiveryMaterials(anisotropy, opts.livery, opts.liveryRes ?? 2048);
      this.mats = { ...tpl.mats, ...own };
      const swap = this.swap;
      for (const k of Object.keys(own) as (keyof typeof own)[]) swap.set(tpl.mats[k], own[k]);
      this.body = tpl.body.clone(true);
      this.body.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.material = swap.get(m.material as THREE.Material) ?? m.material;
      });
      wheels = tpl.wheelParts.map((w) => ({ spin: w.spin.clone(true), fixed: w.fixed.clone(true) }));
      // The template may cast through merged shadow meshes (mergeShadows); a clone casts on its own.
      const restore = (o: THREE.Object3D) => { if (o.userData.castShadowOrig) o.castShadow = true; };
      this.body.traverse(restore);
      for (const w of wheels) { w.spin.traverse(restore); w.fixed.traverse(restore); }
      this.triangles = tpl.triangles;
    } else {
      this.mats = createCarMaterials(anisotropy, opts.livery);
      const model = buildAgp26(p, this.mats);
      // The driver's head stays out of the merge so it can be hidden from the camera behind it.
      const head = new THREE.Group();
      head.name = 'driver_head';
      for (const name of ['helmet', 'visor']) {
        const part = model.body.getObjectByName(name);
        if (part) head.add(part);
      }
      this.body = mergeByMaterial(model.body);
      this.body.add(head);
      this.body.position.y = -this.cg;
      wheels = model.wheels;
      this.triangles = model.triangles;
    }
    this.maps = tpl?.maps ?? { soft: this.mats.sidewallF.map!, medium: sidewallTexture(anisotropy, '#f5c518'), hard: sidewallTexture(anisotropy, '#f5f4ed'), intermediate: sidewallTexture(anisotropy, '#30ca67'), wet: sidewallTexture(anisotropy, '#3489ed') };
    if (tpl) {
      for (const key of ['sidewallF','sidewallR'] as const) {
        const source = tpl.mats[key], own = source.clone();
        own.map = this.maps.soft;
        this.mats[key] = own;
        this.swap.set(source, own);
      }
      for (const wheel of wheels) wheel.spin.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.material = this.swap.get(m.material as THREE.Material) ?? m.material;
      });
    }
    this.wallMaterials = [this.mats.sidewallF, this.mats.sidewallR];
    this.wheelParts = wheels;
    this.rearLight = this.mats.rainLight;
    this.bodyPivot.add(this.body);
    if (opts.cockpit ?? true) {
      // Kept out of the merged body: it moves. 0.43 m ahead of the helmet, over the open cockpit, face raked up towards the eye (column rises towards the driver).
      const hc = helmetCentre(p);
      this.steeringWheel = new SteeringWheel(hc.x + 0.43, 0.7 - this.cg, -0.3, this.mats.carbon, this.mats.rubber);
      this.steeringWheel.addHands(hc.x + 0.1, 0.6 - this.cg, this.mats.paint.color, this.mats.accent.color);
      this.bodyPivot.add(this.steeringWheel.root);
    } else this.steeringWheel = null;

    // Wheels hang off the root (unsprung): steered, then spun, by the simulation.
    const centres = [
      { bx: a, by: p.trackFront / 2, r: p.tyreFront.radius },
      { bx: a, by: -p.trackFront / 2, r: p.tyreFront.radius },
      { bx: -b, by: p.trackRear / 2, r: p.tyreRear.radius },
      { bx: -b, by: -p.trackRear / 2, r: p.tyreRear.radius },
    ];
    centres.forEach((c, i) => {
      const steer = new THREE.Group();
      steer.position.set(c.bx, c.r, -c.by);
      steer.add(wheels[i].fixed);
      const spin = wheels[i].spin;
      steer.add(spin);
      this.root.add(steer);
      this.steerGroups.push(steer);
      this.spinGroups.push(spin);
    });
  }

  /**
   * Cast this car's shadow from a few merged shadow-only meshes (body, and each wheel in its steer
   * frame) instead of its ~65 parts in every cascade. Same shadow shape; the spin of the wheels is
   * not shown in the shadow. For the player's (full) car.
   */
  mergeShadows(): void {
    const collect = (root: THREE.Object3D) => {
      const out: THREE.Mesh[] = [];
      root.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name !== 'shadow_merged') out.push(o as THREE.Mesh); });
      return out;
    };
    this.root.updateMatrixWorld(true);
    mergeShadowCasters(collect(this.body), this.bodyPivot);
    this.steerGroups.forEach((steer, i) => {
      mergeShadowCasters([...collect(this.wheelParts[i].spin), ...collect(this.wheelParts[i].fixed)], steer);
    });
  }

  /** Build the simplified opponent levels from this (full) car once. */
  async buildLods(): Promise<LodLevel[]> {
    if (!this.lods) {
      const lods = await buildCarLods(this.body, this.wheelParts);
      this.shadowGeometry = this.buildShadowGeometry(lods[0]);
      // Far level: wheels folded into the body, one mesh per material (≈ a third of the draw calls).
      const far = lods[lods.length - 1];
      lods[lods.length - 1] = this.flattenLevel(far);
      this.lods = lods;
    }
    return this.lods;
  }

  /** Shadow caster for opponents: LOD1 merged to one geometry in root space, car at rest. Template only. */
  shadowGeometry: THREE.BufferGeometry | null = null;

  /** A level with its wheels merged into the body (body frame = child of bodyPivot), car at rest. */
  private flattenLevel(lv: LodLevel): LodLevel {
    const { frame, pivot } = this.restFrame(lv);
    const meshes: THREE.Mesh[] = [];
    frame.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    const castShadow = meshes.some((m) => m.castShadow);
    const body = mergeByMaterialIn(meshes, pivot, castShadow);
    body.name = lv.body.name + '_flat';
    return { body, wheels: lv.wheels.map(() => ({ spin: new THREE.Group(), fixed: new THREE.Group() })), triangles: lv.triangles };
  }

  /** A scratch copy of a level's hierarchy posed at rest (the template car may be moving). */
  private restFrame(lv: LodLevel): { frame: THREE.Group; pivot: THREE.Group } {
    const frame = new THREE.Group();
    const pivot = new THREE.Group();
    pivot.position.y = this.cg;
    frame.add(pivot);
    pivot.add(lv.body.clone(true));
    lv.wheels.forEach((w, i) => {
      const steer = new THREE.Group();
      steer.position.copy(this.steerGroups[i].position);
      const spin = new THREE.Group(), fixed = new THREE.Group();
      spin.position.copy(this.wheelParts[i].spin.position); fixed.position.copy(this.wheelParts[i].fixed.position);
      spin.add(w.spin.clone(true)); fixed.add(w.fixed.clone(true));
      steer.add(spin, fixed);
      frame.add(steer);
    });
    frame.updateMatrixWorld(true);
    return { frame, pivot };
  }

  private buildShadowGeometry(lv: LodLevel): THREE.BufferGeometry {
    const { frame } = this.restFrame(lv);
    const meshes: THREE.Mesh[] = [];
    frame.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    return mergeForShadow(meshes, frame);
  }

  /**
   * Repaint this car. The materials stay the same objects (cars cloned from this one and its detail levels keep
   * pointing at them); only their maps and colours change.
   */
  setLivery(livery: Livery, anisotropy = 8, resolution = 2048): void {
    const next = createLiveryMaterials(anisotropy, livery, resolution);
    for (const key of ['body', 'pods', 'decalApex'] as const) {
      const mat = this.mats[key] as THREE.MeshPhysicalMaterial, from = next[key] as THREE.MeshPhysicalMaterial;
      mat.map?.dispose();
      mat.map = from.map;
    }
    for (const key of ['paint', 'accent', 'helmet'] as const) (this.mats[key] as THREE.MeshPhysicalMaterial).color.copy((next[key] as THREE.MeshPhysicalMaterial).color);
    for (const m of Object.values(next)) m.dispose();
  }

  /** Give this car the template's simplified levels (shared geometry, this car's livery). */
  attachLods(lods: readonly LodLevel[], shadowGeometry: THREE.BufferGeometry | null = null): void {
    if (this.levels.length) return;
    const full: THREE.Object3D[] = [this.body];
    this.wheelParts.forEach((w) => { full.push(...w.spin.children, ...w.fixed.children); });
    this.levels.push(full);
    for (const lv of lods) {
      const objs: THREE.Object3D[] = [];
      const body = lv.body.clone(true);
      body.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = this.swap.get(m.material as THREE.Material) ?? m.material; });
      this.bodyPivot.add(body);
      objs.push(body);
      lv.wheels.forEach((w, i) => {
        const sp = w.spin.clone(true), fx = w.fixed.clone(true);
        this.wheelParts[i].spin.add(sp);
        this.wheelParts[i].fixed.add(fx);
        objs.push(sp, fx);
      });
      for (const o of objs) o.visible = false;
      this.levels.push(objs);
    }
    this.detail = 0;
    if (shadowGeometry) {
      // One shadow-only caster instead of every visible part, in every cascade.
      this.root.traverse((o) => { o.castShadow = false; });
      this.root.add(shadowProxy(shadowGeometry));
    }
  }

  /** Visit each wheel's turning and fixed half. */
  eachWheelPart(visit: (part: THREE.Object3D) => void): void { for (const w of this.wheelParts) { visit(w.spin); visit(w.fixed); } }

  /** Phones: forget the full model of an opponent (it is never shown there). No-op until attachLods(). */
  dropFullModel(): void {
    if (!this.levels.length || !this.levels[0].length) return;
    this.setDetail(1);
    for (const o of this.levels[0]) o.removeFromParent();
    this.levels[0] = [];
  }

  /** Show one detail level (0 = full model). No-op until attachLods(). */
  setDetail(level: number): void {
    if (!this.levels.length) return;
    level = Math.max(0, Math.min(this.levels.length - 1, level));
    if (level === this.detail) return;
    for (const o of this.levels[this.detail]) o.visible = false;
    for (const o of this.levels[level]) o.visible = true;
    this.detail = level;
  }

  /**
   * Rear light. Real cars flash it while the energy-recovery system harvests (lifting or braking at
   * speed); otherwise it glows faintly here so the light reads as a part.
   */
  setRearLight(harvesting: boolean, dt: number): void {
    this.flashClock = harvesting ? (this.flashClock + dt * 4) % 1 : 0;
    this.rearLight.emissiveIntensity = harvesting && this.flashClock < 0.5 ? 3.2 : 0.12;
  }

  /** Apply an (interpolated) simulation snapshot. */
  update(s: VehicleSnapshot): void {
    applyBodyPose(this.root, s.x, s.y, 0, s.yaw, 0, 0);
    this.bodyPivot.position.y = this.cg + s.heave + this.lift;
    this.bodyPivot.rotation.set(s.roll, 0, -s.pitch, 'YZX');
    for (let i = 0; i < 4; i++) {
      this.steerGroups[i].rotation.y = s.wheelSteer[i];
      this.spinGroups[i].rotation.z = -s.wheelSpin[i];
    }
  }

  /** Swap in an authored GLB if one is present. Returns true when loaded. */
  async tryLoadGlb(url: string): Promise<boolean> {
    try {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      const gltf = await new GLTFLoader().loadAsync(url);
      const names = ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'];
      names.forEach((n, i) => {
        const node = gltf.scene.getObjectByName(n);
        if (node) {
          this.spinGroups[i].clear();
          node.position.set(0, 0, 0);
          this.spinGroups[i].add(node);
        }
      });
      gltf.scene.position.y = -this.cg;
      this.bodyPivot.remove(this.body);
      this.bodyPivot.add(gltf.scene);
      return true;
    } catch {
      return false;
    }
  }
}
