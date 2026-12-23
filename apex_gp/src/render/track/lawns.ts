import * as THREE from 'three';
import type { CityKit } from './cityKit';
import { airU } from './realKit';
import { chainShaderPatch } from './shaderPatch';

/** Worn city grass beside the road: [from, to, side, nearest, farthest metres from the centreline]. */
export function lawns(k: CityKit, areas: readonly (readonly [number, number, 1 | -1, number, number])[]): THREE.Mesh {
  const pos: number[] = [], at = (s: number, l: number) => { const p = k.track.poseAt(s, l); return [p.x, 0.08, -p.y] as const; };
  for (const [s0, s1, side, l0, l1] of areas) for (let s = s0; s < s1; s += 6) for (let l = l0; l < l1; l += 6) {
    const a = at(s, side * l), b = at(Math.min(s1, s + 6), side * l), c = at(Math.min(s1, s + 6), side * Math.min(l1, l + 6)), d = at(s, side * Math.min(l1, l + 6));
    if (![a, b, c, d].every((p) => k.distance(p[0], p[2]) > k.B + 1)) continue;
    pos.push(...(side > 0 ? [...a, ...b, ...c, ...a, ...c, ...d] : [...a, ...c, ...b, ...a, ...d, ...c]));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const m = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.4, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  chainShaderPatch(m, 'city-lawn', (sh) => {
    sh.uniforms.uNoise = airU.uNoise;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vWp; uniform sampler2D uNoise;').replace('#include <map_fragment>', `#include <map_fragment>
      { vec4 a = texture2D(uNoise, vWp.xz / 71.0), b = texture2D(uNoise, vWp.xz / 13.0), c = texture2D(uNoise, vWp.xz / 1.9); float near = 1.0 / (1.0 + length(vViewPosition) / 30.0);
        vec3 grass = mix(vec3(0.070, 0.125, 0.030), vec3(0.150, 0.165, 0.050), smoothstep(0.35, 0.7, a.r * 0.6 + b.g * 0.4)); grass *= 0.8 + 0.4 * b.r + near * (c.g - 0.5) * 1.3;
        float bare = smoothstep(0.66, 0.78, a.b * 0.7 + b.b * 0.3); diffuseColor.rgb = mix(grass, vec3(0.235, 0.165, 0.105) * (0.8 + 0.4 * b.a), bare * 0.85); }`);
  });
  const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.name = 'lawns'; return o;
}
