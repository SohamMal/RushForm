import * as THREE from 'three';
import type { Race } from '../sim/race/race';

/** Original track support coupe. Lamps share materials and geometry. */
export class SafetyCar {
  readonly root=new THREE.Group();
  private readonly lamps = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()];
  constructor() {
    this.root.name='Race control car';
    const shell=new THREE.MeshStandardMaterial({color:0xe1cc32,metalness:0.35,roughness:0.43});
    const glass=new THREE.MeshStandardMaterial({color:0x203344,roughness:0.26});
    const rubber=new THREE.MeshStandardMaterial({color:0x161719});
    const body=(x:number,y:number,z:number,l:number,h:number,w:number,mat:THREE.Material)=>{
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(l,h,w),mat);
      mesh.position.set(x,y,z);this.root.add(mesh);return mesh;
    };
    body(0,0.55,0,4.5,0.57,1.92,shell);
    body(-0.17,1.04,0,2.52,0.52,1.65,glass);
    body(-0.25,1.33,0,1.96,0.10,1.69,shell);
    const windscreen=body(1.01,0.99,0,0.54,0.45,1.60,glass);
    windscreen.rotation.z=-0.50;
    const wheel=new THREE.CylinderGeometry(0.35,0.35,0.24,14);
    for (const x of [-1.45,1.38]) for(const z of [-0.88,0.88]){
      const mesh=new THREE.Mesh(wheel,rubber);mesh.position.set(x,0.35,z);mesh.rotation.x=Math.PI/2;this.root.add(mesh);
    }
    for(const [i,z] of [-0.4,0.4].entries())body(-0.15,1.46,z,0.32,0.16,0.64,this.lamps[i]);
    this.root.visible=false;
  }
  update(r:Race|null) {
    this.root.visible=!!r && !r.control.paceCarInGarage && (r.control.flag==='safety'||r.control.flag==='restart');
    if(!r || !this.root.visible)return;
    const p=r.player.sim.track.poseAt(r.control.paceDistance,r.control.paceLateral);
    this.root.position.set(p.x,0,-p.y);this.root.rotation.y=p.heading;
    const blink=Math.floor(r.time*5)%2;
    this.lamps.forEach((m,i)=>m.color.setHex(i===blink?0xffb000:0x693700));
  }
}
