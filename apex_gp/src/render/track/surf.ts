import * as THREE from 'three';
import type { CityKit } from './cityKit';
import { chainShaderPatch } from './shaderPatch';

/** The surf on Rio's beach (visual only). Mumbai's sea in seaside.ts mirrors that city's own baked sunset, so the two are separate. */

/** Seconds, shared by every moving part of the sea. */
const clock = { value: 0 };
const tick = () => { clock.value = (performance.now() / 1000) % 3600; };

/**
 * Rolling water on the driver's left from s0 to s1. `shore(s)` is the distance from the centreline at which
 * the water begins; the swell fades into the flat sea `reach` metres further out.
 */
export function swell(k: CityKit, s0: number, s1: number, shore: (s: number) => number, reach = 170): THREE.Mesh {
  const across = [0, 2, 4, 6.5, 9, 12, 15, 18.5, 22, 26, 30, 35, 40, 46, 53, 61, 70, 82, 96, 112, 130, reach], step = 5, n = Math.ceil((s1 - s0) / step), W = across.length;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], info: number[] = [], out: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = s0 + (s1 - s0) * i / n, a = shore(s), p0 = k.track.poseAt(s, a), p1 = k.track.poseAt(s, a + 1), ends = Math.min(1, (s - s0) / 60, (s1 - s) / 60);
    for (const d of across) {
      const p = k.track.poseAt(s, a + d);
      pos.push(p.x, 0, -p.y); nor.push(0, 1, 0); uv.push(p.x / 23, -p.y / 23); info.push(d, s, Math.max(0, ends) * (1 - THREE.MathUtils.smoothstep(d, reach * 0.45, reach)));
      out.push(p1.x - p0.x, -(p1.y - p0.y));
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < W - 1; j++) { const a = i * W + j; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aSea', new THREE.Float32BufferAttribute(info, 3)); g.setAttribute('aOut', new THREE.Float32BufferAttribute(out, 2)); g.setIndex(idx);
  const m = new THREE.MeshStandardMaterial({ color: 0x2b7f92, roughness: 0.28, metalness: 0.15, side: THREE.DoubleSide, emissive: 0x0d3a46, emissiveIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -12 });
  chainShaderPatch(m, 'swell', (sh) => {
    sh.uniforms.uSea = clock;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aSea; attribute vec2 aOut; uniform float uSea; varying vec3 vSea; varying vec2 vAt;
        float seaRoll(float d, float s, float t) {
          float bend = sin(s * 0.021) * 2.2 + sin(s * 0.0083 + 1.0) * 3.0;
          float a = 0.5 + 0.5 * sin(d * 0.21 + t * 1.1 + bend), b = 0.5 + 0.5 * sin(d * 0.37 + t * 1.5 - s * 0.05 + 2.0);
          float gust = 0.65 + 0.35 * sin(s * 0.013 - t * 0.21);
          return (pow(a, 3.0) * 2.0 * gust + b * 0.3) * smoothstep(-6.0, 12.0, d);
        }`)
      .replace('#include <beginnormal_vertex>', `
        float seaH = seaRoll(aSea.x, aSea.y, uSea), seaD = (seaRoll(aSea.x + 0.7, aSea.y, uSea) - seaH) / 0.7 * aSea.z;
        vec3 objectNormal = normalize(vec3(-aOut.x * seaD, 1.0, -aOut.y * seaD));`)
      .replace('#include <begin_vertex>', `
        float tide = 0.42 + 0.22 * sin(uSea * 0.13);
        vec3 transformed = position; transformed.y = 0.1 + (tide + seaH) * aSea.z;
        vSea = vec3(aSea.x, aSea.y, seaH * aSea.z); vAt = position.xz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uSea; varying vec3 vSea; varying vec2 vAt;
        float seaHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float seaNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(seaHash(i), seaHash(i + vec2(1, 0)), f.x), mix(seaHash(i + vec2(0, 1)), seaHash(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float ripple = seaNoise(vAt * 0.55 + uSea * 0.5) * 0.6 + seaNoise(vAt * 1.9 - uSea * 0.7) * 0.4;
        float crest = smoothstep(0.95, 1.8, vSea.z + (ripple - 0.5) * 0.9);
        float wash = (1.0 - smoothstep(1.0, 9.0 + 3.0 * sin(uSea * 0.9 + vSea.y * 0.05), vSea.x)) * smoothstep(0.32, 0.62, ripple);
        float streak = smoothstep(0.66, 0.82, ripple) * 0.35 * (1.0 - smoothstep(30.0, 90.0, vSea.x));
        float seaFoam = clamp(max(max(crest, wash), streak), 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.75 + 0.5 * ripple) + vec3(0.02, 0.07, 0.07) * vSea.z, vec3(0.93, 0.95, 0.94), seaFoam * 0.92);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.95, seaFoam);');
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'swell'; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.onBeforeRender = tick;
  return mesh;
}
