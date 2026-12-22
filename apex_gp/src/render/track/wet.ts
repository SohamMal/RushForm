import * as THREE from 'three';
import { chainShaderPatch } from './shaderPatch';

/**
 * Monsoon surfaces (visual only). The road is flat, so one mirrored view of the scene gives true reflections
 * for everything lying at road level: wet asphalt, puddles and lakes. Only what is marked with `reflect()` is
 * drawn into the mirror, at a reduced size, which keeps the pass cheap.
 */
const MIRROR_LAYER = 7;

/** Run once a frame before the wet circuit is drawn (cloth, forest light). Emptied when a new circuit loads. */
export const wetHooks: ((r: THREE.WebGLRenderer, s: THREE.Scene, c: THREE.PerspectiveCamera, seconds: number) => void)[] = [];

/** Set by a wet venue before its ground is first drawn: GLSL that leaves out the flat ground where something lies below it (`gp` is x, z). */
export const groundHoles = { glsl: '' };

export const wetU = {
  uT: { value: 0 }, uMirror: { value: null as THREE.Texture | null }, uMirrorM: { value: new THREE.Matrix4() }, uNoise: { value: null as THREE.Texture | null },
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color(1, 1, 1) }, uHaze: { value: new THREE.Color() }, uFogR: { value: new THREE.Vector2(200, 3000) },
};

