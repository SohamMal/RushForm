import * as THREE from 'three';
import { wetHooks } from './wet';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Spray from Dudhsagar catching the light: drops that drift from the foot of the falls over the road and glint. */
export function sparkle(): THREE.Points {
  const N = 5200, pos = new Float32Array(N * 3), a = new Float32Array(N), g = new THREE.BufferGeometry();
  for (let i = 0; i < N; i++) { const near = i % 3 === 0; pos.set(near ? [1470 + Math.random() * 240, Math.random() * 14, -632 + Math.random() * 60] : [1660 + Math.random() * 190, Math.random() ** 1.6 * 70, -560 + Math.random() * 60], i * 3); a[i] = Math.random(); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aR', new THREE.BufferAttribute(a, 1));
  const u = { uT: { value: 0 } }, m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aR; uniform float uT; varying float vA; void main() { vec3 p = position; float t = fract(uT * 0.09 + aR); p.y = max(0.2, p.y + 5.0 - 12.0 * t); p.x += sin(uT * 0.7 + aR * 40.0) * 2.0; p.z -= 16.0 * t; vec4 q = modelViewMatrix * vec4(p, 1.0); vA = pow(max(0.0, sin(uT * (3.0 + 5.0 * aR) + aR * 90.0)), 6.0) * smoothstep(0.0, 0.15, t) * smoothstep(1.0, 0.8, t); gl_PointSize = clamp(150.0 / -q.z, 1.5, 7.0); gl_Position = projectionMatrix * q; }`,
    fragmentShader: 'varying float vA; void main() { vec2 c = gl_PointCoord - 0.5; float d = length(c); float s = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vec3(1.0, 0.95, 0.84) * s * vA * 1.6, 1.0); }' });
  wetHooks.push((_r, _s, _c, t) => { u.uT.value = t; }); const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 6; return o;
}
/** Falls on the far wall of the Malshej valley, dropping from the rim into the depth. */
export function valleyFalls(): [THREE.Vector3[], THREE.Vector3, number][] {
  return [[545, 9], [640, 15], [655, 7], [742, 10]].map(([x, w]) => { const path: THREE.Vector3[] = []; for (let i = 0; i <= 24; i++) { const t = i / 24; path.push(V(x + 5 * Math.sin(t * 5 + x), 2 - 124 * t, -1106 + 50 * t ** 0.7)); } return [path, V(1, 0, 0), w]; });
}
