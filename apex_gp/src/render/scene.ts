import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { CopyShader } from 'three/examples/jsm/shaders/CopyShader.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { GradePass, HeatHazePass, MotionBlurPass } from './post/passes';
import { SHADOW_ONLY_LAYER } from './car/carLod';
import { venueOf, type SkyTheme } from './track/themes';
import { paintDome, skyDome } from './skyDome';
import { climateAt, mixSky, sunDirection, type ClimateKey } from './climate';
import { setAir } from './track/realKit';

export type QualityPreset = 'low' | 'medium' | 'high';

export interface PresetSpec {
  pixelRatioCap: number;
  /** Cascaded sun shadows: 0 = none. */
  cascades: number;
  shadowMapSize: number;
  /** Distance (m) covered by the shadow cascades. */
  shadowFar: number;
  /** MSAA samples on the HDR scene buffer (0 = FXAA instead). */
  msaa: number;
  bloom: boolean;
  motionBlur: boolean;
  /** Exhaust heat haze; defaults to on with bloom. */
  haze?: boolean;
  /** Scale on the drawing-buffer resolution after the pixel-ratio cap (1 = native). */
  renderScale?: number;
  /** Depth texture of the scene buffer as 32-bit float (true) or 24-bit integer (false). */
  depthFloat?: boolean;
  /** Tone mapping, sRGB and colour grade in one full-screen pass instead of two (default on; the picture is the same). */
  fuseOutputGrade?: boolean;
  /** Motion blur reads the scene buffer directly instead of a full-screen copy of it (default on; needs motion blur and no MSAA). */
  skipSceneCopy?: boolean;
}
export const PRESETS: Record<QualityPreset, PresetSpec> = {
  low: { pixelRatioCap: 1, cascades: 0, shadowMapSize: 1024, shadowFar: 0, msaa: 0, bloom: false, motionBlur: false },
  // Medium uses FXAA: 4x MSAA cost ~2.4x the frame time on an integrated GPU (AMD 860M, 20-car race 25–38 → 59–69 FPS; docs/perf/sweep-medium-860m-aa.json).
  medium: { pixelRatioCap: 1.5, cascades: 3, shadowMapSize: 2048, shadowFar: 220, msaa: 0, bloom: true, motionBlur: true },
  high: { pixelRatioCap: 2, cascades: 4, shadowMapSize: 2048, shadowFar: 420, msaa: 4, bloom: true, motionBlur: true },
};

/**
 * Developer overrides of single preset settings from the URL, e.g. `?spec=msaa:0,bloom:0,renderScale:0.8`
 * (numbers, or 0/1 for on/off). Used for one-variable performance comparisons; unknown keys are ignored.
 */
export function specOverrides(search: string): Partial<PresetSpec> {
  const raw = new URLSearchParams(search).get('spec');
  const out: Record<string, number | boolean> = {};
  if (!raw) return out;
  const bools = new Set(['bloom', 'motionBlur', 'haze', 'depthFloat', 'fuseOutputGrade', 'skipSceneCopy']);
  const nums = new Set(['pixelRatioCap', 'cascades', 'shadowMapSize', 'shadowFar', 'msaa', 'renderScale']);
  for (const part of raw.split(',')) {
    const [k, v] = part.split(':');
    const n = Number(v);
    if (!Number.isFinite(n)) continue;
    if (bools.has(k)) out[k] = n !== 0;
    else if (nums.has(k)) out[k] = n;
  }
  return out as Partial<PresetSpec>;
}

/** Scale on the stock sky shader so the sky sits just above sunlit white (see constructor). */
const SKY_EXPOSURE = 0.19;

/**
 * Reflection/ambient environment: an outdoor sky dome (blue zenith, hazy horizon, darker grass
 * below and a bright sun disc), prefiltered with PMREM. Values are kept in a calibrated LDR range
 * except the small sun disc, which gives clear-coat paint its sun glint without blowing out.
 */
