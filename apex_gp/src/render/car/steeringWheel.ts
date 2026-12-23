import * as THREE from 'three';
import { CUFF, gloveGeometry, gloveMaterial, sleeveGeometry } from './driverHands';

/**
 * The driver's steering wheel (original design, authored in code): a carbon hub with two wrap-round
 * rubber grips, shift lights, a dash display (gear, speed, revs), buttons and three rotary dials.
 * It turns with the steering input, with the driver's gloved hands on the grips.
 *
 * Local axes as the car: +X forward (the column axis, away from the driver), +Y up, +Z right.
 */
const LED_COUNT = 15;
/** Wheel rotation at full steering input (rad); about +-70 degrees, so the hands and arms stay clear of the view. */
const LOCK = 1.2;
/** Display colours for each third of the LED row (green, red, blue), then the limiter flash. */
const LED_ON = [0x29ff5a, 0xff2a2a, 0x3a7dff];
const LED_OFF = 0x0b0d10;
/** Grip centre line: distance either side of the hub and height (m). */
const GRIP_Z = 0.142, GRIP_Y = -0.008;
/** The face plate the labels are painted on (m). */
const FACE_W = 0.236, FACE_H = 0.15;
const FACE_X = -0.0222;
const BUTTONS: readonly (readonly [number, number, number, string])[] = [
  // z, y (m), colour, label
  [-0.092, 0.038, 0xe8362f, 'PIT'], [-0.074, 0.012, 0x21c25e, 'DRS'], [-0.093, -0.012, 0x2f6fe8, 'BOX'],
  [0.092, 0.038, 0xf2b90d, 'RADIO'], [0.074, 0.012, 0xb04be0, 'OT'], [0.093, -0.012, 0xf2f2f2, 'ACK'],
  [-0.064, 0.046, 0x14b8c4, 'N'], [0.064, 0.046, 0xf26f21, 'PC'],
];
const DIALS: readonly (readonly [number, number, string])[] = [[-0.052, -0.045, 'STRAT'], [0, -0.052, 'MIX'], [0.052, -0.045, 'BRKBAL']];
const DIAL_COLOURS = ['#e8362f', '#f2b90d', '#21c25e', '#14b8c4', '#2f6fe8', '#b04be0', '#f2f2f2', '#f26f21'];

