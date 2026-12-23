import * as THREE from 'three';
import type { SkyTheme } from './track/themes';

/**
 * Painted sky for sunsets, night and overcast circuits: horizon haze up through two colours, a sun
 * glow, drifting-looking cloud streaks and optional stars. Follows the camera, ignores the fog.
 */
/** Move a dome to another sky. */
export function paintDome(dome: THREE.Mesh, theme: SkyTheme, sunDir: THREE.Vector3): void {
  const u = (dome.material as THREE.ShaderMaterial).uniforms, d = theme.dome!;
  u.haze.value.set(theme.haze); u.mid.value.set(d.mid); u.zenith.value.set(d.zenith); u.glow.value.set(d.glow); u.cloud.value.set(d.cloudColour);
  u.cover.value = d.clouds; u.stars.value = d.stars ? 1 : 0; u.heaped.value = d.heaped ?? 0; u.galaxy.value = d.galaxy ?? 0; u.sun.value.copy(sunDir);
}

export function skyDome(theme: SkyTheme, sunDir: THREE.Vector3): THREE.Mesh {
  const d = theme.dome!;
  const col = (h: number) => ({ value: new THREE.Color(h) });
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      haze: col(theme.haze), mid: col(d.mid), zenith: col(d.zenith), glow: col(d.glow), cloud: col(d.cloudColour),
      cover: { value: d.clouds }, stars: { value: d.stars ? 1 : 0 }, evening: { value: d.evening ?? 0 }, city: { value: d.city ?? 0 }, heaped: { value: d.heaped ?? 0 }, galaxy: { value: d.galaxy ?? 0 }, uTime: { value: 0 }, sun: { value: sunDir.clone().normalize() },
    },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 haze, mid, zenith, glow, cloud, sun; uniform float cover, stars, evening, city, heaped, galaxy, uTime;
      float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
      }
      float fb(vec2 p) { float a = 0.0, w = 0.5; for (int i = 0; i < 6; i++) { a += w * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; w *= 0.52; } return a; }
      void main() {
        vec3 d = normalize(vDir);
        float y = max(d.y, 0.0);
        vec3 c = mix(haze, mid, smoothstep(0.0, 0.18, y));
        c = mix(c, zenith, smoothstep(0.12, 0.7, y));
        float s = max(dot(d, sun), 0.0);
        c += glow * (pow(s, 6.0) * 0.45 + pow(s, 60.0) * 0.5) * (1.0 - smoothstep(0.1, 0.6, y));
        if (city < 0.5 && (stars < 0.5 || glow.r > 0.6)) c += vec3(1.0, 0.85, 0.6) * smoothstep(mix(0.9993, 0.99984, evening), mix(0.9996, 0.99989, evening), s) * mix(2.0, 7.0, evening) * (1.0 - cover);
        if (stars > 0.5) {
          vec3 md = normalize(vec3(-0.45, 0.4, 0.62));
          float m = dot(d, md);
          c += vec3(0.95, 0.97, 1.0) * smoothstep(0.9988, 0.9992, m) * 1.6 + vec3(0.5, 0.6, 0.9) * pow(max(m, 0.0), 90.0) * 0.35;
          c += glow * (1.0 - smoothstep(0.0, 0.16, y)) * 0.55;
        }
        vec2 uv = d.xz / (y + 0.12);
        float n = noise(uv * vec2(1.1, 2.6)) * 0.55 + noise(uv * vec2(3.1, 6.5)) * 0.3 + noise(uv * 11.0) * 0.15;
        float k = smoothstep(1.0 - cover * 0.85, 1.12 - cover * 0.6, n) * smoothstep(0.02, 0.12, y);
        c = mix(c, cloud * (0.82 + 0.3 * n), clamp(k, 0.0, 1.0) * 0.85);
        if (evening > 0.01) {
          // High ripples over broken banks of cloud: grey bodies, edges on fire towards the sun.
          vec2 q = d.xz / (y + 0.16); float toSun = pow(s, 3.0), drift = uTime * 0.0012;
          float hi = fb(q * vec2(0.9, 2.1) + drift + fb(q * 0.8) * 1.3), hiA = smoothstep(0.50, 0.80, hi) * smoothstep(0.05, 0.3, y);
          c = mix(c, mix(vec3(0.62, 0.60, 0.62), cloud, 0.35 + 0.65 * toSun), hiA * 0.55 * evening);
          vec2 w = q * vec2(0.55, 0.8) + 11.0 - drift; float f0 = fb(w + fb(w * 1.7) * 0.7), f1 = fb(w + sun.xz * 0.14 + fb((w + sun.xz * 0.14) * 1.7) * 0.7);
          float body = smoothstep(0.47, 0.66, f0) * smoothstep(0.03, 0.12, y), rim = clamp((f0 - f1) * 5.0 + 0.35, 0.0, 1.0);
          vec3 dark = mix(vec3(0.27, 0.29, 0.36), haze * 0.55, 0.3), lit = mix(vec3(0.88, 0.50, 0.38), cloud * 1.35, toSun);
          c = mix(c, mix(dark, lit, rim * (1.0 - 0.55 * smoothstep(0.62, 0.85, f0))), body * 0.86 * evening);
          c = mix(c, haze * (0.96 + 0.35 * toSun), (1.0 - smoothstep(0.0, 0.12, y)) * 0.7 * evening); // the city's own haze
          c += (vec3(1.0, 0.50, 0.18) * pow(s, 90.0) * 0.6 + vec3(0.75, 0.25, 0.08) * pow(s, 8.0) * 0.35 * exp(-y * 4.0)) * evening;
        }
        if (city > 0.01) {
          vec2 q = d.xz / (y + 0.16); float drift = uTime * 0.0012, f0 = fb(q * vec2(0.55, 0.8) + 11.0 - drift + fb(q * 0.9) * 0.7), body = smoothstep(0.46, 0.72, f0) * smoothstep(0.02, 0.14, y);
          // A full moon with its seas, veiled where cloud crosses it.
          float r = length(d - sun) / 0.0095; vec3 lune = vec3(1.0, 0.95, 0.84) * (0.86 + 0.28 * fb(d.xy * 90.0)) * smoothstep(1.0, 0.93, r) * 1.5;
          c += lune * (1.0 - 0.75 * body) + vec3(0.32, 0.36, 0.46) * (pow(s, 1400.0) * 0.4 + pow(s, 60.0) * 0.05);
          float under = exp(-y * 3.2); c = mix(c, mix(vec3(0.030, 0.034, 0.055), cloud * 0.42, under * (0.45 + 0.55 * f0)) + vec3(0.30, 0.34, 0.44) * pow(s, 40.0) * (1.0 - f0), body * 0.85);
          c += vec3(0.20, 0.135, 0.085) * exp(-y * 6.0) * 0.8; // the glow over the rooftops
        }
        if (heaped > 0.01) {
          // Tall fair-weather clouds round the horizon: flat grey bases, bright heaped tops.
          vec2 turn = vec2(d.z - d.x, -d.x - d.z); float az = abs(atan(turn.y, turn.x)); // mirrored about the south-west, so there is no seam
          for (int i = 0; i < 2; i++) {
            float f = float(i), base = 0.035 + 0.05 * f, wide = 2.6 + 1.7 * f; vec2 q = vec2(az * wide + f * 7.3, (y - base) * wide);
            float mass = noise(vec2(q.x * 1.05 + 3.0, f * 5.0)), top = (mass - 0.34) * (1.15 - 0.3 * f);
            float puff = noise(q * 3.2) * 0.5 + noise(q * 7.5 + 4.0) * 0.3 + noise(q * 17.0) * 0.2, edge = top + (puff - 0.5) * 0.55 - q.y;
            float in_ = smoothstep(0.0, 0.10, edge) * smoothstep(-0.02, 0.05, q.y + (puff - 0.5) * 0.06);
            float lit = clamp(0.45 + q.y / max(top, 0.1) * 0.5 + (puff - 0.5) * 0.9, 0.0, 1.0);
            c = mix(c, mix(vec3(0.42, 0.50, 0.60), vec3(1.05, 1.04, 1.0), lit), in_ * heaped * 0.94);
          }
          c = mix(c, haze, heaped * 0.6 * (1.0 - smoothstep(0.0, 0.10, y)));
        }
        vec3 cell = floor(d * 260.0);
        float star = step(0.9965, h21(cell.xy + cell.z * 17.0));
        c += vec3(stars * star * smoothstep(0.08, 0.35, y)) * 0.8;
        if (galaxy > 0.01) {
          // A desert night: the Milky Way overhead, stars of every size, and now and then a falling star.
          vec3 ax = normalize(vec3(0.62, 0.30, 0.72)), e1 = normalize(cross(ax, vec3(0.0, 1.0, 0.0))), e2 = cross(e1, ax); float b = dot(d, ax), l = atan(dot(d, e2), dot(d, e1)); vec2 g = vec2(l * 3.0, b * 5.0);
          float n1 = noise(g) * 0.5 + noise(g * 2.7) * 0.3 + noise(g * 7.0) * 0.2, band = exp(-b * b * 16.0), dust = smoothstep(0.42, 0.68, noise(g * vec2(1.3, 3.2) + 5.0) * 0.6 + noise(g * 5.0) * 0.4) * exp(-b * b * 70.0);
          vec3 sky = band * (0.25 + 1.1 * n1 * n1) * mix(vec3(0.20, 0.24, 0.50), vec3(0.85, 0.55, 0.62), exp(-b * b * 60.0) * n1) * (1.0 - 0.75 * dust);
          for (int i = 0; i < 3; i++) { float f = 90.0 + 95.0 * float(i); vec3 q = d * f, id = floor(q); vec3 h3 = fract((id + 400.0 + float(i) * 17.0) * vec3(0.1031, 0.1030, 0.0973)); h3 += dot(h3, h3.yxz + 33.33); float r1 = fract((h3.x + h3.y) * h3.z); float want = 0.985 - 0.03 * band; vec3 o = fract(q) - 0.5; float s0 = smoothstep(0.30, 0.0, length(o)) * step(want, r1); sky += s0 * mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.86, 0.66), h21(id.yz)) * (1.5 - 0.35 * float(i)) * (0.75 + 0.25 * sin(uTime * 3.0 + r1 * 900.0)); }
          float w = floor(uTime / 3.7), ph = fract(uTime / 3.7) * 3.0; vec3 p0 = normalize(vec3(h21(vec2(w, 1.0)) - 0.5, 0.45 + 0.4 * h21(vec2(w, 2.0)), h21(vec2(w, 3.0)) - 0.5)), dir = normalize(cross(p0, vec3(h21(vec2(w, 4.0)) - 0.5, 0.3, 0.5))); float along = dot(d - p0, dir), off = length(d - p0 - dir * along), head = ph * 0.55;
          if (ph < 1.0) sky += vec3(1.0, 0.95, 0.85) * smoothstep(0.004, 0.0, off) * smoothstep(head - 0.22, head, along) * step(along, head) * 3.0 * (1.0 - ph);
          c += sky * galaxy * smoothstep(0.0, 0.16, y);
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  m.name = 'sky-dome';
  m.onBeforeRender = () => { mat.uniforms.uTime.value = performance.now() / 1000; };
  return m;
}
