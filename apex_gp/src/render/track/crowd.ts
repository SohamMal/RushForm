import * as THREE from 'three';
import { Rng } from '../../sim/math/rng';
import { chainShaderPatch } from './shaderPatch';

/**
 * Grandstand spectators, after the F1 25 reference shots (docs/graphics/reference): stands full of
 * individual small people in team colours (mostly red/white/green), some standing or cheering, a
 * few waving flags. At distance they blend into colourful noise, as in the reference.
 *
 * Cost: ONE instanced draw call for every spectator on the circuit (plus one for the flags).
 *  - Each person is a 0.6 x 1.8 m card from a 8 x 4 atlas of hand-drawn figures (32 variants,
 *    mirrored at random, brightness jitter per instance).
 *  - Cards turn about their vertical axis to face the camera (cylindrical billboard in the vertex
 *    shader), so they never go edge-on.
 *  - Cheering fans bob up and down (vertex shader, one time uniform).
 *  - The alpha-test threshold falls with distance, so far-away people don't fade out as the mip
 *    levels average their alpha away; far stands stay full.
 * No shadow casting (thousands of tiny casters cost more than they show); they do receive shadows.
 */

export interface Seat {
  x: number; z: number; y: number;
  /** Rotation about +y that turns the card's +z towards the track. */
  facing: number;
  /** Light reaching the seat, 0..1 (under a roof: darker, more so towards the back). Default 1. */
  light?: number;
}

/**
 * Atlas layout: column = shirt colour (8), row = pose (4). Choosing column and row per spectator
 * (instead of a random cell) lets the crowd form colour clumps and keeps cheering fans rare,
 * as in the reference: most fans sit still, colours come in groups.
 */
const COLS = 8, ROWS = 4, CW = 48, CH = 144; // cell px; 80 px per metre (0.6 x 1.8 m)
const PX = 80;

/** Shirt colour per atlas column, muted (sun-lit fabric, not paint) with its share of the crowd. */
const SHIRTS: [string, number][] = [
  ['#a8262c', 5], ['#e2ded4', 5], ['#2b6a44', 2], ['#262f44', 3], ['#1d1e22', 3], ['#858b92', 2],
  ['#bf6630', 1], ['#6e93b8', 1],
];
/** Pose per atlas row: 0 seated, 1 seated (other figure), 2 seated one arm up, 3 standing arms up. */
const POSE_SHARE = [0.47, 0.38, 0.1, 0.05];
/** Caps (worn by ~30 %): muted colours, independent of the shirt. */
const CAPS = ['#a8262c', '#e2ded4', '#1d1e22', '#262f44', '#2b6a44'];
const SKIN = ['#e7bf9c', '#c99470', '#9a6545', '#f1d2b6', '#6b4430', '#b5805c'];
const HAIR = ['#1a1410', '#3b2a1e', '#6b4a2c', '#b89a6a', '#2a2a2a'];

/** Index into a weighted list for a uniform value u in [0, 1). */
function pickIndex<T>(u: number, arr: [T, number][]): number {
  const total = arr.reduce((a, [, w]) => a + w, 0);
  let r = u * total;
  for (let i = 0; i < arr.length; i++) { if ((r -= arr[i][1]) <= 0) return i; }
  return 0;
}