/** Tileable noise: four independent fractal fields, each evened out to fill 0..1 around a mean of one half. */
function noiseTexture(): THREE.DataTexture {
  const n = 256, out = new Uint8Array(n * n * 4);
  let seed = 4711; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let ch = 0; ch < 4; ch++) {
    const f = new Float32Array(n * n);
    for (let o = 0, cells = 4, amp = 1; o < 6; o++, cells *= 2, amp *= 0.55) {
      const g = Float32Array.from({ length: cells * cells }, rnd), at = (i: number, j: number) => g[(j % cells) * cells + (i % cells)];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = x / n * cells, v = y / n * cells, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b);
        f[y * n + x] += amp * ((at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q);
      }
    }
    let mean = 0, dev = 0; for (const v of f) mean += v; mean /= f.length; for (const v of f) dev += (v - mean) ** 2; dev = Math.sqrt(dev / f.length);
    f.forEach((v, i) => { out[i * 4 + ch] = THREE.MathUtils.clamp(127.5 + (v - mean) / dev * 48, 0, 255); });
  }
  const t = new THREE.DataTexture(out, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** Show this object (and everything in it) in the mirror. */
export function reflect<T extends THREE.Object3D>(o: T): T { o.traverse((c) => c.layers.enable(MIRROR_LAYER)); return o; }

const GLSL = /* glsl */ `
  uniform sampler2D uMirror, uNoise; uniform mat4 uMirrorM; uniform float uT;
  vec4 wN(vec2 p) { return texture2D(uNoise, p); }
  // Rings from falling drops, as a tilt of the surface.
  vec2 drops(vec2 p, float k) {
    vec2 r = vec2(0.0);
    for (int i = 0; i < 2; i++) {
      vec2 q = p * (i == 0 ? 1.3 : 2.1) + float(i) * 7.3, c = floor(q); vec4 h = fract(sin(vec4(dot(c, vec2(12.7, 78.2)), dot(c, vec2(39.3, 11.1)), dot(c, vec2(73.1, 52.2)), dot(c, vec2(27.6, 57.5)))) * 4375.5);
      vec2 d = fract(q) - 0.5 - (h.xy - 0.5) * 0.45; float l = length(d) + 1e-4, t = fract(uT * (0.7 + h.z * 0.6) + h.w), e = l - t * 0.42;
      r += d / l * sin(e * 60.0) * smoothstep(0.075, 0.0, abs(e)) * (1.0 - t) * step(t, 0.95);
    }
    return r * k;
  }
  vec3 mirror(vec3 w, vec2 n, float blur) {
    vec4 q = uMirrorM * vec4(w.x, 0.0, w.z, 1.0); vec2 uv = q.xy / q.w + n;
    vec3 c = vec3(0.0); float a = 0.0;
    for (int i = 0; i < 7; i++) { float f = float(i) / 6.0 * 2.0 - 1.0, k = 1.0 - 0.75 * f * f; c += k * clamp(textureLod(uMirror, uv + vec2(fract(f * 7.7) - 0.5, f * 3.0) * blur, 0.0).rgb, vec3(0.0), vec3(3.0)); a += k; }
    return c / a;
  }`;

/** Rain-soaked surface: darker, a thin shine everywhere, still puddles that mirror the world, rings from drops. */
export function wetRoad(mat: THREE.MeshStandardMaterial, puddles = 1): void {
  chainShaderPatch(mat, `wet-road-${puddles}`, (sh) => {
    Object.assign(sh.uniforms, wetU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n varying vec3 vWp; ${GLSL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float pn = wN(vWp.xz / 83.0).r * 0.5 + wN(vWp.zx / 31.0).g * 0.33 + wN(vWp.xz / 9.0).b * 0.17;
        float pud = smoothstep(0.515, 0.60, pn) * ${puddles.toFixed(2)};
        diffuseColor.rgb *= mix(0.50, 0.30, pud);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor * 0.52, 0.12, pud);')
      .replace('#include <normal_fragment_maps>', `vec3 flatN = normal;
        #include <normal_fragment_maps>
        normal = normalize(mix(normal, flatN, 0.45 + 0.55 * pud));`)
      .replace('#include <opaque_fragment>', `{
        vec3 toC = cameraPosition - vWp; float dist = length(toC), cosV = max(toC.y / dist, 0.0), fr = 0.03 + 0.97 * pow(1.0 - cosV, 5.0), near = 1.0 - smoothstep(8.0, 45.0, dist);
        vec2 grit = (wN(vWp.xz * 1.7).rg - 0.5) * 0.030 * (1.0 - pud) + (wN(vWp.xz * 0.21 + uT * 0.03).ba - 0.5) * 0.010;
        vec2 tilt = drops(vWp.xz, 0.020 * near) * (0.25 + 0.75 * pud) + grit * vec2(0.6, 1.6) * min(1.0, 14.0 / dist + 0.25);
        vec3 m = mirror(vWp, tilt, mix(0.016, 0.0012, pud));
        outgoingLight = mix(outgoingLight, m, clamp(fr * mix(0.62, 1.0, pud) + 0.035, 0.0, 0.94));
      }
      #include <opaque_fragment>`);
  });
}

/** Rain-soaked monsoon turf in place of the summer lawn: deep green, clumps, dark wet hollows, and no dry sheen in low sun. `at` is the GLSL for world x, z. */
export function monsoonGround(mat: THREE.MeshStandardMaterial, at: string, across?: string): void {
  mat.color.set(0xffffff); mat.roughness = 1; const before = mat.onBeforeCompile; // keep the patch that is already there
  chainShaderPatch(mat, `monsoon-ground-${across ?? 'open'}`, (sh) => {
    before.call(mat, sh, undefined as unknown as THREE.WebGLRenderer); sh.uniforms.uNoise = wetU.uNoise;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n uniform sampler2D uNoise;')
      .replace('#include <color_fragment>', `{ vec2 gp = ${at}; vec4 a = texture2D(uNoise, gp / 97.0), b = texture2D(uNoise, gp / 23.0), c = texture2D(uNoise, gp / 5.3), e = texture2D(uNoise, gp / 1.1);
          vec3 turf = mix(vec3(0.026, 0.066, 0.011), vec3(0.090, 0.160, 0.024), clamp(a.r * 0.5 + (b.g - 0.5) * 0.7 + (c.b - 0.5) * 0.6 + 0.22, 0.0, 1.0)) * (0.45 + 0.75 * e.r + 0.35 * (c.r - 0.3));
          turf = mix(turf, vec3(0.040, 0.030, 0.018) * (0.6 + e.g), smoothstep(0.66, 0.80, b.a * 0.6 + c.a * 0.4) * 0.7);
          ${across ? `turf = mix(turf, vec3(0.045, 0.036, 0.024) * (0.5 + e.b), (1.0 - smoothstep(0.1, 0.9, ${across} + (c.g - 0.5) * 0.9)) * 0.75);` : ''}
          ${across ? '' : groundHoles.glsl} { vec2 sl = gp / vec2(2.6, 1.3); sl.x += 0.5 * mod(floor(sl.y), 2.0); vec2 sf = abs(fract(sl) - 0.5); float joint = smoothstep(0.44, 0.49, max(sf.x, sf.y)); float id = fract(sin(dot(floor(sl), vec2(12.9, 78.2))) * 4375.5); vec3 slab = vec3(0.080, 0.072, 0.062) * (0.65 + 0.6 * id) * (0.6 + 0.8 * c.r); turf = mix(turf, mix(slab, vec3(0.018, 0.022, 0.014), joint), step(gp.y, -744.0) * step(1014.0, gp.x) * step(gp.x, 1990.0)); } diffuseColor.rgb = turf; }
        #include <color_fragment>`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor *= 0.12; material.specularF90 *= 0.06;');
  });
}

const FOG = 'c = mix(c, uHaze, smoothstep(uFogR.x, uFogR.y, dist));';

/** Lake at road level. `aD` is the distance (m) out from the shore; below zero is land. */
export function lake(g: THREE.BufferGeometry, deep = 0x0c2b2c, shallow = 0x3f5f3c, sea = false): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...wetU, deep: { value: new THREE.Color(deep) }, shallow: { value: new THREE.Color(shallow) } }, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    defines: sea ? { SEA: 1 } : {},
    vertexShader: `attribute float aD; varying float vD, vSw; varying vec3 vWp; uniform float uT; uniform sampler2D uNoise;
      void main() { vD = aD; vSw = 0.0; vWp = (modelMatrix * vec4(position, 1.0)).xyz;
        #ifdef SEA
          float k = smoothstep(4.0, 46.0, aD); vSw = sin(vWp.x * 0.052 + vWp.z * 0.081 + uT * 0.95) * 0.5 + sin(vWp.x * -0.031 + vWp.z * 0.137 + uT * 1.25) * 0.3 + (texture2D(uNoise, vWp.xz / 170.0 + uT * 0.012).r - 0.5) * 0.9; vWp.y += (vSw + 0.75) * 1.7 * k;
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(vWp, 1.0); }`,
    fragmentShader: /* glsl */ `varying float vD, vSw; varying vec3 vWp; uniform vec3 deep, shallow, uSun, uSunC, uHaze; uniform vec2 uFogR; ${GLSL}
      void main() {
        vec4 e = wN(vWp.xz / 37.0); float d = vD + (e.r - 0.5) * 9.0; if (d < 0.0) discard;
        vec3 toC = cameraPosition - vWp; float dist = length(toC); vec3 V = toC / dist;
        // Two trains of wind ripples, calmer and rougher patches, rings near the camera.
        float gust = smoothstep(0.35, 0.72, wN(vWp.xz / 260.0 + uT * 0.004).g), sm = 1.0 / (1.0 + dist * 0.012);
        vec2 n = (wN(vWp.xz / 5.2 + uT * vec2(0.045, 0.02)).rg + wN(vWp.zx / 13.0 - uT * vec2(0.018, 0.03)).ba - 1.0) * (0.10 + 0.22 * gust);
        #ifdef SEA
          n = n * 1.5 + vec2(cos(vWp.x * 0.052 + vWp.z * 0.081 + uT * 0.95) * 0.03, cos(vWp.x * -0.031 + vWp.z * 0.137 + uT * 1.25) * 0.07) + (wN(vWp.xz / 41.0 + uT * vec2(0.01, 0.016)).ba - 0.5) * 0.35;
        #endif
        n *= mix(1.0, 0.30, smoothstep(60.0, 420.0, dist));
        n += drops(vWp.xz * 0.8, 0.25 * (1.0 - smoothstep(10.0, 60.0, dist)));
        vec3 N = normalize(vec3(-n.x, 1.0, -n.y)); float fr = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 m = mirror(vWp, n * vec2(0.05, 0.16) * sm, 0.0018 + 0.006 * gust * sm);
        vec3 c = mix(shallow, deep, smoothstep(0.0, 26.0, d)) * (0.35 + 0.35 * uSunC);
        #ifdef SEA
          fr = min(fr, 0.36); c *= 1.0 + 0.55 * smoothstep(-0.5, 0.9, vSw); c = mix(c, vec3(0.10, 0.34, 0.33) * uSunC, 0.30 * smoothstep(0.1, 0.9, vSw));
        #endif
        c = mix(c, m, clamp(fr * 0.95 + 0.05, 0.0, 0.93));
        vec3 H = normalize(uSun + V); c += uSunC * pow(max(dot(N, H), 0.0), 420.0) * 3.5;
        // Lapping foam at the edge.
        float wave = d - 1.1 - 0.8 * sin(uT * 0.9 + e.g * 9.0), lace = smoothstep(0.42, 0.62, wN(vWp.xz / 3.1 + uT * 0.02).b);
        c = mix(c, vec3(0.72, 0.76, 0.74) * (0.35 + 0.65 * uSunC), smoothstep(1.3, 0.0, abs(wave)) * lace * 0.75 + smoothstep(0.7, 0.0, d) * 0.4);
        #ifdef SEA
          // Whitecaps on the crests, and lines of surf rolling in.
          float cap = smoothstep(0.66, 0.90, wN(vWp.xz / vec2(31.0, 13.0) + uT * vec2(0.012, 0.03)).g + vSw * 0.16 + gust * 0.10) * smoothstep(0.42, 0.62, wN(vWp.xz / 4.3 - uT * 0.03).r);
          float roll = smoothstep(0.70, 1.0, sin(d * 0.34 + uT * 0.75 + wN(vWp.xz / 48.0).b * 7.0)) * smoothstep(34.0, 8.0, d) * smoothstep(0.36, 0.60, wN(vWp.xz / 3.4 + uT * 0.02).b * 0.6 + wN(vWp.xz / 11.0).r * 0.4);
          float wash = smoothstep(9.0, 0.0, d) * smoothstep(0.34, 0.62, wN(vWp.xz / 5.0 + uT * vec2(0.03, -0.02)).a * 0.6 + wN(vWp.xz / 1.7).g * 0.4);
          c = mix(c, vec3(0.74, 0.80, 0.80) * (0.42 + 0.50 * uSunC), clamp(cap * 0.75 * (1.0 - smoothstep(500.0, 1500.0, dist)) + roll * 0.85 + wash, 0.0, 0.95));
        #endif
        ${FOG}
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const o = new THREE.Mesh(g, m); o.name = 'lake'; o.renderOrder = 1; return o;
}

/** Falling water draped over a line of points down a cliff: `path` from lip to pool, `w` metres wide, across `side`. */
export function fall(path: THREE.Vector3[], side: THREE.Vector3, w: number, seed: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], n = 6; let run = 0;
  path.forEach((p, i) => {
    if (i) run += p.distanceTo(path[i - 1]);
    const W = w * (0.8 + 0.75 * i / path.length);
    for (let j = 0; j <= n; j++) { const f = j / n - 0.5; pos.push(p.x + side.x * f * W, p.y, p.z + side.z * f * W); uv.push(j / n, run, w, seed); }
    if (i) for (let j = 0; j < n; j++) { const a = (i - 1) * (n + 1) + j; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(uv, 4)); g.setIndex(idx); return g;
}
export function fallMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: wetU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute vec4 aF; varying vec4 vF; varying vec3 vWp; void main() { vF = aF; vWp = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `varying vec4 vF; varying vec3 vWp; uniform sampler2D uNoise; uniform float uT; uniform vec3 uHaze, uSunC; uniform vec2 uFogR;
      void main() {
        float x = vF.x * vF.z, y = vF.y, s = vF.w; // long threads that speed up as they drop
        float a = texture2D(uNoise, vec2(x / 13.0 + s, y / 150.0 - uT * 0.16)).r, b = texture2D(uNoise, vec2(x / 4.7 - s, y / 62.0 - uT * 0.42)).g, k = texture2D(uNoise, vec2(x / 29.0 + s, y / 95.0 - uT * 0.24)).b;
        float rag = texture2D(uNoise, vec2(s, y / 73.0 - uT * 0.02)).g, split = texture2D(uNoise, vec2(x / 41.0 + s * 3.1, y / 700.0 + s)).r; // torn sides, and gaps where rock parts the water
        float edge = 1.0 - pow(min(1.0, abs(vF.x * 2.0 - 1.0) * (0.85 + rag * 0.75)), 1.6), body = edge * 0.80 - 0.18 + (a - 0.5) * 1.5 + (b - 0.5) * 1.0 + (split - 0.5) * 1.5 * smoothstep(8.0, 22.0, vF.z);
        float dist = length(cameraPosition - vWp); body += 0.42 * smoothstep(120.0, 480.0, dist) * edge; float al = smoothstep(0.16, 0.95, body) * smoothstep(0.0, 0.25, edge) * smoothstep(0.0, 9.0, y - 11.0 * texture2D(uNoise, vec2(x / 17.0 - s, s)).b * step(8.0, vF.z)); if (al < 0.02) discard;
        vec3 c = mix(vec3(0.20, 0.26, 0.31), vec3(0.90, 0.95, 1.0), clamp(0.42 + (a - 0.5) * 1.2 + (k - 0.5) * 1.5 + (b - 0.5) * 1.5, 0.0, 1.0)) * (0.46 + 0.26 * uSunC);
        ${FOG}
        if (s < 0.0) al *= 0.72 * smoothstep(1.0, 0.0, y / 118.0); // blown upwards: thins to spray
        gl_FragColor = vec4(c, al * 0.96);
      }`,
  });
}

/** Drifting mist: camera-facing soft clouds. Each entry is x, y, z, width, height, strength. */
export function mist(at: number[][]): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index; g.setAttribute('position', q.getAttribute('position')); g.setAttribute('uv', q.getAttribute('uv'));
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(at.flatMap((a) => a.slice(0, 3))), 3)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(at.flatMap((a) => a.slice(3, 6))), 3)); g.instanceCount = at.length;
  const m = new THREE.ShaderMaterial({
    uniforms: wetU, transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 aP, aS; uniform float uT; varying vec2 vU; varying vec3 vI; varying float vDist;
      void main() { vU = uv; vI = vec3(aP.x * 0.013 + aP.z * 0.017, aS.z, aS.x / aS.y); vec3 c = aP; c.x += sin(uT * 0.05 + aP.z) * aS.x * 0.08; vec4 v = viewMatrix * vec4(c, 1.0); vDist = -v.z; vec3 up = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0); v.xyz += vec3(1.0, 0.0, 0.0) * position.x * aS.x + up * position.y * aS.y; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec2 vU; varying vec3 vI; varying float vDist; uniform sampler2D uNoise; uniform float uT; uniform vec3 uHaze, uSunC;
      void main() { vec2 p = vU * 2.0 - 1.0; float r = dot(p, p); if (r > 1.0) discard; vec2 q = vU * vec2(vI.z, 1.0) * 0.22 + vI.x;
        float n = texture2D(uNoise, q + uT * vec2(0.004, -0.003)).r * 0.6 + texture2D(uNoise, q * 2.3 - uT * vec2(0.006, 0.002)).g * 0.4;
        float a = pow(1.0 - r, 1.5) * smoothstep(0.28, 0.72, n) * vI.y * smoothstep(4.0, 60.0, vDist);
        gl_FragColor = vec4(mix(uHaze, vec3(0.86, 0.93, 1.0), 0.45) * (0.74 + 0.18 * uSunC), a); }`,
  });
  const o = new THREE.Mesh(g, m); o.name = 'mist'; o.frustumCulled = false; o.renderOrder = 5; return o;
}

