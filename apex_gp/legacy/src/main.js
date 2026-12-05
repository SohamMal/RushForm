import * as THREE from 'three';
import {createTrack} from './track.js';
import {createCar} from './car.js';
import {createVehicleState,stepVehicle,resolveWall} from './physics.js';
import {updateHUD,flashFlag} from './ui.js';

const container=document.getElementById('game');
const scene=new THREE.Scene();
scene.background=new THREE.Color(0x9db6c7);
scene.fog=new THREE.Fog(0x9db6c7,180,390);

const camera=new THREE.PerspectiveCamera(62,innerWidth/innerHeight,0.1,700);
camera.position.set(0,8,15);
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
container.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xdcecff,0x52634b,2.0));
const sun=new THREE.DirectionalLight(0xfff2d8,2.5);sun.position.set(-80,130,60);sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-170;sun.shadow.camera.right=170;sun.shadow.camera.top=170;sun.shadow.camera.bottom=-170;scene.add(sun);

const track=createTrack(scene);
const car=createCar(scene);
const start=track.start.clone();
const startYaw=Math.atan2(-track.tangent.x,-track.tangent.z);
let state=createVehicleState(start,startYaw);
let cameraMode=0,lap=1,lapStart=0,lastLap=NaN,bestLap=NaN,sessionStart=performance.now()/1000;
// lapProgress is signed track distance (in laps) covered since the line was last
// crossed; reversing subtracts from it, so a lap only counts after a full circuit.
let previousT=null,hasStarted=false,lapProgress=0;
const LAP_MIN_PROGRESS=0.9;
const keys=new Set();
window.addEventListener('keydown',e=>{
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();
  keys.add(e.key.toLowerCase());
  if(e.repeat)return;
  if(e.key.toLowerCase()==='c')cameraMode=(cameraMode+1)%2;
  if(e.key.toLowerCase()==='r')resetCar();
});
window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
window.addEventListener('blur',()=>keys.clear());
function resetCar(){
  state=createVehicleState(start,startYaw);lap=1;lapStart=elapsed;lastLap=NaN;previousT=null;hasStarted=false;lapProgress=0;
  flashFlag('CAR RESET');
}
function input(){
  return {
    throttle:(keys.has('w')||keys.has('arrowup'))?1:0,
    brake:(keys.has('s')||keys.has('arrowdown'))?1:0,
    steer:(keys.has('a')||keys.has('arrowleft')?-1:0)+(keys.has('d')||keys.has('arrowright')?1:0),
    handbrake:keys.has(' ')
  };
}
const clock=new THREE.Clock();
let elapsed=0;
function animate(){
  requestAnimationFrame(animate);
  const raw=clock.getDelta(),dt=Math.min(raw,0.04);elapsed+=dt;
  const substeps=Math.max(1,Math.ceil(dt/(1/120))),h=dt/substeps;
  for(let i=0;i<substeps;i++){
    const near=track.nearest(state);
    stepVehicle(state,input(),h,near.onRoad);
    resolveWall(state,track.nearest(state),track.wallOffset);
  }
  const near=track.nearest(state);
  // Off-road drag and gentle recovery of lateral slip.
  if(!near.onRoad) state.speed*=Math.pow(0.994,dt*60);
  car.mesh.position.set(state.x,0.12,state.z);
  car.mesh.rotation.y=state.yaw;
  for(const axle of car.axles) axle.rotation.y=state.steer;
  for(const wheel of car.wheels) wheel.rotateY(-state.speed*dt/0.58);

  const speed=Math.abs(state.speed);
  const forward=new THREE.Vector3(-Math.sin(state.yaw),0,-Math.cos(state.yaw));
  if(cameraMode===0){
    const desired=new THREE.Vector3(state.x,state.meshY||0,state.z).addScaledVector(forward,-10-speed*0.12).add(new THREE.Vector3(0,5.1+speed*0.025,0));
    camera.position.lerp(desired,1-Math.exp(-9*dt));
    const look=new THREE.Vector3(state.x,0.7,state.z).addScaledVector(forward,5+speed*0.07);
    camera.lookAt(look);
  }else{
    const desired=new THREE.Vector3(state.x,65,state.z+0.01);
    camera.position.lerp(desired,1-Math.exp(-3*dt));camera.lookAt(state.x,0,state.z);
  }

  // Track progress and start/finish crossing. Require meaningful movement and a
  // near-complete circuit, so reversing over the line cannot count as a lap.
  if(speed>3) hasStarted=true;
  if(previousT!==null){
    let diff=near.t-previousT;
    if(diff < -0.5) diff+=1; else if(diff > 0.5) diff-=1;
    lapProgress+=diff;
    if(hasStarted && diff>0.0001 && near.t<0.08 && previousT>0.92 && lapProgress>=LAP_MIN_PROGRESS){
      const now=elapsed-lapStart;lastLap=now;if(!Number.isFinite(bestLap)||now<bestLap)bestLap=now;
      lap++;lapStart=elapsed;flashFlag('LAP COMPLETE');hasStarted=false;lapProgress=near.t;
    }
  }
  previousT=near.t;
  const gear=state.speed < -0.05?'R':speed<1?'N':String(Math.min(8,Math.max(1,Math.floor(speed/11)+1)));
  updateHUD({speed:state.speed,lap,last:lastLap,best:bestLap,session:elapsed,gear});
  renderer.render(scene,camera);
}
animate();

window.addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));
});
