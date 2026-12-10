import * as T from 'three';
import { loft } from './geom';
import type { CarMaterials } from './materials';
import type { CarModel } from './agp26Model';
import type { VehicleParams } from '../../sim/vehicle/params';

/** H-01 enclosed-wheel prototype. Coordinates are metres, nose toward +X. */
export function buildH01(p: VehicleParams, mats: CarMaterials): CarModel {
  const body = new T.Group();
  body.name = 'H-01 Alpine prototype';
  const finish = (color: number) => new T.MeshStandardMaterial({color, metalness:0.58, roughness:0.29});
  const blue=finish(0x244885), cyan=finish(0x16709d), pearl=finish(0xeae9db), lime=finish(0xd0ee28);
  const glass=new T.MeshPhysicalMaterial({color:0x253c48,metalness:0.34,roughness:0.13,transparent:true,opacity:0.68,depthWrite:false});
  function add(geometry:T.BufferGeometry, material:T.Material,x=0,y=0,z=0) {
    const part=new T.Mesh(geometry,material); part.position.set(x,y,z); part.castShadow=true; body.add(part); return part;
  }
  type Station=[number,number,number,number];
  function shell(stations:Station[], material:T.Material,z=0) {
    add(loft(stations.map(([x,yb,yt,wm])=>({x,yb,yt,wm,wt:wm*0.7,wb:wm*0.82})),{ring:32,stations:44}),material,0,0,z);
  }
  shell([[2.27,.09,.19,.61],[1.78,.10,.31,.69],[.83,.11,.53,.52],[.1,.13,.59,.48],[-.95,.13,.65,.55],[-2.14,.15,.48,.78]],blue);
  shell([[1.10,.43,.48,.11],[.63,.47,.72,.31],[.12,.50,.94,.38],[-.49,.52,.90,.35],[-1.12,.54,.62,.15]],glass);
  shell([[.26,.90,.94,.17],[-.12,.93,.98,.25],[-.49,.87,.94,.22],[-1.35,.54,.72,.10]],pearl);
  for(const side of [-1,1]) {
    shell([[2.20,.12,.29,.10],[1.63,.43,.77,.205],[1.18,.51,.74,.22],[.65,.21,.47,.18],[-.12,.19,.42,.15],[-.84,.37,.60,.18],[-1.48,.49,.79,.23],[-2.06,.23,.61,.18]],blue,side*.83);
    shell([[2.26,.08,.12,.12],[1.68,.09,.16,.22],[.85,.11,.22,.19],[-.22,.12,.23,.16],[-1.35,.14,.32,.18],[-2.12,.18,.34,.14]],cyan,side*.80);
    const stripe=new T.CatmullRomCurve3([[.02,.94,.27],[-.38,.80,.45],[-.86,.61,.69],[-1.38,.79,.87],[-1.77,.72,.98]].map(([x,y,z])=>new T.Vector3(x,y,side*z)));
    add(new T.TubeGeometry(stripe,26,.052,6,false),lime);
    add(new T.BoxGeometry(.12,.30,.06),mats.carbon,-1.86,.72,side*.65);
    add(new T.BoxGeometry(.52,.27,.035),blue,-1.95,.89,side*1.02);
    add(new T.BoxGeometry(.035,.28,.039),mats.rainLight,-2.075,.41,side*.88);
    const light=new T.CatmullRomCurve3([[2.19,.20,.70],[2.02,.31,.82],[1.81,.48,.88]].map(([x,y,z])=>new T.Vector3(x,y,side*z)));
    add(new T.TubeGeometry(light,12,.015,6,false),new T.MeshBasicMaterial({color:0xd7f7ff}));
  }
  add(new T.BoxGeometry(.37,.055,2.04),mats.carbon,-1.96,.91);
  add(new T.BoxGeometry(.36,.045,1.92),mats.carbon,2.09,.077);
  const wheels=Array.from({length:4},(_,i)=>{
    const spin=new T.Group(), fixed=new T.Group(), radius=(i<2?p.tyreFront:p.tyreRear).radius;
    const tire=new T.Mesh(new T.CylinderGeometry(radius,radius,.27,36),mats.rubber);
    tire.rotation.x=Math.PI/2; tire.castShadow=true; spin.add(tire);
    const rim=new T.Mesh(new T.CylinderGeometry(radius*.68,radius*.68,.28,14),mats.carbon);
    rim.rotation.x=Math.PI/2; spin.add(rim);
    return {spin,fixed};
  });
  let triangles=0;
  for(const group of [body,...wheels.map(w=>w.spin)]) group.traverse(o=>{
    if(o instanceof T.Mesh) triangles+=(o.geometry.index?.count ?? o.geometry.attributes.position.count)/3;
  });
  return {body,wheels,triangles};
}
