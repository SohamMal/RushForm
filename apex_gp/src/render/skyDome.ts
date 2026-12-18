import * as THREE from 'three';
import type { SkyTheme } from './track/themes';

/**
 * Painted sky for sunsets, night and overcast circuits: horizon haze up through two colours, a sun
 * glow, drifting-looking cloud streaks and optional stars. Follows the camera, ignores the fog.
 */
export function skyDome(theme: SkyTheme, sunDir: THREE.Vector3): THREE.Mesh {
  const d = theme.dome!;
  const col = (h: number) => ({ value: new THREE.Color(h) });
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      haze: col(theme.haze), mid: col(d.mid), zenith: col(d.zenith), glow: col(d.glow), cloud: col(d.cloudColour),
      cover: { value: d.clouds }, stars: { value: d.stars ? 1 : 0 }, sun: { value: sunDir.clone().normalize() },
    },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 haze, mid, zenith, glow, cloud, sun; uniform float cover, stars;
      float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec3 d = normalize(vDir);
        float y = max(d.y, 0.0);
        vec3 c = mix(haze, mid, smoothstep(0.0, 0.18, y));
        c = mix(c, zenith, smoothstep(0.12, 0.7, y));
        float s = max(dot(d, sun), 0.0);
        c += glow * (pow(s, 6.0) * 0.45 + pow(s, 60.0) * 0.5) * (1.0 - smoothstep(0.1, 0.6, y));
        if (stars < 0.5 || glow.r > 0.6) c += vec3(1.0, 0.85, 0.6) * smoothstep(0.9993, 0.9996, s) * 2.0 * (1.0 - cover);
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
        vec3 cell = floor(d * 260.0);
        float star = step(0.9965, h21(cell.xy + cell.z * 17.0));
        c += vec3(stars * star * smoothstep(0.08, 0.35, y)) * 0.8;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  m.name = 'sky-dome';
  return m;
}
