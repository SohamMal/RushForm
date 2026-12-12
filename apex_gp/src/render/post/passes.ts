import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/**
 * Camera motion blur. Each pixel's world position is rebuilt from depth and re-projected with
 * last frame's view-projection, giving the screen-space motion caused by the camera. Pixels on
 * the player car (inside its body box) move with the camera, so they stay sharp. Samples that
 * land on something nearer than the pixel are skipped, so the car does not smear into the scene.
 * Blur length models a fixed shutter time, so it does not depend on the frame rate.
 * It also clamps extreme HDR values (the sun disc) so the bloom after it stays local.
 */
export class MotionBlurPass extends Pass {
  private readonly quad: FullScreenQuad;
  private readonly mat: THREE.ShaderMaterial;
  private readonly prevViewProj = new THREE.Matrix4();
  private readonly viewProj = new THREE.Matrix4();
  private hasPrev = false;
  /** Shutter time in seconds (1/90 s reads as "fast" without smearing the picture). */
  shutter = 1 / 90;

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    super();
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: null }, tDepth: { value: null },
        invViewProj: { value: new THREE.Matrix4() }, prevViewProj: { value: new THREE.Matrix4() },
        carInv: { value: new THREE.Matrix4() }, carCenter: { value: new THREE.Vector3(0.35, 0.64, 0) }, carHalf: { value: new THREE.Vector3(3.05, 0.62, 1.12) },
        scale: { value: 0 }, maxPx: { value: 26 }, resolution: { value: new THREE.Vector2(1, 1) },
      },
      defines: { CLAMP: '6.0' },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor; uniform sampler2D tDepth;
        uniform mat4 invViewProj; uniform mat4 prevViewProj; uniform mat4 carInv;
        uniform vec3 carCenter; uniform vec3 carHalf;
        uniform float scale; uniform float maxPx; uniform vec2 resolution;
        varying vec2 vUv;
        void main() {
          vec4 col = texture2D(tColor, vUv);
          col.rgb = min(col.rgb, vec3(CLAMP)); // the sun disc is ~1e4: keep it from flooding the bloom
          float d = min(texture2D(tDepth, vUv).x, 0.99995);
          vec4 wp = invViewProj * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
          wp /= wp.w;
          vec3 lp = (carInv * wp).xyz - carCenter;
          if (all(lessThan(abs(lp), carHalf))) { gl_FragColor = col; return; }
          vec4 pp = prevViewProj * wp;
          vec2 vel = (vUv - (pp.xy / pp.w * 0.5 + 0.5)) * scale;
          float px = length(vel * resolution);
          if (px < 0.75) { gl_FragColor = col; return; }
          if (px > maxPx) vel *= maxPx / px;
          vec3 acc = col.rgb; float w = 1.0;
          for (int i = 0; i < 10; i++) {
            float t = (float(i) + 0.5) / 10.0 - 0.5;
            vec2 uv = vUv + vel * t;
            if (texture2D(tDepth, uv).x < d - 0.00002) continue; // nearer object: don't pull it in
            acc += min(texture2D(tColor, uv).rgb, vec3(CLAMP)); w += 1.0;
          }
          gl_FragColor = vec4(acc / w, col.a);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.mat);
  }

  /** Forget last frame's camera (after a teleport or camera switch). */
  reset(): void { this.hasPrev = false; }

  /** Call once per frame before rendering. */
  setFrame(dt: number, car: THREE.Object3D | null): void {
    const u = this.mat.uniforms;
    this.camera.updateMatrixWorld();
    this.viewProj.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    u['invViewProj'].value.copy(this.viewProj).invert();
    u['prevViewProj'].value.copy(this.hasPrev ? this.prevViewProj : this.viewProj);
    u['scale'].value = dt > 1e-4 ? Math.min(1, this.shutter / dt) : 0;
    if (car) u['carInv'].value.copy(car.matrixWorld).invert();
    else u['carInv'].value.makeTranslation(1e6, 1e6, 1e6);
    this.prevViewProj.copy(this.viewProj);
    this.hasPrev = true;
  }

  /** Scene depth when the scene is not rendered into the composer's buffers (see SceneRig); else the read buffer's. */
  depth: THREE.Texture | null = null;
  /** Scene colour when the scene is not copied into the composer's buffers first (SceneRig `skipSceneCopy`); else the read buffer's. */
  colorSource: THREE.Texture | null = null;

  override setSize(w: number, h: number): void { this.mat.uniforms['resolution'].value.set(w, h); }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    this.mat.uniforms['tColor'].value = this.colorSource ?? readBuffer.texture;
    this.mat.uniforms['tDepth'].value = this.depth ?? readBuffer.depthTexture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  override dispose(): void { this.mat.dispose(); this.quad.dispose(); }
}

