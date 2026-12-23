import * as THREE from 'three';

/**
 * A monsoon sunset worked out once while loading (visual only): real volumes of cloud lit from below by a low sun, with
 * shafts of light between them. Kept as one picture of the upper half of the sky, which the sea and the wet road mirror.
 */
export const skyU = { uSky: { value: null as THREE.Texture | null }, uSkySun: { value: new THREE.Vector3(0, 1, 0) }, uSkyHaze: { value: new THREE.Color() } };
/** Lookup shared by everything that mirrors the sky; `lod` blurs it. */
export const SKY_GLSL = `
  uniform sampler2D uSky; uniform vec3 uSkySun;
  vec3 skyAt(vec3 d, float lod) { return textureLod(uSky, vec2(atan(d.z, d.x) / 6.2831853 + 0.5, sqrt(clamp(d.y, 0.00002, 1.0))), lod).rgb; }`;

export function bakeSky(renderer: THREE.WebGLRenderer, scene: THREE.Scene, dome: THREE.Mesh, sun: THREE.Vector3, haze: THREE.Color): void {
  const W = 4096, H = 1024, opts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, generateMipmaps: false } as const;
  const raw = new THREE.WebGLRenderTarget(W, H, opts), out = new THREE.WebGLRenderTarget(W, H, { ...opts, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true });
  const vertexShader = 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', uniforms = { sun: { value: sun.clone().normalize() }, haze: { value: haze }, t: { value: raw.texture } };
  const head = `varying vec2 v; uniform vec3 sun, haze; uniform sampler2D t;
    vec3 ray(vec2 p) { float a = (p.x - 0.5) * 6.2831853, y = p.y * p.y, r = sqrt(max(1.0 - y * y, 0.0)); return vec3(cos(a) * r, y, sin(a) * r); }`;
  const clouds = new THREE.ShaderMaterial({ uniforms, vertexShader, depthTest: false, depthWrite: false, fragmentShader: `${head}
    float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
    float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0);
      return mix(mix(mix(h31(i), h31(i + e.yxx), f.x), mix(h31(i + e.xyx), h31(i + e.yyx), f.x), f.y), mix(mix(h31(i + e.xxy), h31(i + e.yxy), f.x), mix(h31(i + e.xyy), h31(i + e.yyy), f.x), f.y), f.z); }
    float fb(vec3 p, int n) { float a = 0.0, w = 0.5; for (int i = 0; i < 6; i++) { if (i >= n) break; a += w * n3(p); p = p * 2.03 + 17.1; w *= 0.5; } return a; }
    const float LO = 1.0, HI = 4.4; // kilometres
    float dens(vec3 p, int n) {
      float h = (p.y - LO) / (HI - LO); if (h < 0.0 || h > 1.0) return 0.0;
      float where_ = fb(vec3(p.x * 0.16 + 4.0, 3.0, p.z * 0.16 - 2.0), 3), tall = smoothstep(0.36, 0.62, where_);
      float shape = smoothstep(0.0, 0.09, h) * (1.0 - smoothstep(0.18 + 0.72 * tall, 0.34 + 0.72 * tall, h));
      return clamp((fb(p * vec3(0.72, 0.95, 0.72), n) - mix(0.60, 0.40, tall)) * 4.6 * shape - 0.10, 0.0, 1.0); }
    void main() {
      vec3 d = ray(v); float to = max(dot(d, sun), 0.0), y = d.y, near = pow(to, 5.0);
      vec3 edge = haze * mix(vec3(0.82, 0.94, 1.12), vec3(1.50, 0.92, 0.50), pow(to, 5.0)); // the same haze the ground fades into
      vec3 c = mix(edge, mix(vec3(0.27, 0.27, 0.33), vec3(0.86, 0.38, 0.14), near), smoothstep(0.0, 0.10, y)); c = mix(c, mix(vec3(0.115, 0.165, 0.27), vec3(0.34, 0.24, 0.22), near), smoothstep(0.08, 0.32, y)); c = mix(c, vec3(0.040, 0.085, 0.19), smoothstep(0.26, 0.85, y));
      c += vec3(1.0, 0.45, 0.13) * (pow(to, 40.0) * 0.30 + pow(to, 260.0) * 1.0);
      // High thin ice, combed out by the wind.
      vec2 q = d.xz / (y + 0.10); float ice = smoothstep(0.42, 0.80, fb(vec3(q.x * 0.9 + q.y * 0.5, q.y * 2.6 - q.x * 1.2, 7.0) + fb(vec3(q * 0.7, 2.0), 3) * 1.6, 6)) * smoothstep(0.03, 0.22, y);
      c = mix(c, mix(vec3(0.40, 0.36, 0.38), vec3(1.15, 0.56, 0.26), pow(to, 2.0)), ice * 0.55);
      float through = 1.0; vec3 glow = vec3(0.0);
      if (y > 0.012) { float a = LO / y, b = min(HI / y, a + 26.0), dt = (b - a) / 72.0; vec3 L = normalize(sun + vec3(0.0, 0.05, 0.0)); float jitter = h31(vec3(gl_FragCoord.xy, 1.0));
        for (int i = 0; i < 72; i++) { float s = a + (float(i) + jitter) * dt; if (s > 46.0 || through < 0.02) break; vec3 p = d * s; float k = dens(p, 6); if (k < 0.004) continue;
          float dark = 0.0; for (int j = 1; j <= 5; j++) dark += dens(p + L * 0.17 * float(j * j) * 0.55, 4) * float(j) * 0.55; // cloud between here and the sun
          float h = (p.y - LO) / (HI - LO), reach = exp(-dark * 1.25), back = 0.55 + 2.6 * pow(to, 12.0) * exp(-dark * 0.4);
          vec3 lit = mix(mix(vec3(0.62, 0.40, 0.33), vec3(0.80, 0.66, 0.58), h), mix(vec3(1.35, 0.40, 0.13), vec3(1.45, 0.72, 0.36), h), pow(to, 3.0)) * reach * back + mix(vec3(0.095, 0.095, 0.125), vec3(0.085, 0.10, 0.15), h) * (0.50 + 0.5 * h);
          float al = 1.0 - exp(-k * dt * 5.5), air = exp(-s * 0.040); lit = mix(edge * 0.95, lit, air); glow += through * al * lit; through *= 1.0 - al; } }
      c = c * through + glow; c = mix(c, edge, 1.0 - smoothstep(0.0, 0.055, y));
      gl_FragColor = vec4(c, mix(1.0, through, smoothstep(0.012, 0.05, y))); }` });
  const shafts = new THREE.ShaderMaterial({ uniforms, vertexShader, depthTest: false, depthWrite: false, fragmentShader: `${head}
    vec2 at(vec3 d) { return vec2(atan(d.z, d.x) / 6.2831853 + 0.5, sqrt(max(d.y, 0.0))); }
    void main() { vec4 s = texture2D(t, v); vec3 d = ray(v), c = s.rgb; float to = max(dot(d, sun), 0.0), open_ = 0.0, w = 0.0;
      for (int i = 1; i <= 48; i++) { float k = float(i) / 48.0; vec3 q = normalize(mix(d, sun, k)); float g = 0.4 + k; open_ += texture2D(t, at(q)).a * g; w += g; }
      open_ /= w; float fan = pow(to, 7.0) * smoothstep(1.0, 0.985, to) ; c = c * mix(1.0, 0.62 + 0.70 * open_, fan) + vec3(1.0, 0.42, 0.14) * pow(open_, 2.4) * fan * 0.62;
      gl_FragColor = vec4(c, s.a); }` });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), clouds), cam = new THREE.Camera(), old = renderer.getRenderTarget(); quad.frustumCulled = false;
  // In strips, so a slow graphics chip never holds the screen for long.
  raw.scissorTest = true; for (let x = 0; x < W; x += 256) { raw.scissor.set(x, 0, 256, H); renderer.setRenderTarget(raw); renderer.render(quad, cam); renderer.getContext().flush(); }
  quad.material = shafts; renderer.setRenderTarget(out); renderer.render(quad, cam); renderer.setRenderTarget(old); raw.dispose(); clouds.dispose(); shafts.dispose(); quad.geometry.dispose();
  const tex = out.texture; tex.isRenderTargetTexture = false; skyU.uSky.value = tex; skyU.uSkySun.value.copy(sun).normalize(); skyU.uSkyHaze.value.copy(haze);

  const drawn = (disk: number) => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { ...skyU },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vDir; ${SKY_GLSL}
      void main() { vec3 d = normalize(vDir), c = skyAt(d, 0.0); if (d.y < 0.0) c *= mix(1.0, 0.42, smoothstep(0.0, -0.25, d.y));
        float s = dot(d, uSkySun); c += ${disk.toFixed(1)} * (vec3(1.0, 0.62, 0.28) * smoothstep(0.99984, 0.99990, s) * 9.0 + vec3(1.0, 0.42, 0.12) * pow(max(s, 0.0), 1500.0) * 1.2);
        gl_FragColor = vec4(c, 1.0); }` });
  (dome.material as THREE.Material).dispose(); dome.material = drawn(1);
  // The same sky lights the shade and shows in paintwork.
  const room = new THREE.Scene(), plain = drawn(0), ball = new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), plain), pmrem = new THREE.PMREMGenerator(renderer); room.add(ball); scene.environment = pmrem.fromScene(room, 0, 0.1, 100).texture; pmrem.dispose(); plain.dispose(); ball.geometry.dispose();
}