function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Labels and dial scales, printed on the face of the hub. */
function faceTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = Math.round(1024 * FACE_H / FACE_W);
  const c = canvas.getContext('2d', { willReadFrequently: true });
  if (!c) throw new Error('2D canvas unavailable');
  const k = canvas.width / FACE_W;
  const u = (z: number) => canvas.width / 2 + z * k, v = (y: number) => canvas.height / 2 - y * k;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = 'bold 25px system-ui, sans-serif';
  for (const [z, y, , label] of BUTTONS) {
    c.strokeStyle = '#8b93a0'; c.lineWidth = 3;
    c.beginPath(); c.arc(u(z), v(y), 0.0105 * k, 0, Math.PI * 2); c.stroke();
    c.fillStyle = '#e8ebef';
    c.fillText(label, u(z), v(y - 0.0147));
  }
  for (const [z, y, label] of DIALS) {
    DIAL_COLOURS.forEach((colour, i) => {
      c.fillStyle = colour;
      c.beginPath(); c.moveTo(u(z), v(y));
      c.arc(u(z), v(y), 0.0215 * k, (i / 8) * Math.PI * 2, ((i + 0.9) / 8) * Math.PI * 2);
      c.fill();
      const a = ((i + 0.45) / 8) * Math.PI * 2;
      c.fillStyle = '#0b0d10';
      c.fillText(String(i + 1), u(z) + Math.cos(a) * 0.0172 * k, v(y) + Math.sin(a) * 0.0172 * k);
    });
    c.fillStyle = '#e8ebef';
    c.fillText(label, u(z), v(y - 0.0262));
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class SteeringWheel {
  /** Place this in the sprung body (y from the ground). */
  readonly root = new THREE.Group();
  private readonly spin = new THREE.Group();
  private readonly leds: THREE.MeshBasicMaterial[] = [];
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly screen: THREE.CanvasTexture;
  private shown = '';
  private flash = 0;
  /** The two forearms, stretched each frame from the elbow to wherever the glove is. */
  private readonly arms: { mesh: THREE.Mesh; elbow: THREE.Vector3; wrist: THREE.Vector3 }[] = [];
  private readonly reach = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  /** `x`, `y`: centre of the wheel in car-local coordinates; `tilt`: rotation about the car Z axis (rad; negative tips the face up towards the driver). */
  constructor(x: number, y: number, tilt: number, carbon: THREE.Material, rubber: THREE.Material) {
    this.root.name = 'steering_wheel';
    this.root.position.set(x, y, 0);
    this.root.rotation.z = tilt;
    this.root.add(this.spin);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, px = 0, py = 0, pz = 0) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(px, py, pz);
      mesh.receiveShadow = true;
      this.spin.add(mesh);
      return mesh;
    };
    const paint = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.15 });
    /** A short cylinder standing on the face, pointing at the driver. */
    const stud = (r: number, depth: number, mat: THREE.Material, py: number, pz: number, segments = 20) => {
      const geo = new THREE.CylinderGeometry(r, r * 1.08, depth, segments);
      geo.rotateZ(Math.PI / 2);
      return add(geo, mat, FACE_X - depth / 2, py, pz);
    };

    // Hub: a flat carbon plate, face towards the driver (-X), built in the YZ plane.
    const face = new THREE.ExtrudeGeometry(roundedRect(FACE_W, FACE_H, 0.028), { depth: 0.03, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 3, curveSegments: 8 });
    face.translate(0, 0, -0.015);
    face.rotateY(Math.PI / 2);
    add(face, carbon).name = 'steering_body';
    const print = add(new THREE.PlaneGeometry(FACE_W, FACE_H), new THREE.MeshBasicMaterial({ map: faceTexture(), transparent: true, toneMapped: false }), FACE_X);
    print.rotation.y = -Math.PI / 2;

    // Grips: a rubber loop each side, joined to the hub top and bottom.
    for (const side of [-1, 1]) {
      const P = (y2: number, z: number) => new THREE.Vector3(0, y2, side * z);
      const curve = new THREE.CatmullRomCurve3([
        P(0.052, 0.103), P(0.058, 0.128), P(0.036, GRIP_Z), P(GRIP_Y, GRIP_Z), P(-0.052, GRIP_Z - 0.002), P(-0.074, 0.124), P(-0.064, 0.096),
      ], false, 'centripetal');
      add(new THREE.TubeGeometry(curve, 48, 0.0185, 16), rubber);
    }

    const studMat = paint(0x9aa1ab), knobMat = paint(0x1a1c20), markMat = paint(0xf2f2f2);
    for (const [z, y2, colour] of BUTTONS) {
      stud(0.0092, 0.004, studMat, y2, z);
      stud(0.0068, 0.011, paint(colour), y2, z);
    }
    for (const [z, y2] of DIALS) {
      stud(0.0125, 0.016, knobMat, y2, z, 12);
      add(new THREE.BoxGeometry(0.002, 0.012, 0.003), markMat, FACE_X - 0.017, y2 + 0.006, z);
    }
    // Thumb wheels at the edges of the display.
    for (const z of [-0.058, 0.058]) add(new THREE.CylinderGeometry(0.009, 0.009, 0.007, 14), studMat, FACE_X - 0.004, -0.004, z).rotation.z = Math.PI / 2;

    // Shift lights in a bar above the hub.
    add(new THREE.BoxGeometry(0.014, 0.016, 0.168), knobMat, -0.014, 0.082);
    for (let i = 0; i < LED_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: LED_OFF, toneMapped: false });
      add(new THREE.BoxGeometry(0.004, 0.008, 0.008), mat, -0.022, 0.082, (i - (LED_COUNT - 1) / 2) * 0.0105);
      this.leds.push(mat);
    }

    // Dash display (canvas, redrawn only when what it shows changes).
    this.canvas = document.createElement('canvas');
    this.canvas.width = 256; this.canvas.height = 160;
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;
    this.screen = new THREE.CanvasTexture(this.canvas);
    this.screen.colorSpace = THREE.SRGBColorSpace;
    add(new THREE.BoxGeometry(0.006, 0.066, 0.1), knobMat, FACE_X - 0.002, 0.022);
    const screenMesh = add(new THREE.PlaneGeometry(0.093, 0.058), new THREE.MeshBasicMaterial({ map: this.screen, toneMapped: false }), FACE_X - 0.0055, 0.022);
    screenMesh.rotation.y = -Math.PI / 2; // face the driver
    this.drawScreen(1, 0, 0);
  }

  /**
   * The driver's gloved hands on the grips (they turn with the wheel) and their forearms, which come
   * up out of the cockpit. `elbowX`, `elbowY`: elbow position in car-local coordinates.
   */
  addHands(elbowX: number, elbowY: number, suit: THREE.Color, accent: THREE.Color): void {
    const glove = gloveMaterial();
    const sleeve = sleeveGeometry(suit, accent);
    for (const side of [-1, 1]) {
      const hand = new THREE.Mesh(gloveGeometry(side, accent), glove);
      hand.name = side < 0 ? 'glove_L' : 'glove_R';
      hand.position.set(0, GRIP_Y, side * GRIP_Z);
      hand.receiveShadow = true;
      this.spin.add(hand);
      const elbow = new THREE.Vector3(elbowX, elbowY, side * 0.25)
        .sub(this.root.position).applyAxisAngle(new THREE.Vector3(0, 0, 1), -this.root.rotation.z);
      const mesh = new THREE.Mesh(sleeve, glove);
      mesh.name = side < 0 ? 'arm_L' : 'arm_R';
      mesh.receiveShadow = true;
      this.root.add(mesh);
      const wrist = new THREE.Vector3(CUFF.x + 0.006, GRIP_Y + CUFF.y + 0.003, side * (GRIP_Z + CUFF.z - 0.003));
      this.arms.push({ mesh, elbow, wrist });
    }
    this.placeArms();
  }

  private placeArms(): void {
    for (const a of this.arms) {
      this.reach.copy(a.wrist).applyEuler(this.spin.rotation).sub(a.elbow);
      const length = this.reach.length();
      a.mesh.position.copy(a.elbow);
      a.mesh.scale.y = length;
      a.mesh.quaternion.setFromUnitVectors(this.up, this.reach.divideScalar(length));
    }
  }

  private drawScreen(gear: number, kmh: number, rpmFrac: number): void {
    const speed = Math.round(kmh), revs = Math.round(Math.max(0, Math.min(1, rpmFrac)) * 20);
    const key = `${gear}|${speed}|${revs}`;
    if (key === this.shown) return;
    this.shown = key;
    const c = this.ctx;
    c.fillStyle = '#050608'; c.fillRect(0, 0, 256, 160);
    for (let i = 0; i < 20; i++) {
      c.fillStyle = i < revs ? (i < 12 ? '#29ff5a' : i < 17 ? '#ffd21f' : '#ff3b30') : '#1c2128';
      c.fillRect(8 + i * 12, 6, 10, 14);
    }
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.font = 'bold 108px system-ui, sans-serif';
    c.fillText(gear === 0 ? 'N' : gear < 0 ? 'R' : String(gear), 128, 92);
    c.font = 'bold 36px system-ui, sans-serif';
    c.fillStyle = '#9fe870';
    c.fillText(String(speed), 44, 76);
    c.fillText(String(Math.round(revs * 5)), 212, 76);
    c.font = 'bold 18px system-ui, sans-serif';
    c.fillStyle = '#7f8a99';
    c.fillText('KM/H', 44, 108);
    c.fillText('REV %', 212, 108);
    this.screen.needsUpdate = true;
  }

  /**
   * `steer` in -1..1 (+ = left); `rpmFrac` engine speed as a fraction of the limiter; `dt` frame time.
   * Lights fill from 75 % of the limiter and flash at it.
   */
  update(steer: number, rpmFrac: number, gear: number, kmh: number, dt: number): void {
    // Left (+) turns the wheel anticlockwise as the driver sees it: a negative angle about +X.
    this.spin.rotation.x = -steer * LOCK;
    this.placeArms();
    const lit = Math.max(0, Math.min(1, (rpmFrac - 0.75) / 0.22)) * LED_COUNT;
    this.flash = (this.flash + dt * 8) % 1;
    const limiter = rpmFrac > 0.985;
    for (let i = 0; i < LED_COUNT; i++) {
      const on = limiter ? this.flash < 0.5 : i < Math.round(lit);
      this.leds[i].color.setHex(on ? (limiter ? LED_ON[2] : LED_ON[Math.min(2, Math.floor((i / LED_COUNT) * 3))]) : LED_OFF);
    }
    this.drawScreen(gear, kmh, rpmFrac);
  }
}