/** Living flames: one small upright card each, all in one draw. `at` is x, y, z, height per flame. */
export function flames(at: number[]): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  g.index = q.index; g.setAttribute('position', q.getAttribute('position')); g.setAttribute('uv', q.getAttribute('uv')); g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(at), 4)); g.instanceCount = at.length / 4;
  const m = new THREE.ShaderMaterial({
    uniforms: wetU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'attribute vec4 aP; varying vec2 vU; varying float vS; void main() { vU = uv; vS = fract(aP.x * 3.17 + aP.y * 1.31 + aP.z * 5.71); vec2 d = normalize(cameraPosition.xz - aP.xz); vec3 w = aP.xyz + vec3(d.y, 0.0, -d.x) * position.x * aP.w * 0.75; w.y += (position.y - 0.12) * aP.w; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }',
    fragmentShader: `varying vec2 vU; varying float vS; uniform sampler2D uNoise; uniform float uT;
      void main() { float y = vU.y, sway = (texture2D(uNoise, vec2(vS, uT * 0.35 + vS * 5.0 - y * 0.25)).r - 0.5) * y * 0.9, x = (vU.x - 0.5) * 2.0 + sway;
        float lick = texture2D(uNoise, vec2(vU.x * 0.25 + vS, y * 0.3 - uT * 0.9)).g, w = 0.50 * pow(sin(3.1416 * pow(clamp(y * 1.05, 0.0, 1.0), 0.55)), 0.9) * (0.75 + lick * 0.5);
        float a = smoothstep(w, w * 0.25, abs(x)), core = smoothstep(w * 0.62, 0.0, abs(x)) * smoothstep(0.85, 0.05, y); if (a < 0.01) discard;
        gl_FragColor = vec4(mix(vec3(2.6, 0.62, 0.07), vec3(4.2, 2.6, 0.95), core) * a, a); }`,
  });
  const o = new THREE.Mesh(g, m); o.name = 'flames'; o.frustumCulled = false; o.renderOrder = 4; return o;
}