function outdoorEnvironment(renderer: THREE.WebGLRenderer, sunDir: THREE.Vector3, theme: SkyTheme): THREE.Texture {
  const scene = new THREE.Scene();
  const haze = new THREE.Color(theme.haze); // sRGB hex → linear working colour
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { zen: { value: new THREE.Color(theme.dome?.zenith ?? 0x4d7cc4) }, sun: { value: sunDir.clone().normalize() }, haze: { value: new THREE.Vector3(haze.r, haze.g, haze.b) } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec3 vDir; uniform vec3 sun; uniform vec3 haze; uniform vec3 zen;
      void main() {
        vec3 d = normalize(vDir);
        vec3 zenith = zen, ground = vec3(0.05, 0.075, 0.035);
        vec3 c = d.y > 0.0 ? mix(haze, zenith, pow(d.y, 0.5)) : mix(haze * 0.55, ground, pow(-d.y, 0.3));
        // Skyline: a dark, uneven tree line with a few grandstands (pale roof edge over dark seating), and
        // a pale band of advertising boards just below the horizon. It gives glossy paint the dark/bright
        // horizon line that makes it read as polished. Narrow in elevation, so the ambient barely changes.
        float az = atan(d.z, d.x);
        float h = 0.03 + 0.03 * (0.5 + 0.5 * sin(az * 5.0 + 1.0)) * (0.6 + 0.4 * sin(az * 17.0 + 2.0));
        float stand = step(0.72, fract(az * 2.3));
        if (d.y > -0.004 && d.y < h) c = mix(vec3(0.03, 0.045, 0.03), d.y > h - 0.007 ? vec3(0.55, 0.57, 0.6) : vec3(0.08, 0.085, 0.1), stand);
        else if (d.y <= -0.004 && d.y > -0.014) c = vec3(0.42, 0.44, 0.46);
        float s = max(dot(d, sun), 0.0);
        c += vec3(1.0, 0.92, 0.8) * (pow(s, 1200.0) * 30.0 + pow(s, 16.0) * 0.35);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), mat));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(scene, 0, 0.1, 100).texture;
  pmrem.dispose();
  mat.dispose();
  return tex;
}

/** Renders the scene into its own target (keeping its depth texture out of the post buffers), then copies the colour into the chain. */
class SeparateScenePass extends Pass {
  private readonly quad: FullScreenQuad;
  private readonly mat: THREE.ShaderMaterial;
  /** With `copy` false the colour stays in the scene's own target and the next pass has to read it from there. */
  constructor(private readonly scene: THREE.Scene, private readonly camera: THREE.Camera, private readonly target: THREE.WebGLRenderTarget, private readonly copy = true) {
    super();
    this.needsSwap = false;
    this.mat = new THREE.ShaderMaterial({ ...CopyShader, uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms), depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.mat);
  }
  override render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    if (!this.copy) return;
    this.mat.uniforms['tDiffuse'].value = this.target.texture;
    renderer.setRenderTarget(read);
    this.quad.render(renderer);
  }
  override dispose(): void { this.mat.dispose(); this.quad.dispose(); }
}

/**
 * Bumped whenever any object is added anywhere (Object3D.add / attach), so the renderer walks the
 * scene for new materials only after the scene graph changed instead of on every frame.
 */
let sceneGeneration = 0;
{
  const proto = THREE.Object3D.prototype as THREE.Object3D & { __apexGen?: boolean };
  if (!proto.__apexGen) {
    proto.__apexGen = true;
    const add = proto.add, attach = proto.attach;
    proto.add = function (this: THREE.Object3D, ...objs: THREE.Object3D[]) { sceneGeneration++; return add.apply(this, objs); };
    proto.attach = function (this: THREE.Object3D, obj: THREE.Object3D) { sceneGeneration++; return attach.call(this, obj); };
  }
}

