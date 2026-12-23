import * as THREE from 'three';
import type { TrackModel } from '../../sim/track/trackModel';

/**
 * Shadows and shade of a whole circuit, worked out once while loading (visual only). The sun does not move in a race, so
 * one picture from the sun (what it reaches) and one from above (how much sky each spot sees) give every preset long
 * shadows and soft shade for a few lookups. Must run before the lit materials are first drawn.
 */
export function bakeSun(renderer: THREE.WebGLRenderer, root: THREE.Object3D, track: TrackModel, sun: THREE.Vector3, sunShadows: boolean): void {
  const box = new THREE.Box3(); for (let s = 0; s < track.length; s += 10) { const p = track.poseAt(s, 0); box.expandByPoint(new THREE.Vector3(p.x, 0, -p.y)); }
  box.min.x -= 150; box.min.z -= 150; box.max.x += 150; box.max.z += 150; box.max.y = 110;
  root.updateMatrixWorld(true);
  // Plain stand-ins for every material: only the outline matters, so leaves keep their cut-out picture.
  const solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), cut = new Map<THREE.Material, THREE.Material>(), undo: (() => void)[] = [], extra: THREE.Material[] = [solid];
  const hide = (o: THREE.Object3D) => { const v = o.visible; o.visible = false; undo.push(() => { o.visible = v; }); };
  root.traverse((o) => {
    if (o instanceof THREE.LOD) { const a = o.autoUpdate; o.autoUpdate = false; undo.push(() => { o.autoUpdate = a; }); o.levels.forEach((l, i) => { const v = l.object.visible; l.object.visible = i === 0; undo.push(() => { l.object.visible = v; }); }); }
    if (o instanceof THREE.Points || o instanceof THREE.Line || o instanceof THREE.Sprite) return hide(o);
    if (!(o instanceof THREE.Mesh)) return;
    if (!o.castShadow) return hide(o);
    const was = o.material as THREE.Material | THREE.Material[], one = (m: THREE.Material): THREE.Material => {
      const map = (m as THREE.MeshStandardMaterial).map; if (!(m.alphaTest > 0) || !map) return solid;
      let c = cut.get(m); if (!c) { c = new THREE.MeshBasicMaterial({ map, alphaTest: m.alphaTest, side: THREE.DoubleSide }); cut.set(m, c); extra.push(c); } return c; };
    o.material = Array.isArray(was) ? was.map(one) : one(was); undo.push(() => { o.material = was; });
  });
  const shoot = (cam: THREE.OrthographicCamera, n: number) => {
    const rt = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    rt.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter;
    const old = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(rt); renderer.clear(); renderer.render(root, cam); renderer.setRenderTarget(old); renderer.shadowMap.autoUpdate = auto;
    return rt;
  };
  const middle = box.getCenter(new THREE.Vector3()).setY(0), fit = (from: THREE.Vector3, up: THREE.Vector3) => {
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); cam.position.copy(middle).addScaledVector(from, 2500); cam.up.copy(up); cam.lookAt(middle); cam.updateMatrixWorld(true);
    const b = new THREE.Box3(); for (const x of [box.min.x, box.max.x]) for (const y of [0, 110]) for (const z of [box.min.z, box.max.z]) b.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(cam.matrixWorldInverse));
    cam.left = b.min.x; cam.right = b.max.x; cam.bottom = b.min.y; cam.top = b.max.y; cam.near = -b.max.z - 400; cam.far = -b.min.z + 60; cam.updateProjectionMatrix(); return cam;
  };
  const half = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), toMap = (c: THREE.OrthographicCamera) => half.clone().multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  const fromSun = fit(sun.clone().normalize(), new THREE.Vector3(0, 1, 0)), above = fit(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
  const N = Math.min(4096, renderer.capabilities.maxTextureSize), light = sunShadows ? shoot(fromSun, N) : null, top = shoot(above, 2048);
  for (const f of undo.reverse()) f(); for (const m of extra) m.dispose();

  // Share of the sky seen from the ground at each spot.
  const size = new THREE.Vector2(above.right - above.left, above.top - above.bottom), depth = above.far - above.near, shade = new THREE.WebGLRenderTarget(1024, 1024, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { t: { value: top.depthTexture }, size: { value: size }, eye: { value: above.position.y - above.near } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 v; uniform sampler2D t; uniform vec2 size; uniform float eye;
      float h(vec2 p) { return max(eye - texture2D(t, p).r * ${depth.toFixed(2)}, 0.0); }
      void main() { float sky = 0.0; for (int i = 0; i < 20; i++) { float a = 6.2832 * (float(i) + 0.5) / 20.0, up = 0.0; vec2 d = vec2(cos(a), sin(a)); for (int j = 0; j < 7; j++) { float r = 1.4 * pow(1.72, float(j)); up = max(up, h(v + d * r / size) / r); } sky += 1.0 / (1.0 + up * up); }
        sky /= 20.0; sky *= mix(1.0, 0.5, smoothstep(2.5, 5.0, h(v))); gl_FragColor = vec4(sky, 0.0, 0.0, 1.0); }` }));
  quad.frustumCulled = false; const old = renderer.getRenderTarget(); renderer.setRenderTarget(shade); renderer.render(quad, new THREE.Camera()); renderer.setRenderTarget(old); quad.geometry.dispose(); quad.material.dispose(); top.dispose();

  // Materials copy their uniforms: hand every copy the same picture.
  const shared = <T extends THREE.Texture>(t: T): T => { t.isRenderTargetTexture = false; t.clone = () => t; return t; };
  const uniforms: Record<string, THREE.IUniform> = { uShade: { value: shared(shade.texture) }, uShadeM: { value: toMap(above) }, uSunAt: { value: sun.clone().normalize() } };
  if (light) { uniforms.uLight = { value: shared(light.depthTexture!) }; uniforms.uLightM = { value: toMap(fromSun) }; }
  for (const id of ['physical', 'standard', 'lambert', 'phong'] as const) Object.assign(THREE.ShaderLib[id].uniforms, uniforms);
  const C = THREE.ShaderChunk as unknown as Record<string, string>, metre = 1 / (fromSun.far - fromSun.near);
  if (C.lights_pars_begin.includes('uShadeM')) return;
  C.lights_pars_begin += `
    uniform sampler2D uShade; uniform mat4 uShadeM; uniform vec3 uSunAt;
    ${light ? `uniform highp sampler2D uLight; uniform mat4 uLightM;
    float sunReach(vec3 p) { vec3 q = (uLightM * vec4(p, 1.0)).xyz; if (q.x < 0.001 || q.y < 0.001 || q.x > 0.999 || q.y > 0.999) return 1.0;
      vec2 g = q.xy * ${N}.0 - 0.5; ivec2 i = ivec2(floor(g)); vec2 f = smoothstep(0.0, 1.0, fract(g)); float z = q.z - ${(0.9 * metre).toExponential(4)};
      vec4 s = step(vec4(z), vec4(texelFetch(uLight, i, 0).r, texelFetch(uLight, i + ivec2(1, 0), 0).r, texelFetch(uLight, i + ivec2(0, 1), 0).r, texelFetch(uLight, i + ivec2(1, 1), 0).r)); return mix(mix(s.x, s.y, f.x), mix(s.z, s.w, f.x), f.y); }` : ''}`;
  C.lights_fragment_begin = C.lights_fragment_begin.replace('IncidentLight directLight;', `
    vec3 bakeP = cameraPosition - vViewPosition * mat3(viewMatrix), bakeN = geometryNormal * mat3(viewMatrix); float bakeSunlit = ${light ? 'sunReach(bakeP + bakeN * 0.45)' : '1.0'};
    IncidentLight directLight;`);
  if (light) C.lights_fragment_begin = C.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= bakeSunlit;');
  C.lights_fragment_end += `
    float open_ = 1.0; { vec2 bakeUv = (uShadeM * vec4(bakeP + bakeN * vec3(1.6, 0.0, 1.6), 1.0)).xy; open_ = bakeUv.x > 0.0 && bakeUv.y > 0.0 && bakeUv.x < 1.0 && bakeUv.y < 1.0 ? textureLod(uShade, bakeUv, 0.0).r : 1.0;
      open_ = mix(max(open_, 0.0) * 0.48 + 0.52, 1.0, smoothstep(0.0, 15.0, bakeP.y)); reflectedLight.indirectDiffuse *= open_; reflectedLight.indirectSpecular *= open_ * open_; }`;
  // Haze is bright and golden towards the sun, cooler away from it.
  C.fog_fragment = C.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', `
    #if defined( STANDARD ) || defined( LAMBERT )
      float bakeTo = max(dot(normalize(-vViewPosition * mat3(viewMatrix)), uSunAt), 0.0); gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * mix(vec3(0.82, 0.94, 1.12), vec3(1.50, 0.92, 0.50), pow(bakeTo, 5.0)), fogFactor );
    #else
      gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
    #endif`);
}
