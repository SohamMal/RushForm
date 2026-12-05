import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CarView } from './render/carView';
import { SceneRig } from './render/scene';
import { defaultCarParams } from './sim/factory';
import { createSnapshot } from './sim/world';

/**
 * Dev-only showroom for inspecting the car model (not part of the production build).
 * Query: az/el (degrees, az 0 = front-right side view), dist (m), tx (look-at x), quality.
 */
const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? v : d; };

const rig = new SceneRig(document.getElementById('game') as HTMLElement, 'high');
const params = defaultCarParams();
const car = new CarView(params, rig.maxAnisotropy);
rig.scene.add(car.root);
const snap = createSnapshot();
snap.wheelSteer[0] = snap.wheelSteer[1] = num('steer', 0);
car.update(snap);

const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshStandardMaterial({ color: 0x3a3c3f, roughness: 0.85 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
rig.scene.add(ground);

const target = new THREE.Vector3(num('tx', 0.3), num('ty', 0.45), 0);
const az = THREE.MathUtils.degToRad(num('az', 35)), el = THREE.MathUtils.degToRad(num('el', 14)), dist = num('dist', 7);
rig.camera.fov = num('fov', 35);
rig.camera.updateProjectionMatrix();
rig.camera.position.set(target.x + dist * Math.cos(el) * Math.cos(az), target.y + dist * Math.sin(el), target.z + dist * Math.cos(el) * Math.sin(az));
const controls = new OrbitControls(rig.camera, rig.renderer.domElement);
controls.target.copy(target);
controls.update();

(window as unknown as { carInfo: unknown }).carInfo = { triangles: car.triangles, rig };
const info = document.getElementById('info');
if (info) info.textContent += ` · ${car.triangles.toLocaleString()} triangles`;
rig.renderer.setAnimationLoop(() => { controls.update(); rig.render(); });
