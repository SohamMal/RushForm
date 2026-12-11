import * as THREE from 'three';
import type { TrackModel } from '../sim/track/trackModel';
import type { Race } from '../sim/race/race';

/** Repeated suit, visor, wheel-gun and tyre shapes share one draw per geometry. */
export class PitCrew {
  readonly root = new THREE.Group();
  private readonly crew = new THREE.Group();
  private readonly dummy = new THREE.Object3D();
  private readonly blocks = this.batch(new THREE.BoxGeometry(), 100);
  private readonly helmets = this.batch(new THREE.SphereGeometry(1, 12, 8), 8);
  private readonly wheels = this.batch(new THREE.TorusGeometry(0.27, 0.10, 8, 20), 8);
  private last = -1;
  private lastBox = NaN;
  constructor(private readonly track: TrackModel) {
    this.root.name = 'pit-box';
    this.crew.name = 'tyre-crew';
    this.crew.add(this.blocks, this.helmets, this.wheels);
    this.root.add(this.crew);
    const markings = this.batch(new THREE.BoxGeometry(), 14);
    this.root.add(markings);
    let i = 0;
    const mark = (s:number, lat:number, length:number, width:number, colour:number) => {
      const p = track.poseAt(s, lat);
      this.part(markings, i++, p.x, 0.025, -p.y, length, 0.025, width, colour, p.heading);
    };
    const lane = -track.def.barrierOffset - 7;
    for (const side of [-1,1]) {
      mark(-190, lane + side * 1.9, 6.2, 0.14, 0xffe54a);
      mark(-190 + side * 3, lane, 0.18, 3.8, 0xffe54a);
    }
    for (let j=0;j<8;j++) mark(-387+j*7, -8-j*3, 3.5, 0.35, 0xffdf49);
    markings.count = i;
    this.root.visible = false;
  }
  private batch(geo:THREE.BufferGeometry, max:number) {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({roughness:0.75}), max);
    m.frustumCulled = false;
    return m;
  }
  private part(m:THREE.InstancedMesh, i:number, x:number,y:number,z:number,
               w:number,h:number,d:number, colour:number, yaw=0, lean=0) {
    const t = this.dummy;
    t.position.set(x,y,z); t.rotation.set(lean,yaw,0,'YXZ'); t.scale.set(w,h,d); t.updateMatrix();
    m.setMatrixAt(i,t.matrix); m.setColorAt(i,new THREE.Color(colour));
  }
  update(r:Race|null) {
    this.root.visible = !!r?.player.stint;
    if (!r || !this.root.visible || r.time === this.last) return;
    const s = this.track.deltaS(0,r.player.sim.s);
    this.crew.visible = Math.abs(s + 190) < 450;
    if (!this.crew.visible) return;
    const workerCar = r.player.inPit ? r.player : r.cars.find(c => c.stint?.phase === 'Changing tyres') ?? r.player;
    const box = -190 + workerCar.index*6;
    const changing = workerCar.stint?.phase === 'Changing tyres';
    if (box === this.lastBox && this.last >= 0 && (!changing && this.crew.userData.idle || r.time-this.last < 0.04 && r.time>=this.last)) return;
    this.last = r.time; this.lastBox = box; this.crew.userData.idle = !changing;
    const pose = this.track.poseAt(box,-this.track.def.barrierOffset-7);
    this.crew.position.set(pose.x,0,-pose.y); this.crew.rotation.y=pose.heading;
    const progress = changing ? workerCar.stint!.serviceFraction : 0;
    const reach = Math.min(1,progress*8,(1-progress)*8);
    let b=0,h=0,w=0;
    for (const axle of [-1.65,1.65]) for (const side of [-1,1]) {
      for (const carrier of [false,true]) {
        const x=axle+(carrier?0.72:0), z=side*((carrier?3.1:2.55)-reach*0.92);
        const y=0.78-reach*0.16, suit=carrier?0x145b80:0x168ba3;
        for (const leg of [-0.11,0.11]) {
          this.part(this.blocks,b++,x+leg,0.25,z,0.15,0.45,0.2,0x182936);
          this.part(this.blocks,b++,x+leg,0.08,z-side*0.09,0.19,0.13,0.34,0x10171c);
        }
        this.part(this.blocks,b++,x,y,z,0.42,0.56,0.30,suit,0,-side*0.27);
        this.part(this.helmets,h++,x,y+0.42,z-side*0.1,0.20,0.21,0.19,0xe0eef1);
        this.part(this.blocks,b++,x,y+0.43,z-side*0.25,0.31,0.095,0.065,0x182231);
        for (const arm of [-0.22,0.22])
          this.part(this.blocks,b++,x+arm,y-0.01,z-side*0.2,0.12,0.14,0.44,suit,0,-side*0.35);
        if (carrier) this.part(this.wheels,w++,x,0.39,z-side*(0.43+reach*0.22),1,1,1.6,0x181a1b);
        else this.part(this.blocks,b++,x+0.16,y-0.13,z-side*0.52,0.15,0.13,0.38,0xf4bb36);
      }
    }
    for (const [mesh,count] of [[this.blocks,b],[this.helmets,h],[this.wheels,w]] as const) {
      mesh.count=count; mesh.instanceMatrix.needsUpdate=true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
    }
  }
}
