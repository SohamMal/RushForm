import * as THREE from 'three';
import type { TrackModel } from '../../sim/track/trackModel';
import { tileableFbm } from '../proceduralNoise';
import { chainShaderPatch } from './shaderPatch';
import { SweepBuilder } from './sweep';

/**
 * Trackside grass between the road edge and the barrier, as in the F1 25 reference shots
 * (docs/graphics/reference): circuit grass is not one flat green. It has
 *  - mowing stripes running PARALLEL to the track, alternating lighter/darker (the cut catches the
 *    light differently), ~2.6 m wide;
 *  - dry, yellower patches tens of metres across, and smaller clumps;
 *  - a worn, dusty band right next to the asphalt where cars run wide and rubber dust settles.
 *
 * Purely visual: the physics surface is still `runoffSurface` (grass). One mesh, one draw call.
 * The pattern is done in the fragment shader from the across-track distance (uv.y, in metres/12.5)
 * and the world position (macro noise texture), so no large textures and no visible tiling.
 */

/** Lawn tile length (m), shared with the ground's lawn texture so the blade detail matches. */
const TILE = 12.5;
/** Width of one mowing stripe (m). */
const STRIPE = 3.6;
/**
 * Warm, lighter tint for circuit grass (reference grass is a sun-bleached yellow-green, ours read
 * as deep lawn green). trackView applies the same tint to the ground plane so they match at the wall.
 */
export const GRASS_TINT = new THREE.Color(1.24, 1.13, 0.76);

function noiseTexture(): THREE.DataTexture {
  const n = 128, a = tileableFbm(n, 4, 4, 141), b = tileableFbm(n, 16, 3, 142);
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    data[i * 4] = a[i] * 255; data[i * 4 + 1] = b[i] * 255; data[i * 4 + 2] = 0; data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/** `groundLawn`: the ground's lawn texture; cloned here (same image, its own repeat). */
export function buildVerge(track: TrackModel, groundLawn: THREE.Texture, tint: THREE.Color = GRASS_TINT, paved = false): THREE.Mesh {
  const half = track.def.width / 2, B = track.def.barrierOffset;
  const lat0 = half + 0.4, lat1 = B - 0.02;
  const b = new SweepBuilder(track);
  // Several lateral bands, each clipped on its own: inside a tight corner the outer bands fold
  // back over the circuit and are dropped, while the inner ones (close to the road) survive.
  const bands = Math.max(1, Math.ceil((lat1 - lat0) / 5));
  for (const side of [1, -1] as const) {
    for (let k = 0; k < bands; k++) {
      const la = lat0 + ((lat1 - lat0) * k) / bands, lb = lat0 + ((lat1 - lat0) * (k + 1)) / bands;
      b.add(0, track.length, side, [{ lat: la, y: -0.012, v: (la - lat0) / TILE }, { lat: lb, y: -0.012, v: (lb - lat0) / TILE }], TILE, 2, true);
    }
  }

  const lawn = groundLawn.clone();
  lawn.repeat.set(1, 1);
  const mat = new THREE.MeshStandardMaterial({ map: lawn, roughness: 0.95, color: tint });
  const uNoise = { value: noiseTexture() };
  const patch = (sh: THREE.WebGLProgramParametersWithUniforms) => {
    sh.uniforms.uVergeNoise = uNoise;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vVergeWorld;\nvarying float vAcross;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvAcross = uv.y * ' + TILE.toFixed(2) + ';')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvVergeWorld = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uVergeNoise;\nvarying vec2 vVergeWorld;\nvarying float vAcross;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      {
        // Mowing stripes parallel to the track: soft-edged alternating bands.
        float st = vAcross / ${STRIPE.toFixed(2)};
        float band = smoothstep(0.42, 0.58, abs(fract(st * 0.5) * 2.0 - 1.0));
        diffuseColor.rgb *= mix(0.88, 1.12, band);
        // Large dry patches (yellower, lighter) and smaller clumps, in world space.
        float dry = texture2D(uVergeNoise, vVergeWorld / 150.0).r;
        float clump = texture2D(uVergeNoise, vVergeWorld / 31.0).g;
        float d = smoothstep(0.46, 0.7, dry);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.45, 1.22, 0.7), d);
        diffuseColor.rgb *= 0.86 + clump * 0.26;
        // Worn band at the road edge: thin, dusty grass and rubber dust, fading over ~1.4 m.
        float wear = (1.0 - smoothstep(0.0, 1.4, vAcross)) * (0.65 + 0.35 * clump);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.19, 0.15), wear * 0.55);
      }`);
  };
  if (!paved) chainShaderPatch(mat, 'verge-v1', patch); // survives the CSM shadow hook

  const mesh = new THREE.Mesh(b.build(), mat);
  mesh.receiveShadow = true;
  mesh.name = 'verge';
  return mesh;
}
