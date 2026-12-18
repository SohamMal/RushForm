import * as THREE from 'three';
import { worldNoise } from '../proceduralNoise';
import { chainShaderPatch } from './shaderPatch';

/**
 * Heightmap terrain drawn as a geometry clipmap (the technique behind Godot's Terrain3D plugin):
 * concentric square rings of grid cells, each ring twice as coarse as the one inside it, re-centred
 * on the camera in whole cells. Heights come from one texture sampled in the vertex shader, vertices
 * near a ring's outer edge morph onto the coarser grid so rings meet without cracks, and the
 * surface blends grass to rock by slope.
 *
 * The racing surface is untouched: the terrain is dead flat (y = 0, as the old ground plane was)
 * out to `flatRadius` from the circuit centre and only rises into hills beyond it. `heightAt` is the
 * CPU twin of the shader's lookup, for placing scenery.
 */

export interface TerrainOptions {
  /** World centre (x, z) of the circuit, m. */
  cx: number; cz: number;
  /** Everything within this radius of the centre is flat at y = 0, m. */
  flatRadius: number;
  /** Distance over which the hills then rise to full height, m. */
  rampLength?: number;
  /** Highest hill crest, m. */
  maxHeight?: number;
  seed?: number;
}

/** Heightmap texels per side and the square it covers (m). 9 km lies beyond the fog's far distance. */
const RES = 512, EXTENT = 9000;
/** Clipmap: cells per ring side, first cell size (m), ring count. Outermost ring spans 4 * 2^(levels-1) * 64 m. */
const CELLS = 64, CELL0 = 4, LEVELS = 6;
/** Texture repeat of the lawn tile on the ground (m). */
const TILE = 12.5;

const smoothstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Terrain height (m) at a world point; 0 inside the flat disc. Pure, deterministic. */
export function terrainHeight(x: number, z: number, o: TerrainOptions): number {
  const r = Math.hypot(x - o.cx, z - o.cz);
  const ramp = smoothstep(o.flatRadius, o.flatRadius + (o.rampLength ?? 800), r);
  if (ramp <= 0) return 0;
  const seed = o.seed ?? 31, amp = o.maxHeight ?? 55;
  const n = worldNoise(x, z, 1100, seed, 4);
  const crest = Math.pow(Math.max(0, (n - 0.32) / 0.68), 1.35);
  return ramp * (amp * crest + Math.min(6, amp) * worldNoise(x, z, 600, seed + 7, 2));
}

export class Terrain {
  readonly group = new THREE.Group();
  private readonly heights: Float32Array;
  private readonly origin: { x: number; z: number };
  private readonly rings: THREE.Mesh[] = [];