/** Water thrown up behind every moving car. */
class TyreSpray {
  readonly mesh: THREE.Mesh; private readonly car: THREE.InstancedBufferAttribute; private readonly N = 300;
  constructor(readonly max = 22) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), n = this.N * max, r = new Float32Array(n * 4);
    for (let i = 0; i < r.length; i++) r[i] = Math.abs(Math.sin(i * 127.1 + 3.7) * 43758.5) % 1;
    for (let i = 0; i < n; i++) r[i * 4] = (i % this.N + r[i * 4]) / this.N;
    g.index = q.index; g.setAttribute('position', q.getAttribute('position')); g.setAttribute('uv', q.getAttribute('uv')); g.setAttribute('aR', new THREE.InstancedBufferAttribute(r, 4));
    this.car = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.car.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aCar', this.car); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: wetU, transparent: true, depthWrite: false,
      vertexShader: `attribute vec4 aR, aCar; uniform float uT; varying vec2 vU; varying float vA, vS;
        void main() { float sp = aCar.w, age = fract(aR.x + uT * 1.35), life = age * 0.74; vec2 dir = vec2(cos(aCar.z), -sin(aCar.z)), side = vec2(-dir.y, dir.x);
          float rear = step(aR.y, 0.72), lane = aR.y < 0.36 ? -0.78 : aR.y < 0.72 ? 0.78 : 0.0, lag = life * (0.35 + 0.65 * age);
          vec2 g = aCar.xy - dir * (1.75 + sp * lag * 1.15) + side * (lane * (1.0 + age * 0.4) + (aR.z - 0.5) * (0.4 + age * (3.0 + sp * 0.03)));
          float size = 0.42 + age * (1.6 + sp * 0.036), h = 0.12 + size * 0.34 + (1.0 - rear * 0.45) * sp * 0.044 * sin(min(age * 2.0, 1.57)) * (0.25 + 0.75 * aR.w);
          vec4 v = viewMatrix * vec4(g.x, h, g.y, 1.0); vU = uv; vS = aR.w * 9.0 + aR.z * 5.0; vA = pow(1.0 - age, 1.25) * smoothstep(0.0, 0.10, age) * smoothstep(9.0, 60.0, sp) * smoothstep(2.0, 9.0, -v.z);
          // each card is drawn out along the way the water is flung, and turned at random
          vec2 fl = (viewMatrix * vec4(-dir.x, 0.35, -dir.y, 0.0)).xy; float a0 = atan(fl.y, fl.x) + (aR.z - 0.5) * 1.1, st = 1.0 + 0.9 * length(fl); vec2 q = position.xy * vec2(st, 1.0) * size; v.xy += vec2(q.x * cos(a0) - q.y * sin(a0), q.x * sin(a0) + q.y * cos(a0));
          gl_Position = sp < 6.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * v; }`,
      fragmentShader: `varying vec2 vU; varying float vA, vS; uniform sampler2D uNoise; uniform vec3 uHaze, uSunC; uniform float uT;
        void main() { vec2 p = vU * 2.0 - 1.0, w = texture2D(uNoise, vU * 0.22 + vS).rg - 0.5; p += w * 1.5; float r = dot(p, p);
          float wisp = texture2D(uNoise, vU * vec2(0.28, 0.6) + vS * 1.7 - vec2(uT * 0.12, 0.0)).r, fine = texture2D(uNoise, vU * vec2(0.9, 3.4) + vS).g, edge = smoothstep(1.0, 0.55, max(abs(vU.x * 2.0 - 1.0), abs(vU.y * 2.0 - 1.0)));
          float a = smoothstep(1.0, 0.0, r) * edge * smoothstep(0.30, 0.78, wisp) * (0.55 + 0.75 * fine) * vA * 0.46; if (a < 0.003) discard;
          gl_FragColor = vec4(mix(uHaze, vec3(0.86, 0.94, 1.0), 0.6) * (0.58 + 0.16 * uSunC), a); }`,
    }));
    this.mesh.name = 'tyre spray'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }
  set(cars: { x: number; y: number; yaw: number; speed: number }[]): void {
    const k = Math.min(this.max, cars.length), a = this.car.array as Float32Array;
    for (let c = 0; c < k; c++) for (let i = 0; i < this.N; i++) { const o = (c * this.N + i) * 4; a[o] = cars[c].x; a[o + 1] = -cars[c].y; a[o + 2] = cars[c].yaw; a[o + 3] = cars[c].speed; }
    this.car.needsUpdate = true; (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = k * this.N;
  }
}