const drawable = (o: THREE.Object3D): o is THREE.Mesh => (o as THREE.Mesh).isMesh || (o as unknown as THREE.Points).isPoints || (o as unknown as THREE.Line).isLine;
/** Split places into portions of about `limit` bytes of shapes and pictures that have not been counted yet. */
function portions(places: readonly THREE.Object3D[], limit: number): { place: THREE.Object3D; items: Set<THREE.Object3D> }[] {
  const seen = new Set<object>(), out: { place: THREE.Object3D; items: Set<THREE.Object3D> }[] = [];
  const once = (o: object, bytes: number): number => { if (seen.has(o)) return 0; seen.add(o); return bytes; };
  for (const place of places) {
    let items = new Set<THREE.Object3D>(), size = 0;
    place.traverse((o) => {
      if (!drawable(o)) return;
      let own = 0; for (const a of [...Object.values(o.geometry.attributes), o.geometry.index]) if (a) own += once(a, a.array.byteLength);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (!seen.has(m)) { seen.add(m); for (const v of Object.values(m) as unknown[]) if (v instanceof THREE.Texture) { const im = v.image as { width?: number; height?: number } | null; own += once(v, (im?.width ?? 0) * (im?.height ?? 0) * 5.3); } }
      if (items.size && size + own > limit) { out.push({ place, items }); items = new Set(); size = 0; }
      items.add(o); size += own;
    });
    if (items.size) out.push({ place, items });
  }
  return out;
}

/**
 * Renderer, sky, lighting and the post-processing chain.
 * Lighting: physical sky shader for the backdrop, an outdoor PMREM environment for reflections
 * and ambient, a hemisphere fill, and the sun with cascaded shadow maps over the whole view
 * (Medium/High). Post: HDR scene buffer (MSAA) → camera motion blur → bloom → ACES tone map +
 * sRGB → colour grade (→ FXAA on Low).
 */
export class SceneRig {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly preset: QualityPreset;
  private readonly spec: PresetSpec;
  readonly sunDir: THREE.Vector3;
  readonly sky: THREE.Object3D;
  private readonly theme: SkyTheme;
  private readonly outdoorFog: THREE.Fog;
  private readonly fill: THREE.HemisphereLight;
  private readonly climate: ClimateKey[] | undefined;
  /** Reflection environments along the climate, by key pair and step (made up front, so none is made while driving). */
  private readonly environments = new Map<string, THREE.Texture>();
  private climateState = '';
  private readonly sun: THREE.DirectionalLight | null = null;
  private readonly csm: CSM | null = null;
  private readonly csmMaterials = new WeakSet<THREE.Material>();
  readonly composer: EffectComposer;
  private readonly motionBlur: MotionBlurPass | null = null;
  /** Exhaust heat haze (Medium and High); main.ts sets the plume each frame. */
  readonly heatHaze: HeatHazePass | null = null;
  /** Pixel ratio of the preset (device ratio, capped, times the preset's render scale). */
  private basePixelRatio = 1;
  /** Switch between the dark 3D lobby studio backdrop and the outdoor race sky/fog. */
  setLobbyMode(active: boolean): void {
    this.sky.visible = !active;
    this.scene.background = active ? new THREE.Color(0x07090e) : null;
    this.scene.fog = active ? new THREE.Fog(0x07090e, 14, 38) : this.outdoorFog;
  }

  /** Dynamic-resolution scale on top of the preset (1 = full; see dynamicResolution.ts). */
  dynamicScale = 1;

  /** True while the browser has taken the WebGL context away (rendering is skipped). */
  contextLost = false;
  /** Called when the WebGL context is lost / restored (main.ts pauses and tells the player). */
  onContextLost: (() => void) | null = null;
  onContextRestored: (() => void) | null = null;
  /** The scene's own render target when it cannot share the composer's buffers (no MSAA, see constructor). */
  private sceneTarget: THREE.WebGLRenderTarget | null = null;
  private lastFov = 0;
  private lastAspect = 0;

