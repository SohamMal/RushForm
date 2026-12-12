import * as THREE from 'three';
import { Rng } from '../sim/math/rng';

/** One camera-local batch of falling streaks, animated on the GPU. */
export class Rain {
  private readonly material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { clock: { value: 0 }, strength: { value: 0 } },
    vertexShader: `
      uniform float clock;
      attribute float tip;
      void main() {
        vec3 p = position;
        p.y = mod(p.y - clock * 18., 20.) - 5. + tip * 0.38;
        p.x += tip * 0.055;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `
      uniform float strength;
      void main() { gl_FragColor = vec4(0.74, 0.82, 0.9, strength * 0.52); }`
  });
  readonly mesh: THREE.LineSegments;
  constructor() {
    const pos = [], tips = [];
    const rng = new Rng(1100); // seeded, so the rain looks the same in every session and screenshots can be compared
    for (let i=0; i<1100; i++) {
      const x = (rng.next()-0.5)*46, y = rng.next()*20, z=(rng.next()-0.5)*46;
      pos.push(x,y,z,x,y,z); tips.push(0,1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
    geometry.setAttribute('tip', new THREE.Float32BufferAttribute(tips,1));
    this.mesh = new THREE.LineSegments(geometry,this.material);
    this.mesh.name = 'Race rain';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }
  update(water:number, time:number, camera:THREE.Camera) {
    this.mesh.visible = water > 0.015;
    if (!this.mesh.visible) return;
    this.mesh.position.set(camera.position.x, camera.position.y, camera.position.z);
    this.material.uniforms.clock.value = time;
    this.material.uniforms.strength.value = water;
  }
}