export class WetWorld {
  readonly spray = new TyreSpray();
  private readonly target = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
  private readonly cam = new THREE.PerspectiveCamera();
  private readonly size = new THREE.Vector2(); private frame = 0;
  constructor() { wetHooks.length = 0; wetU.uNoise.value ??= noiseTexture(); wetU.uMirror.value = this.target.texture; this.cam.layers.set(MIRROR_LAYER); }

  /** Draw the mirrored world. Call once a frame before the main picture; `scale` is its size relative to the screen. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, scale: number): void {
    wetU.uT.value = (performance.now() / 1000) % 3600; camera.updateMatrixWorld(); for (const f of wetHooks) f(renderer, scene, camera, performance.now() / 1000);
    if (this.frame++ % 90 === 0) scene.traverse((o) => { if ((o as THREE.Light).isLight || o.userData.reflect || o.name === 'sky-dome') reflect(o); });
    renderer.getDrawingBufferSize(this.size);
    const w = Math.max(64, Math.round(this.size.x * scale)), h = Math.max(64, Math.round(this.size.y * scale));
    if (w !== this.target.width || h !== this.target.height) this.target.setSize(w, h);
    camera.updateMatrixWorld();
    const c = this.cam, e = camera.matrixWorld.elements, eye = new THREE.Vector3(e[12], -e[13], e[14]);
    if (e[13] < 0.02) return;
    const dir = new THREE.Vector3(-e[8], e[9], -e[10]), up = new THREE.Vector3(e[4], -e[5], e[6]);
    c.position.copy(eye); c.up.copy(up); c.lookAt(eye.clone().add(dir)); c.near = camera.near; c.far = camera.far; c.updateMatrixWorld(); c.projectionMatrix.copy(camera.projectionMatrix);
    // The picture seen from below has its up axis turned over: the lookup matrix takes care of it.
    wetU.uMirrorM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Clip everything below the water line (oblique near plane).
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.03).applyMatrix4(c.matrixWorldInverse), clip = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant), P = c.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(clip.x) + P[8]) / P[0], (Math.sign(clip.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); clip.multiplyScalar(2 / clip.dot(q)); P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1; P[14] = clip.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const rt = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(rt); renderer.shadowMap.autoUpdate = auto;
  }
}
