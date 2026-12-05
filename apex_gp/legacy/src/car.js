import * as THREE from 'three';

export function createCar(scene){
  const car=new THREE.Group();
  const carbon=new THREE.MeshStandardMaterial({color:0x151b22,metalness:0.35,roughness:0.45});
  const red=new THREE.MeshStandardMaterial({color:0xd9272e,metalness:0.25,roughness:0.38});
  const accent=new THREE.MeshStandardMaterial({color:0xd7ff3f,metalness:0.2,roughness:0.35});
  const tire=new THREE.MeshStandardMaterial({color:0x101214,roughness:0.95});
  const cockpit=new THREE.MeshStandardMaterial({color:0x070b10,metalness:0.4,roughness:0.2});
  function box(parent,mat,size,pos){const m=new THREE.Mesh(new THREE.BoxGeometry(...size),mat);m.position.set(...pos);m.castShadow=true;parent.add(m);return m;}
  // Nose and central chassis, car faces local -Z.
  box(car,red,[1.05,0.42,2.8],[0,0.42,-0.35]);
  box(car,carbon,[0.76,0.32,2.2],[0,0.48,1.1]);
  const nose=new THREE.Mesh(new THREE.ConeGeometry(0.48,2.2,4),red);nose.rotation.x=-Math.PI/2;nose.position.set(0,0.4,-2.45);nose.castShadow=true;car.add(nose);
  box(car,carbon,[4.0,0.16,0.48],[0,0.32,-3.05]);
  box(car,accent,[3.6,0.07,0.16],[0,0.43,-3.05]);
  box(car,carbon,[3.2,0.18,0.55],[0,0.75,2.35]);
  box(car,red,[2.7,0.12,0.5],[0,0.88,2.35]);
  // Cockpit and halo.
  const tub=new THREE.Mesh(new THREE.SphereGeometry(0.62,16,10),cockpit);tub.scale.set(0.75,0.55,1.2);tub.position.set(0,0.83,0.15);car.add(tub);
  const halo=new THREE.Mesh(new THREE.TorusGeometry(0.56,0.045,8,24,Math.PI),accent);halo.rotation.z=Math.PI;halo.position.set(0,1.1,0.0);car.add(halo);
  // Side pods.
  box(car,red,[0.75,0.48,1.55],[-0.88,0.43,0.65]);
  box(car,red,[0.75,0.48,1.55],[0.88,0.43,0.65]);
  // Wheels with axle orientation along X.
  const wheels=[], axles=[];
  for(const x of [-1.25,1.25]) for(const z of [-2.05,1.95]){
    const wheel=new THREE.Mesh(new THREE.CylinderGeometry(0.58,0.58,0.42,20),tire);
    const hub=new THREE.Group();hub.position.set(x,0.58,z);car.add(hub);
    if(z<0) axles.push(hub);
    wheel.rotation.z=Math.PI/2;wheel.castShadow=true;hub.add(wheel);wheels.push(wheel);
    const rim=new THREE.Mesh(new THREE.CylinderGeometry(0.28,0.28,0.435,16),new THREE.MeshStandardMaterial({color:0x737d86,metalness:0.8,roughness:0.25}));
    wheel.add(rim);
  }
  // Small mirrors.
  for(const x of [-0.85,0.85]) box(car,accent,[0.22,0.12,0.24],[x,1.0,-0.2]);
  car.position.y=0.12;scene.add(car);
  return {mesh:car,wheels,axles};
}