  /**
   * `overrides` change single preset settings (developer use: `?spec=msaa:0,bloom:0` in main.ts),
   * for one-variable performance comparisons.
   */
  constructor(container: HTMLElement, preset: QualityPreset, overrides: Partial<PresetSpec> = {}, venue = 'monza') {
    const theme = (this.theme = venueOf(venue).sky);
    this.climate = venueOf(venue).climate;
    this.preset = preset;
    const spec = (this.spec = { ...PRESETS[preset], ...overrides });
    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    if (!renderer.capabilities.isWebGL2) throw new Error('WebGL2 is required');
    this.basePixelRatio = Math.min(window.devicePixelRatio, spec.pixelRatioCap) * (spec.renderScale ?? 1);
    renderer.setPixelRatio(this.basePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = spec.cascades > 0;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.05, 3000);

    // Backdrop: physical sky.
    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - theme.elevation), THREE.MathUtils.degToRad(theme.azimuth));
    const sky = new Sky();
    sky.scale.setScalar(4000);
    const u = sky.material.uniforms;
    // Turbidity 5 / mie .006: a hazier afternoon sky (3.5 was a deep, clear blue). Above ~8 the
    // sunlight on the clouds turns pink.
    u['turbidity'].value = theme.turbidity;
    u['rayleigh'].value = 1.0;
    u['mieCoefficient'].value = 0.006;
    u['mieDirectionalG'].value = 0.82;
    u['sunPosition'].value.copy(this.sunDir);
    u['cloudCoverage'].value = theme.clouds;
    u['cloudDensity'].value = 0.5;
    // The stock sky is ~5–10x brighter than a sunlit white surface (real: the other way round),
    // which washed out the scene under tone mapping and fed the whole sky into the bloom. Its
    // colours are also a saturated, cartoon-like blue away from the sun (2026-12-05 comparison
    // with reference screenshots), so after scaling: 15 % less saturation, a light veil of haze
    // over the whole dome, and a horizon that fades into exactly the fog colour, so distant
    // scenery melts into the sky instead of standing against a blue band.
    const hz = new THREE.Color(theme.haze); // linear working colour, as the fog renders it
    sky.material.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', /* glsl */ `
        vec3 c = texColor * ${SKY_EXPOSURE.toFixed(3)};
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, 0.85);
        float hzw = 1.0 - smoothstep(0.0, 0.3, max(direction.y, 0.0));
        c = mix(c, vec3(${hz.r.toFixed(4)}, ${hz.g.toFixed(4)}, ${hz.b.toFixed(4)}), clamp(hzw * hzw * 0.85 + 0.1, 0.0, 1.0));
        gl_FragColor = vec4( c, 1.0 );`);
    };
    this.sky = theme.dome ? skyDome(theme, this.sunDir) : sky;
    this.scene.add(this.sky);

    this.scene.environment = outdoorEnvironment(renderer, this.sunDir, theme);
    this.scene.environmentIntensity = 0.85;
    // Aerial perspective: haze starts close and builds slowly, so the far end of a straight and the
    // distant stands soften (was 300–2200 m: everything up to 300 m equally crisp).
    this.outdoorFog = new THREE.Fog(theme.haze, theme.fogNear, theme.fogFar);
    this.scene.fog = this.outdoorFog;
    this.fill = new THREE.HemisphereLight(...theme.fill);
    this.scene.add(this.fill);
    this.buildEnvironments();

    if (spec.cascades > 0) {
      const csm = new CSM({
        camera: this.camera, parent: this.scene, cascades: spec.cascades, maxFar: spec.shadowFar,
        mode: 'custom', shadowMapSize: spec.shadowMapSize, lightDirection: this.sunDir.clone().negate(),
        lightIntensity: theme.sunIntensity, lightNear: 1, lightFar: 1200, lightMargin: 120, shadowBias: -0.0002,
        // Tight first cascade for a crisp car shadow in the chase/cockpit views, wide ones for scenery.
        customSplitsCallback: (n: number, _near: number, _far: number, breaks: number[]) => {
          const split = n === 4 ? [0.03, 0.1, 0.32, 1] : [0.055, 0.25, 1];
          breaks.push(...split.slice(0, n));
        },
      });
      csm.fade = true;
      for (const l of csm.lights) {
        l.color.set(theme.sun); l.shadow.normalBias = 0.04;
        // Shadow cameras also see the shadow-only layer (one merged caster per opponent; see carLod.ts).
        l.shadow.camera.layers.enable(SHADOW_ONLY_LAYER);
      }
      this.csm = csm;
    } else {
      const sun = new THREE.DirectionalLight(theme.sun, theme.sunIntensity);
      sun.position.copy(this.sunDir).multiplyScalar(100);
      this.scene.add(sun);
      this.sun = sun;
    }

    // Post chain on a half-float HDR buffer with a depth texture (for motion blur and heat haze).
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const depthType = spec.depthFloat ?? true ? THREE.FloatType : THREE.UnsignedIntType;
    const needsDepth = spec.motionBlur || (spec.haze ?? spec.bloom);
    let composer: EffectComposer;
    if (spec.msaa > 0 || !needsDepth) {
      // With MSAA the scene is drawn into multisampled buffers and resolved into these textures, so
      // later passes may sample the depth while writing to the other buffer of the pair.
      const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: spec.msaa });
      rt.depthTexture = new THREE.DepthTexture(size.x, size.y, depthType);
      composer = new EffectComposer(renderer, rt);
      composer.addPass(new RenderPass(this.scene, this.camera));
    } else {
      // Without MSAA the depth texture would be attached to a buffer a later pass writes while it
      // samples that depth: a WebGL feedback loop (INVALID_OPERATION, black frame). The scene gets
      // its own target instead; its colour is copied into the post chain.
      const sceneRT = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
      sceneRT.depthTexture = new THREE.DepthTexture(size.x, size.y, depthType);
      this.sceneTarget = sceneRT;
      composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, depthBuffer: false }));
      composer.addPass(new SeparateScenePass(this.scene, this.camera, sceneRT, !(spec.skipSceneCopy ?? true) || !spec.motionBlur));
    }
    if (spec.motionBlur) {
      this.motionBlur = new MotionBlurPass(this.camera);
      this.motionBlur.depth = this.sceneTarget?.depthTexture ?? null;
      if (this.sceneTarget && (spec.skipSceneCopy ?? true)) this.motionBlur.colorSource = this.sceneTarget.texture;
      composer.addPass(this.motionBlur);
    }
    if (spec.haze ?? spec.bloom) { this.heatHaze = new HeatHazePass(); composer.addPass(this.heatHaze); } // Medium and High
    if (spec.bloom) composer.addPass(new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.07, 0.2, 2.4));
    const fuse = spec.fuseOutputGrade ?? true;
    if (!fuse) composer.addPass(new OutputPass());
    composer.addPass(new GradePass(fuse));
    if (spec.msaa === 0) composer.addPass(new FXAAPass());
    composer.setSize(window.innerWidth, window.innerHeight);
    this.composer = composer;

    window.addEventListener('resize', () => this.resize());

    // The browser may drop the WebGL context (driver reset, GPU memory pressure, laptop GPU switch).
    // three.js re-uploads geometry and textures by itself once it is restored; the reflection
    // environment was rendered on the GPU, so it is rendered again here.
    const canvas = renderer.domElement;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault(); // tells the browser we want the context back
      this.contextLost = true;
      this.onContextLost?.();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      const old = this.scene.environment;
      this.scene.environment = outdoorEnvironment(renderer, this.sunDir, this.theme);
      old?.dispose();
      this.buildEnvironments();
      this.climateState = '';
      this.onContextRestored?.();
    });
  }

  private steps(i: number, j: number): number {
    const k = this.climate!;
    return k[i].sky === k[j].sky ? 0 : k[j].s - k[i].s > 200 ? 3 : 1;
  }
  private buildEnvironments(): void {
    const k = this.climate;
    if (!k) return;
    for (const t of this.environments.values()) t.dispose();
    this.environments.clear();
    const made = new Map<SkyTheme, THREE.Texture>();
    const make = (sky: SkyTheme): THREE.Texture => { let t = made.get(sky); if (!t) made.set(sky, (t = outdoorEnvironment(this.renderer, sunDirection(sky), sky))); return t; };
    k.forEach((a, i) => { const j = (i + 1) % k.length, n = this.steps(i, j); for (let q = 0; q <= n; q++) this.environments.set(`${i}:${q}`, make(mixSky(a.sky, k[j].sky, n ? q / n : 0))); });
  }

  /** Set the light, sky, haze and reflections for track position `s` (circuits with several climates only). */
  setPlace(s: number, length: number): void {
    const k = this.climate;
    if (!k) return;
    const { i, j, t } = climateAt(k, s, length), same = k[i].sky === k[j].sky, state = `${i}:${same ? 0 : Math.round(t * 400)}`;
    if (state === this.climateState) return;
    this.climateState = state;
    const e = same ? 0 : THREE.MathUtils.smoothstep(t, 0, 1), sky = mixSky(k[i].sky, k[j].sky, e), n = this.steps(i, j);
    sunDirection(sky, this.sunDir);
    paintDome(this.sky as THREE.Mesh, sky, this.sunDir);
    this.outdoorFog.color.set(sky.haze); this.outdoorFog.near = sky.fogNear; this.outdoorFog.far = sky.fogFar;
    this.fill.color.set(sky.fill[0]); this.fill.groundColor.set(sky.fill[1]); this.fill.intensity = sky.fill[2];
    if (this.csm) { this.csm.lightDirection.copy(this.sunDir).negate(); for (const l of this.csm.lights) { l.color.set(sky.sun); l.intensity = sky.sunIntensity; } }
    if (this.sun) { this.sun.color.set(sky.sun); this.sun.intensity = sky.sunIntensity; this.sun.position.copy(this.sunDir).multiplyScalar(100); }
    const env = this.environments.get(`${i}:${Math.round(e * n)}`);
    if (env) this.scene.environment = env;
    setAir(sky.sun, sky.haze, sky.fogNear, sky.fogFar);
  }

  get maxAnisotropy(): number { return this.renderer.capabilities.getMaxAnisotropy(); }

  /** Kept for callers from before cascaded shadows; the cascades follow the camera on their own. */
  followShadow(_focus: THREE.Vector3): void { /* no-op */ }

  /** Forget camera motion (after a teleport, reset or camera switch) so the next frame is not blurred. */
  resetMotion(): void { this.motionBlur?.reset(); }

  /** Set the dynamic-resolution scale (reallocates the render targets; call at most about once a second). */
  setDynamicScale(scale: number): void {
    if (scale === this.dynamicScale) return;
    this.dynamicScale = scale;
    const pr = this.basePixelRatio * scale;
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr); // also resizes the composer's targets and passes
    this.resize();
  }

  resize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    if (this.sceneTarget) {
      const sz = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      this.sceneTarget.setSize(sz.x, sz.y);
    }
  }

  /**
   * Render one frame. `dt` is the real frame time (for the motion-blur shutter); `car` is the
   * player car root, kept sharp by the motion blur.
   */
  /** Compile everything in the scene before the first frame, all at once in the driver's own threads; drawn cold, each material would wait for the one before. */
  async compile(): Promise<void> {
    if (this.contextLost) return;
    if (this.csm) this.setupNewMaterials();
    const r = this.renderer, old = r.getRenderTarget(); r.setRenderTarget(this.sceneTarget ?? this.composer.readBuffer);
    const done = r.compileAsync(this.scene, this.camera); r.setRenderTarget(old);
    await Promise.race([done, new Promise((z) => setTimeout(z, 20000))]); // never hold the game back for good
  }

  private warming: { of: readonly THREE.Object3D[]; left: { place: THREE.Object3D; items: Set<THREE.Object3D> }[]; ready: boolean } | null = null;
  /** Get scenery that is not in view yet ready, so driving into it does not stall: shaders first (they compile in the
   *  background), then a portion of one place per call is drawn into a single pixel, which uploads its shapes and pictures.
   *  Small portions: a whole city in one go is a burst of 80 MB, which stalls the game and strains the browser. */
  prepare(places: readonly THREE.Object3D[]): void {
    if (this.contextLost || !places.length) return;
    if (this.warming?.of !== places) this.warming = null; // another circuit
    if (this.warming && !this.warming.left.length) return;
    const r = this.renderer, target = this.sceneTarget ?? this.composer.readBuffer, old = r.getRenderTarget();
    if (!this.warming) {
      const w: NonNullable<SceneRig['warming']> = { of: places, left: portions(places, 12e6), ready: false }; this.warming = w;
      if (this.csm) this.setupNewMaterials();
      r.setRenderTarget(target); const all = places.map((p) => r.compileAsync(p, this.camera, this.scene)); r.setRenderTarget(old);
      void Promise.all(all).then(() => { w.ready = true; });
      return;
    }
    if (!this.warming.ready) return;
    const { place: next, items } = this.warming.left.shift()!, others: [THREE.Object3D, number][] = [], shown = places.map((p) => p.visible), culled: THREE.Object3D[] = [], lods: THREE.LOD[] = [], auto = r.shadowMap.autoUpdate, clear = r.autoClear;
    places.forEach((p) => { p.visible = p === next; });
    next.traverse((o) => { if (drawable(o) && !items.has(o)) { others.push([o, o.layers.mask]); o.layers.mask = 0; } if (o instanceof THREE.LOD && o.autoUpdate) { o.autoUpdate = false; o.levels[0].object.visible = true; lods.push(o); } if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
    r.shadowMap.autoUpdate = false; r.autoClear = false; r.setRenderTarget(target);
    target.scissorTest = true; target.scissor.set(0, 0, 1, 1); r.setRenderTarget(target);
    r.render(this.scene, this.camera);
    target.scissorTest = false; target.scissor.set(0, 0, target.width, target.height);
    r.setRenderTarget(old); r.shadowMap.autoUpdate = auto; r.autoClear = clear;
    for (const [o, mask] of others) o.layers.mask = mask;
    for (const o of culled) o.frustumCulled = true;
    for (const o of lods) o.autoUpdate = true;
    places.forEach((p, i) => { p.visible = shown[i]; });
  }

  render(dt = 1 / 60, car: THREE.Object3D | null = null): void {
    if (this.contextLost) return;
    const t0 = performance.now();
    // Count every pass of the frame (shadow cascades, scene, post), not just the last one.
    const info = this.renderer.info;
    info.autoReset = false;
    info.reset();
    const cam = this.camera;
    if (this.csm) {
      if (cam.fov !== this.lastFov || cam.aspect !== this.lastAspect) {
        cam.updateProjectionMatrix();
        this.csm.updateFrustums();
        this.lastFov = cam.fov; this.lastAspect = cam.aspect;
      }
      this.setupNewMaterials();
      cam.updateMatrixWorld();
      this.csm.update();
    }
    this.beforeScene?.(this.renderer, this.scene, cam);
    this.motionBlur?.setFrame(dt, car);
    // The scene pass renders into the composer's current read buffer; the haze needs that depth.
    if (this.heatHaze) this.heatHaze.depth = this.sceneTarget?.depthTexture ?? this.composer.readBuffer.depthTexture;
    this.composer.render(dt);
    const st = this.frameStats;
    st.calls = info.render.calls; st.triangles = info.render.triangles;
    st.geometries = info.memory.geometries; st.textures = info.memory.textures;
    st.cpuMs = performance.now() - t0;
  }

  /** Extra drawing before the main picture (the mirror of a wet circuit). */
  beforeScene: ((r: THREE.WebGLRenderer, s: THREE.Scene, c: THREE.PerspectiveCamera) => void) | null = null;

  /** Totals for the last rendered frame (all passes) and the CPU time render() took. */
  readonly frameStats = { calls: 0, triangles: 0, geometries: 0, textures: 0, cpuMs: 0 };

  /**
   * Force the next frame to look for new materials. Adding objects anywhere already does this;
   * call it after assigning a new material to a mesh that is already in the scene.
   */
  markSceneDirty(): void { this.seenGeneration = -1; }
  private seenGeneration = -1;

  /**
   * Every lit material must use the cascade shader (otherwise each cascade light would add a full sun).
   * The scene is walked only when something was added since the last walk (see sceneGeneration),
   * not every frame: with a 20-car field that walk visits thousands of objects.
   */
  private setupNewMaterials(): void {
    const csm = this.csm;
    if (!csm || this.seenGeneration === sceneGeneration) return;
    this.seenGeneration = sceneGeneration;
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (!m) return;
      for (const mat of Array.isArray(m) ? m : [m]) {
        if (this.csmMaterials.has(mat)) continue;
        this.csmMaterials.add(mat);
        if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial || mat.type === 'MeshLambertMaterial' || mat.type === 'MeshPhongMaterial') {
          csm.setupMaterial(mat);
          mat.needsUpdate = true;
        }
      }
    });
  }
}
