import * as THREE from 'three';
import { chainShaderPatch } from './shaderPatch';

/**
 * Real shaping light from a few nearby lamps (visual only). Low graphics has no local lights, and an even glow makes
 * everything look like plastic; this works out light, shade, sheen and glints for each lamp in the surface's own shader.
 */
export interface Lamps { at: { value: THREE.Vector3[] }; colour: { value: THREE.Color[] }; fill: { value: THREE.Color } }
export const lamps = (at: THREE.Vector3[], colour: [number, number, number][], fill: [number, number, number]): Lamps => ({ at: { value: at }, colour: { value: colour.map((c) => new THREE.Color(...c)) }, fill: { value: new THREE.Color(...fill) } });

/** Plain colours under the same lamps; they share one material per kind, so many small things draw together. */
export function lampPaints(set: Lamps): (color: number, rough?: number, metal?: boolean) => THREE.MeshStandardMaterial {
  const made = new Map<string, THREE.MeshStandardMaterial>(), base = new Map<boolean, THREE.MeshStandardMaterial>();
  return (color, _rough = 0.85, metal = false) => {
    const key = `${color}${metal}`; let m = made.get(key); if (m) return m;
    let b = base.get(metal); if (!b) base.set(metal, (b = lampLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: metal ? 0.36 : 0.85, metalness: metal ? 0.55 : 0, side: THREE.DoubleSide }), set, metal ? 'metal' : 'cloth')));
    m = new THREE.MeshStandardMaterial({ color }); m.userData.tint = { mat: b, color: new THREE.Color(color) }; made.set(key, m); return m;
  };
}

/** `murti` also gives each part of the sculpture its own stuff: skin, silk, velvet, ivory, petals, chased gold. */
export function lampLit(m: THREE.MeshStandardMaterial, set: Lamps, kind: 'cloth' | 'metal' | 'murti' = 'cloth'): THREE.MeshStandardMaterial {
  const n = set.at.value.length, murti = kind === 'murti';
  chainShaderPatch(m, `lampLit-${kind}-${n}`, (sh) => {
    Object.assign(sh.uniforms, { uLampAt: set.at, uLampC: set.colour, uLampFill: set.fill });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n varying vec3 vLampP; ${murti ? 'attribute float aPart; varying float vPart; varying vec3 vFig;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n vLampP = (modelMatrix * vec4(transformed, 1.0)).xyz; ${murti ? 'vPart = aPart; vFig = position;' : ''}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n varying vec3 vLampP; uniform vec3 uLampAt[${n}], uLampC[${n}], uLampFill; ${murti ? 'varying float vPart; varying vec3 vFig;' : ''}
      float lampHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 N = normalize(normal * mat3(viewMatrix)), E = normalize(cameraPosition - vLampP), A = diffuseColor.rgb; float gloss = ${kind === 'metal' ? '46.0' : '12.0'}, shine = ${kind === 'metal' ? '0.9' : '0.03'}, metal = ${kind === 'metal' ? '1.0' : '0.0'}, wrap = 0.10, fuzz = 0.0, near = 1.0 - smoothstep(30.0, 75.0, length(vViewPosition));
        ${murti ? `if (vPart < 1.5) { gloss = 20.0; shine = 0.10; wrap = 0.20; A *= vec3(0.80, 0.74, 0.70); } // painted plaster skin, softly polished
        else if (vPart < 2.5) { gloss = 18.0; shine = 0.30; wrap = 0.06; // silk with small gold butis woven in
          vec2 q = vec2(atan(abs(vFig.x) - 0.02, 3.1 - vFig.y) * 9.0, length(vec2(vFig.x, 3.1 - vFig.y)) * 5.2); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 c = fract(q) - 0.5; float r = length(c), petal_ = 0.17 + 0.06 * cos(atan(c.y, c.x) * 5.0);
          float buti = (1.0 - smoothstep(petal_ - 0.03, petal_ + 0.03, r)) * step(A.r, A.g) * near; A = mix(A, vec3(0.80, 0.50, 0.12), buti * 0.9); metal = buti; shine += buti * 0.5; }
        else if (vPart < 3.5) { gloss = 9.0; shine = 0.04; fuzz = 0.55; if (A.g > 0.28) { metal = 1.0; shine = 0.7; gloss = 30.0; float z = sin(vFig.x * 150.0) * sin(vFig.y * 150.0); A *= 1.0 + 0.35 * z * near; } }
        else if (vPart < 4.5) { gloss = 60.0; shine = 0.35; wrap = 0.2; }
        else if (vPart < 5.5) { wrap = 0.2; vec3 g = vFig * 85.0; A *= 0.72 + 0.5 * (0.5 + 0.5 * sin(g.x) * sin(g.y) * sin(g.z + 1.0)); }
        else { metal = 1.0; gloss = 54.0; shine = 1.0; if (A.r > A.g * 3.0) { metal = 0.0; gloss = 120.0; shine = 1.4; } else { vec3 g = vFig * 96.0; N = normalize(N + 0.20 * near * vec3(cos(g.x) * sin(g.y), cos(g.y) * sin(g.z + g.x * 0.5), cos(g.z) * sin(g.x))); } }` : ''}
        vec3 lit = uLampFill * (0.6 + 0.4 * N.y), spark = vec3(0.0);
        for (int i = 0; i < ${n}; i++) { vec3 d = uLampAt[i] - vLampP; float dist = length(d), fall = 1.0 / (1.0 + dist * dist * 0.006); d /= dist; float nl = dot(N, d), w = max((nl + wrap) / (1.0 + wrap), 0.0);
          lit += uLampC[i] * fall * mix(vec3(w), vec3(pow(w, 0.75), w, pow(w, 1.25)), wrap * 2.0); vec3 H = normalize(d + E); spark += uLampC[i] * fall * pow(max(dot(N, H), 0.0), gloss) * shine * step(0.0, nl) * (1.0 + gloss * 0.03); }
        // Gold shows the room: dark cloth low down, warm lamps above, broken into streaks.
        vec3 R = reflect(-E, N); float band = 0.5 + 0.5 * sin(R.x * 9.0 + R.y * 6.0 + 1.3 * sin(R.z * 5.0)); vec3 room = mix(vec3(0.05, 0.014, 0.010), vec3(0.95, 0.62, 0.32), smoothstep(-0.25, 0.85, R.y) * (0.35 + 0.65 * band * band));
        float edge = pow(1.0 - max(dot(N, E), 0.0), 3.0); diffuseColor.rgb = A;
        totalEmissiveRadiance += A * lit * mix(1.0, 0.34, metal) + A * room * metal * 0.95 + spark * mix(vec3(1.0), A * 1.6, metal) + A * fuzz * edge * uLampC[0] * 1.6; }`);
  });
  return m;
}