/** Deterministic hash of three integers to [0, 1). */
function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function atlas(aniso: number, upright = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = COLS * CW; c.height = ROWS * CH;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  const rng = new Rng(4242);
  for (let i = 0; i < COLS * ROWS; i++) {
    const col = i % COLS, row = Math.floor(i / COLS);
    // Cell origin: bottom centre (tread level), y up in metres.
    const ox = col * CW + CW / 2, oy = (row + 1) * CH;
    const X = (m: number) => ox + m * PX, Y = (m: number) => oy - m * PX;
    const shirt = SHIRTS[col][0], skin = SKIN[Math.floor(rng.next() * SKIN.length)], hair = HAIR[Math.floor(rng.next() * HAIR.length)];
    // Internal pose: 0 seated, 1 seated one arm up, 2 standing arms up (row 0/1 → 0, row 2 → 1, row 3 → 2).
    const pose = row <= 1 ? 0 : row - 1;
    const standing = upright || pose === 2;
    const hip = standing ? 0.88 : 0.45, shoulder = standing ? 1.42 : 0.98, headY = shoulder + 0.15, w = 0.2 + rng.next() * 0.05;
    ctx.save();
    ctx.beginPath(); ctx.rect(col * CW, row * CH, CW, CH); ctx.clip();
    // Legs / trousers (mostly hidden by the row in front when seated).
    ctx.fillStyle = rng.next() < 0.6 ? '#2b3443' : '#4a4038';
    ctx.fillRect(X(-w * 0.85), Y(hip), (w * 1.7) * PX, hip * PX);
    // Torso with rounded shoulders.
    ctx.fillStyle = shirt;
    ctx.beginPath(); ctx.roundRect(X(-w), Y(shoulder), 2 * w * PX, (shoulder - hip + 0.04) * PX, 0.07 * PX); ctx.fill();
    // Shading: darker sides, so the figure reads as round.
    const g = ctx.createLinearGradient(X(-w), 0, X(w), 0);
    g.addColorStop(0, 'rgba(0,0,0,0.28)'); g.addColorStop(0.4, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = g; ctx.fillRect(X(-w), Y(shoulder), 2 * w * PX, (shoulder - hip) * PX);
    // Arms: down at the sides, or raised.
    ctx.strokeStyle = shirt; ctx.lineWidth = 0.08 * PX; ctx.lineCap = 'round';
    const arm = (sx: number, up: boolean) => {
      ctx.beginPath(); ctx.moveTo(X(sx * (w - 0.03)), Y(shoulder - 0.05));
      if (up) ctx.lineTo(X(sx * (w + 0.07)), Y(shoulder + 0.42 + rng.next() * 0.08));
      else ctx.lineTo(X(sx * (w + 0.03)), Y(shoulder - 0.4));
      ctx.stroke();
    };
    arm(-1, pose === 2 || (pose === 1 && rng.next() < 0.5));
    arm(1, pose === 2 || pose === 1);
    // Hands (skin) on raised arms.
    ctx.fillStyle = skin;
    if (pose >= 1 && pose <= 2) {
      ctx.beginPath(); ctx.arc(X(w + 0.07), Y(shoulder + 0.46), 0.045 * PX, 0, Math.PI * 2); ctx.fill();
      if (pose === 2) { ctx.beginPath(); ctx.arc(X(-(w + 0.07)), Y(shoulder + 0.46), 0.045 * PX, 0, Math.PI * 2); ctx.fill(); }
    }
    // Neck and head.
    ctx.fillRect(X(-0.035), Y(headY), 0.07 * PX, 0.1 * PX);
    ctx.beginPath(); ctx.ellipse(X(0), Y(headY + 0.09), 0.09 * PX, 0.11 * PX, 0, 0, Math.PI * 2); ctx.fill();
    // Hair, or a cap in a team colour.
    if (rng.next() < 0.3) {
      ctx.fillStyle = CAPS[Math.floor(rng.next() * CAPS.length)];
      ctx.beginPath(); ctx.ellipse(X(0), Y(headY + 0.15), 0.1 * PX, 0.06 * PX, 0, Math.PI, 0); ctx.fill();
      ctx.fillRect(X(-0.1), Y(headY + 0.15), 0.2 * PX, 0.03 * PX);
    } else {
      ctx.fillStyle = hair;
      ctx.beginPath(); ctx.ellipse(X(0), Y(headY + 0.14), 0.095 * PX, 0.07 * PX, 0, Math.PI, 0); ctx.fill();
    }
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Flag designs (2 x 4 atlas): generic tricolours and team-colour flags, no emblems or text. */
function flagAtlas(): THREE.CanvasTexture {
  const W = 128, H = 80, c = document.createElement('canvas');
  c.width = 2 * W; c.height = 4 * H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  const designs: [string[], boolean][] = [
    [['#1f8a45', '#f1efe8', '#c8202b'], true], [['#c8202b', '#f1efe8'], false], [['#16181c', '#f2c82e', '#c8202b'], false],
    [['#1e4fa8', '#f1efe8', '#c8202b'], true], [['#e8742a', '#16181c'], false], [['#f1efe8', '#1e4fa8'], false],
    [['#c8202b', '#f2c82e'], true], [['#5ec4c0', '#16181c', '#5ec4c0'], false],
  ];
  designs.forEach(([cols, vertical], i) => {
    const x0 = (i % 2) * W, y0 = Math.floor(i / 2) * H;
    cols.forEach((col, k) => {
      ctx.fillStyle = col;
      if (vertical) ctx.fillRect(x0 + (k * W) / cols.length, y0, W / cols.length + 1, H);
      else ctx.fillRect(x0, y0 + (k * H) / cols.length, W, H / cols.length + 1);
    });
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** One shared time uniform, advanced by the crowd mesh each frame it is drawn. */
const uTime = { value: 0 };

/** All spectators on the circuit as one instanced mesh, plus a few waving flags. */
/** `upright`: people standing about on the ground (arms mostly down, nobody bouncing) instead of a seated crowd. */
export function buildCrowd(seats: Seat[], aniso: number, seed = 7, home?: [number, number], upright = false): THREE.Group {
  const rng = new Rng(seed), grp = new THREE.Group();
  const n = seats.length;
  if (!n) return grp;

  // --- People.
  const geo = new THREE.PlaneGeometry(0.6, 1.8).translate(0, 0.9, 0);
  const info = new Float32Array(n * 2); // x: cell (+0.5 offset, negative = mirrored), y: bob phase (0 = still)
  const mat = new THREE.MeshLambertMaterial({ map: atlas(aniso, upright), alphaTest: 0.5 });
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  const flagSeats: Seat[] = [];
  seats.forEach((st, i) => {
    const s = 0.9 + rng.next() * 0.2;
    q.setFromAxisAngle(up, st.facing);
    m4.compose(new THREE.Vector3(st.x, st.y, st.z), q, new THREE.Vector3(s, s, 1));
    mesh.setMatrixAt(i, m4);
    // Colour: groups of fans a few seats wide share a dominant colour (clubs, families, fan zones);
    // the rest pick from the overall palette.
    const clump = hash3(Math.floor(st.x / 4), Math.floor(st.z / 4), Math.floor(st.y / 1.5));
    // home: a share of the crowd wears the local colour (atlas column).
    const colour = home && rng.next() < home[1] ? home[0] : rng.next() < 0.55 ? pickIndex(clump, SHIRTS) : pickIndex(rng.next(), SHIRTS);
    let r = rng.next(), pose = 0;
    while (pose < ROWS - 1 && (r -= POSE_SHARE[pose]) > 0) pose++;
    const cell = pose * COLS + colour;
    info[i * 2] = (cell + 0.5) * (rng.next() < 0.5 ? -1 : 1);
    // Only some of the fans with an arm up bounce; seated ones sit still.
    info[i * 2 + 1] = !upright && pose >= 2 && rng.next() < 0.5 ? 0.1 + rng.next() * 0.9 : 0;
    const b = (0.78 + rng.next() * 0.2) * (st.light ?? 1);
    mesh.setColorAt(i, col.setRGB(b, b, b));
    if (rng.next() < 0.012) flagSeats.push(st);
  });
  geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 2));
  chainShaderPatch(mat, 'crowd-v2', (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aInfo;\nuniform float uTime;\nvarying float vCrowdDist;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        {
          float cell = floor(abs(aInfo.x));
          vec2 cuv = vec2(aInfo.x < 0.0 ? 1.0 - uv.x : uv.x, uv.y);
          vMapUv = (vec2(mod(cell, ${COLS}.0), ${ROWS - 1}.0 - floor(cell / ${COLS}.0)) + cuv) / vec2(${COLS}.0, ${ROWS}.0);
        }`)
      .replace('#include <project_vertex>', `
        // Cylindrical billboard: turn the card about +y to face the camera.
        vec3 crowdBase = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float crowdSx = length(instanceMatrix[0].xyz), crowdSy = length(instanceMatrix[1].xyz);
        vec3 toCam = cameraPosition - crowdBase; toCam.y = 0.0;
        vec3 crowdRight = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(1e-5, 0.0, 0.0));
        float bob = aInfo.y > 0.0 ? max(0.0, sin(uTime * 6.5 + aInfo.y * 40.0)) * 0.13 : 0.0;
        vec3 crowdWorld = crowdBase + crowdRight * position.x * crowdSx + vec3(0.0, position.y * crowdSy + bob, 0.0);
        vec4 mvPosition = viewMatrix * vec4(crowdWorld, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        vCrowdDist = length(toCam);`)
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(crowdWorld, 1.0);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCrowdDist;')
      // Lower threshold with distance: mip levels average the figures' alpha towards ~0.4.
      .replace('#include <alphatest_fragment>', 'if (diffuseColor.a < mix(0.5, 0.22, smoothstep(25.0, 140.0, vCrowdDist))) discard;');
  });
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.frustumCulled = false; // one mesh around the whole circuit: always partly in view
  mesh.name = 'crowd';
  mesh.onBeforeRender = () => { uTime.value = performance.now() / 1000; };
  grp.add(mesh);

  // --- Flags held up by fans: a 1.3 m stick from shoulder height, cloth facing the track.
  if (flagSeats.length) {
    const fl = buildFlags(flagSeats.map((st) => ({ ...st, y: st.y + 0.9 })), 1.3, 1, 0.015, rng, 0.8);
    fl.children[0].name = 'crowdFlags';
    fl.children[1].name = 'crowdFlagPoles';
    grp.add(...fl.children.slice());
  }
  return grp;
}

/**
 * Waving flags on poles (instanced: one draw for the cloth, one for the poles). `base` points are the
 * pole feet; `facing` turns the cloth towards the track, jittered by ±`jitter`/2 rad. `size` scales
 * the 1.0 x 0.62 m cloth. Used for fans' flags and for the big flags on top of the stands.
 */
export function buildFlags(base: { x: number; y: number; z: number; facing: number }[], poleLen: number, size: number, poleR: number, rng: Rng, jitter: number): THREE.Group {
  const grp = new THREE.Group();
  if (!base.length) return grp;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  {
    const fgeo = new THREE.PlaneGeometry(1.0, 0.62, 8, 1).translate(0.5, 0, 0); // x 0 = the pole side
    const finfo = new Float32Array(base.length * 2);
    const fmat = new THREE.MeshLambertMaterial({ map: flagAtlas(), side: THREE.DoubleSide });
    const flags = new THREE.InstancedMesh(fgeo, fmat, base.length);
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(poleR, poleR, poleLen, 5).translate(0, poleLen / 2, 0), new THREE.MeshLambertMaterial({ color: 0x2a2a2a }), base.length);
    const sv = new THREE.Vector3(size, size, size), one = new THREE.Vector3(1, 1, 1);
    base.forEach((st, i) => {
      q.setFromAxisAngle(up, st.facing + (rng.next() - 0.5) * jitter);
      m4.compose(new THREE.Vector3(st.x, st.y + poleLen - 0.33 * size, st.z), q, sv);
      flags.setMatrixAt(i, m4);
      m4.compose(new THREE.Vector3(st.x, st.y, st.z), q, one);
      poles.setMatrixAt(i, m4);
      finfo[i * 2] = Math.floor(rng.next() * 8); finfo[i * 2 + 1] = rng.next();
    });
    fgeo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(finfo, 2));
    chainShaderPatch(fmat, 'crowd-flag-v1', (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aInfo;\nuniform float uTime;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (vec2(mod(aInfo.x, 2.0), 3.0 - floor(aInfo.x / 2.0)) + uv) / vec2(2.0, 4.0);')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          // Waving: a travelling wave along the cloth, growing away from the pole, plus a slow sway.
          float fx = position.x;
          transformed.z += sin(uTime * 7.0 - fx * 6.0 + aInfo.y * 30.0) * 0.12 * fx;
          transformed.y += sin(uTime * 2.0 + aInfo.y * 20.0) * 0.05 * fx - 0.08 * fx * fx;`);
    });
    for (const m of [flags, poles]) { m.frustumCulled = false; m.receiveShadow = true; grp.add(m); }
  }
  return grp;
}