/**
 * Display-space colour grade after tone mapping: contrast, saturation, warm highlights / cool
 * shadows, a soft vignette and 1-LSB dither (removes sky banding).
 * With `fuseOutput` it also does what three's OutputPass does (tone mapping from the renderer, then the
 * sRGB transfer function) in the same shader, so the chain has one full-screen pass fewer; the maths is the
 * same, only the half-float round trip between the two passes is gone.
 */
export class GradePass extends Pass {
  private readonly quad: FullScreenQuad;
  private readonly mat: THREE.ShaderMaterial;
  readonly uniforms: Record<string, THREE.IUniform>;
  private outputColorSpace: string | null = null;
  private toneMapping: THREE.ToneMapping | null = null;

  constructor(private readonly fuseOutput = false) {
    super();
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null }, toneMappingExposure: { value: 1 },
        contrast: { value: 1.1 }, saturation: { value: 0.94 },
        shadowTint: { value: new THREE.Vector3(-0.006, 0.0, 0.012) }, highlightTint: { value: new THREE.Vector3(1.03, 1.0, 0.95) },
        vignette: { value: 0.28 },
      },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform float contrast; uniform float saturation;
        uniform vec3 shadowTint; uniform vec3 highlightTint; uniform float vignette;
        ${fuseOutput ? '#include <tonemapping_pars_fragment>' /* the sRGB transfer functions come with every ShaderMaterial */ : ''}
        varying vec2 vUv;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec4 src = texture2D(tDiffuse, vUv);
          vec3 c = src.rgb;
          ${fuseOutput ? `
          #ifdef LINEAR_TONE_MAPPING
            c = LinearToneMapping(c);
          #elif defined( REINHARD_TONE_MAPPING )
            c = ReinhardToneMapping(c);
          #elif defined( CINEON_TONE_MAPPING )
            c = CineonToneMapping(c);
          #elif defined( ACES_FILMIC_TONE_MAPPING )
            c = ACESFilmicToneMapping(c);
          #elif defined( AGX_TONE_MAPPING )
            c = AgXToneMapping(c);
          #elif defined( NEUTRAL_TONE_MAPPING )
            c = NeutralToneMapping(c);
          #endif
          #ifdef SRGB_TRANSFER
            c = sRGBTransferOETF(vec4(c, 1.0)).rgb;
          #endif` : ''}
          c = (c - 0.5) * contrast + 0.5;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, saturation);
          c += shadowTint * (1.0 - smoothstep(0.0, 0.5, l));
          c *= mix(vec3(1.0), highlightTint, smoothstep(0.4, 1.0, l));
          vec2 q = vUv - 0.5;
          c *= 1.0 - vignette * dot(q, q) * 1.6;
          c += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
          gl_FragColor = vec4(clamp(c, 0.0, 1.0), src.a);
        }`,
      depthTest: false, depthWrite: false,
      // When this is the last pass (High: no FXAA after it) three.js would add its own tone mapping
      // functions for the screen, on top of the ones included above, and the shader would not compile.
      toneMapped: false,
    });
    this.mat = mat;
    this.uniforms = mat.uniforms;
    this.quad = new FullScreenQuad(mat);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    this.uniforms['tDiffuse'].value = readBuffer.texture;
    if (this.fuseOutput) {
      this.uniforms['toneMappingExposure'].value = renderer.toneMappingExposure;
      // Same defines as three's OutputPass, rebuilt when the renderer's settings change.
      if (this.outputColorSpace !== renderer.outputColorSpace || this.toneMapping !== renderer.toneMapping) {
        this.outputColorSpace = renderer.outputColorSpace; this.toneMapping = renderer.toneMapping;
        const d: Record<string, string> = {};
        if (THREE.ColorManagement.getTransfer(renderer.outputColorSpace) === THREE.SRGBTransfer) d['SRGB_TRANSFER'] = '';
        const names: Partial<Record<THREE.ToneMapping, string>> = {
          [THREE.LinearToneMapping]: 'LINEAR_TONE_MAPPING', [THREE.ReinhardToneMapping]: 'REINHARD_TONE_MAPPING', [THREE.CineonToneMapping]: 'CINEON_TONE_MAPPING',
          [THREE.ACESFilmicToneMapping]: 'ACES_FILMIC_TONE_MAPPING', [THREE.AgXToneMapping]: 'AGX_TONE_MAPPING', [THREE.NeutralToneMapping]: 'NEUTRAL_TONE_MAPPING',
        };
        const n = names[renderer.toneMapping]; if (n) d[n] = '';
        this.mat.defines = d; this.mat.needsUpdate = true;
      }
    }
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  override dispose(): void { this.quad.material.dispose(); this.quad.dispose(); }
}

/**
 * Exhaust heat haze: refracts what is seen through the hot plume behind the car. The plume is a
 * tapered capsule in screen space from the exhaust (p0) to a point behind it (p1); inside it the
 * image is sampled with a drifting noise offset. Only pixels farther away than the plume are
 * distorted (from the depth buffer), so the car itself stays sharp. Set the plume each frame with
 * `setPlume`; strength 0 disables the pass's work.
 */
export class HeatHazePass extends Pass {
  private readonly quad: FullScreenQuad;
  readonly uniforms: Record<string, THREE.IUniform>;
  /** Depth of the scene render this frame (set by the scene before each frame). */
  depth: THREE.DepthTexture | null = null;

  constructor() {
    super();
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null }, tDepth: { value: null },
        p0: { value: new THREE.Vector2() }, p1: { value: new THREE.Vector2() },
        r0: { value: 0.02 }, r1: { value: 0.06 }, plumeDepth: { value: 5 },
        cameraNear: { value: 0.05 }, cameraFar: { value: 3000 },
        aspect: { value: 1 }, time: { value: 0 }, strength: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        #include <packing>
        uniform sampler2D tDiffuse; uniform sampler2D tDepth;
        uniform vec2 p0; uniform vec2 p1; uniform float r0; uniform float r1; uniform float plumeDepth;
        uniform float cameraNear; uniform float cameraFar; uniform float aspect; uniform float time; uniform float strength;
        varying vec2 vUv;
        float viewZ(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cameraNear, cameraFar); }
        float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
        }
        void main() {
          vec4 base = texture2D(tDiffuse, vUv);
          if (strength <= 0.0) { gl_FragColor = base; return; }
          vec2 k = vec2(aspect, 1.0);
          vec2 pa = (vUv - p0) * k, ba = (p1 - p0) * k;
          float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0);
          float r = mix(r0, r1, h);
          float d = length(pa - ba * h);
          float m = (1.0 - smoothstep(r * 0.35, r, d)) * (1.0 - h * h) * smoothstep(0.0, 0.06, h);
          if (m <= 0.001 || viewZ(vUv) < plumeDepth - 0.4) { gl_FragColor = base; return; }
          // Scale the ripples with the plume's size on screen so they look the same at any distance.
          vec2 q = vUv * k / max(r0, 1e-4) * 0.9 + vec2(0.0, time * 2.5);
          vec2 off = vec2(vnoise(q) - 0.5, vnoise(q + 17.3) - 0.5) * r0 * 0.5 * strength * m;
          vec2 uv2 = vUv + off;
          // Never pull the car (nearer than the plume) into the background.
          gl_FragColor = viewZ(uv2) < plumeDepth - 0.4 ? base : texture2D(tDiffuse, uv2);
        }`,
      depthTest: false, depthWrite: false,
    });
    this.uniforms = mat.uniforms;
    this.quad = new FullScreenQuad(mat);
  }

  /**
   * Plume from `exhaust` to `tail` (world points), with `strength` 0..1. Off when the exhaust is
   * behind the camera or off screen.
   */
  setPlume(camera: THREE.PerspectiveCamera, exhaust: THREE.Vector3, tail: THREE.Vector3, strength: number, time: number): void {
    const u = this.uniforms;
    const a = exhaust.clone().project(camera), b = tail.clone().project(camera);
    const zView = -exhaust.clone().applyMatrix4(camera.matrixWorldInverse).z;
    const visible = zView > 0.3 && a.z < 1 && Math.abs(a.x) < 1.3 && Math.abs(a.y) < 1.3;
    u['strength'].value = visible ? strength : 0;
    this.enabled = visible && strength > 0.01; // skipped entirely when there is nothing to draw
    if (!this.enabled) return;
    u['p0'].value.set(a.x * 0.5 + 0.5, a.y * 0.5 + 0.5);
    u['p1'].value.set(b.x * 0.5 + 0.5, b.y * 0.5 + 0.5);
    // Screen radius (in units of screen height) of a 0.12 m nozzle plume, widening to 0.5 m.
    const pxPerM = 1 / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * zView);
    const zTail = Math.max(0.3, -tail.clone().applyMatrix4(camera.matrixWorldInverse).z);
    const pxPerMTail = 1 / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * zTail);
    u['r0'].value = 0.12 * pxPerM;
    u['r1'].value = 0.5 * pxPerMTail;
    u['plumeDepth'].value = Math.min(zView, zTail);
    u['cameraNear'].value = camera.near; u['cameraFar'].value = camera.far;
    u['aspect'].value = camera.aspect;
    u['time'].value = time;
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    this.uniforms['tDiffuse'].value = readBuffer.texture;
    this.uniforms['tDepth'].value = this.depth;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  override dispose(): void { this.quad.dispose(); }
}