  constructor(readonly o: TerrainOptions, lawn: THREE.Texture, tint: THREE.Color) {
    this.group.name = 'terrain';
    this.origin = { x: o.cx - EXTENT / 2, z: o.cz - EXTENT / 2 };
    // RGBA half-float: R height (m), G lush/dry brightness, B dry-patch amount.
    this.heights = new Float32Array(RES * RES);
    const data = new Uint16Array(RES * RES * 4), texel = EXTENT / RES;
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
      const x = this.origin.x + (i + 0.5) * texel, z = this.origin.z + (j + 0.5) * texel;
      const h = terrainHeight(x, z, o);
      this.heights[j * RES + i] = h;
      const lush = worldNoise(x, z, 420, 5), dry = Math.max(0, worldNoise(x, z, 260, 9) - 0.55) * 1.6;
      const k = (j * RES + i) * 4;
      data[k] = THREE.DataUtils.toHalfFloat(h);
      data[k + 1] = THREE.DataUtils.toHalfFloat(0.8 + lush * 0.32);
      data[k + 2] = THREE.DataUtils.toHalfFloat(dry);
      data[k + 3] = THREE.DataUtils.toHalfFloat(1);
    }
    const tex = new THREE.DataTexture(data, RES, RES, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;

    const box = { value: new THREE.Vector4(this.origin.x, this.origin.z, EXTENT, texel) };
    const heightU = { value: tex };
    for (let level = 0; level < LEVELS; level++) {
      const cell = CELL0 * 2 ** level;
      const mat = new THREE.MeshStandardMaterial({ map: lawn, roughness: 0.95, color: tint });
      mat.polygonOffset = true; mat.polygonOffsetFactor = level; mat.polygonOffsetUnits = level; // finer ring wins the overlap
      const cellU = { value: cell }, halfU = { value: cell * CELLS / 2 };
      chainShaderPatch(mat, `terrain-clipmap`, (sh) => {
        sh.uniforms.uHeight = heightU; sh.uniforms.uBox = box; sh.uniforms.uCell = cellU; sh.uniforms.uHalf = halfU;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>
            uniform sampler2D uHeight; uniform vec4 uBox; uniform float uCell, uHalf;
            varying float vLush, vDry, vSlope, vAlt;
            // Ring-local metres -> world position; outer-edge vertices morph onto the coarser grid.
            vec3 terrainWorld(vec3 local) {
              vec2 a = local.xz;
              float k = smoothstep(0.72, 0.96, max(abs(a.x), abs(a.y)) / uHalf);
              a = mix(a, floor(a / (2.0 * uCell)) * 2.0 * uCell, k);
              vec3 w = (modelMatrix * vec4(a.x, 0.0, a.y, 1.0)).xyz;
              w.y = texture2D(uHeight, (w.xz - uBox.xy) / uBox.z).r - 0.03;
              return w;
            }
            float terrainH(vec2 p) { return texture2D(uHeight, (p - uBox.xy) / uBox.z).r; }`)
          .replace('#include <beginnormal_vertex>', `
            vec3 tw = terrainWorld(position);
            float te = uBox.w;
            vec3 objectNormal = normalize(vec3(terrainH(tw.xz - vec2(te, 0.0)) - terrainH(tw.xz + vec2(te, 0.0)), 2.0 * te,
                                               terrainH(tw.xz - vec2(0.0, te)) - terrainH(tw.xz + vec2(0.0, te))));
            vec4 tc = texture2D(uHeight, (tw.xz - uBox.xy) / uBox.z);
            vSlope = 1.0 - objectNormal.y; vLush = tc.g; vDry = tc.b; vAlt = tc.r;`)
          .replace('#include <begin_vertex>', `vec3 transformed = tw - modelMatrix[3].xyz; vMapUv = tw.xz / ${TILE.toFixed(1)};`);
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>
            varying float vLush, vDry, vSlope, vAlt;`)
          .replace('#include <map_fragment>', `#include <map_fragment>
            diffuseColor.rgb *= vLush * vec3(1.0 + vDry * 0.22, 1.0 + vDry * 0.06, 1.0 - vDry * 0.2);
            vec3 rock = vec3(0.34, 0.31, 0.27) * (0.8 + 0.4 * vLush);
            diffuseColor.rgb = mix(diffuseColor.rgb, rock, smoothstep(0.12, 0.3, vSlope));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.35, 0.33), smoothstep(45.0, 90.0, vAlt) * 0.55);`)
          // Hills sit in thinner haze than the flat ground so their crests read against the sky.
          .replace('#include <fog_fragment>', `
            #ifdef USE_FOG
              float fogF = smoothstep(fogNear, fogFar, vFogDepth * mix(1.0, 0.5, smoothstep(2.0, 30.0, vAlt)));
              gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogF);
            #endif`);
      });
      const mesh = new THREE.Mesh(ringGeometry(cell, level > 0), mat);
      mesh.frustumCulled = false; // vertices are displaced in the shader
      mesh.receiveShadow = true;
      mesh.renderOrder = -2;
      this.rings.push(mesh);
      this.group.add(mesh);
    }
    this.update(o.cx, o.cz);
  }

  /** Re-centre every ring on the camera, in whole 2-cell steps so the grids stay aligned. */
  update(camX: number, camZ: number): void {
    this.rings.forEach((m, level) => {
      const step = 2 * CELL0 * 2 ** level;
      m.position.set(Math.round(camX / step) * step, 0, Math.round(camZ / step) * step);
    });
  }

  /** Terrain height (m) at a world point, bilinear over the same texels the shader reads. */
  heightAt(x: number, z: number): number {
    const texel = EXTENT / RES;
    const u = Math.min(RES - 1.001, Math.max(0, (x - this.origin.x) / texel - 0.5));
    const v = Math.min(RES - 1.001, Math.max(0, (z - this.origin.z) / texel - 0.5));
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, h = this.heights;
    const a = h[j * RES + i], b = h[j * RES + i + 1], c = h[(j + 1) * RES + i], d = h[(j + 1) * RES + i + 1];
    return a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv;
  }

  dispose(): void {
    for (const m of this.rings) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
  }
}

/** One clipmap ring: a CELLS x CELLS grid centred on the origin, minus the middle that the finer ring covers. */
function ringGeometry(cell: number, hole: boolean): THREE.BufferGeometry {
  const n = CELLS + 1, pos = new Float32Array(n * n * 3), idx: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = (j * n + i) * 3;
    pos[k] = (i - CELLS / 2) * cell; pos[k + 2] = (j - CELLS / 2) * cell;
  }
  // The finer ring reaches CELLS/4 coarse cells out; its centre may sit a cell off, so keep a 2-cell overlap.
  const holeHalf = CELLS / 4 - 2;
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
    if (hole && Math.abs(i + 0.5 - CELLS / 2) < holeHalf && Math.abs(j + 0.5 - CELLS / 2) < holeHalf) continue;
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, c, b, b, c, d); // counter-clockwise seen from +y
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
