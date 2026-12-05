import * as THREE from 'three';

/**
 * The driver's steering wheel (original design, authored in code): a flat-topped carbon wheel
 * with two rubber grips, a row of 15 shift lights across the top and a small dash display
 * showing gear and speed. It turns with the steering input and is what the cockpit camera sees
 * in front of the driver.
 *
 * Local axes as the car: +X forward (the column axis, away from the driver), +Y up, +Z right.
 */
const LED_COUNT = 15;
/** Steering-wheel rotation at full steering input (rad); about +-95 degrees, typical of single-seaters. */
const LOCK = 1.65;
/** Display colours for each third of the LED row (green, red, blue), then the limiter flash. */
const LED_ON = [0x29ff5a, 0xff2a2a, 0x3a7dff];
const LED_OFF = 0x0b0d10;

function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export class SteeringWheel {
  /** Place this in the sprung body (y from the ground). */
  readonly root = new THREE.Group();
  private readonly spin = new THREE.Group();
  private readonly leds: THREE.MeshBasicMaterial[] = [];
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly screen: THREE.CanvasTexture;
  private shownGear = NaN;
  private shownSpeed = NaN;
  private flash = 0;

  /** `x`, `y`: centre of the wheel in car-local coordinates; `tilt`: rotation about the car Z axis (rad; negative tips the face up towards the driver). */
  constructor(x: number, y: number, tilt: number, carbon: THREE.Material, rubber: THREE.Material) {
    this.root.name = 'steering_wheel';
    this.root.position.set(x, y, 0);
    this.root.rotation.z = tilt;
    this.root.add(this.spin);

    // Wheel body: a flat plate, face towards the driver (-X), built in the YZ plane.
    const face = new THREE.ExtrudeGeometry(roundedRect(0.27, 0.13, 0.035), { depth: 0.028, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 6 });
    face.translate(0, 0, -0.014);
    face.rotateY(Math.PI / 2); // extrusion along x; shape in the z/y plane
    const body = new THREE.Mesh(face, carbon);
    body.name = 'steering_body';
    this.spin.add(body);

    // Grips: rubber-covered, slightly angled outwards.
    for (const side of [-1, 1]) {
      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.08, 4, 10), rubber);
      grip.position.set(-0.005, -0.005, side * 0.142);
      grip.rotation.x = side * 0.12;
      this.spin.add(grip);
    }

    // Shift lights across the top edge.
    for (let i = 0; i < LED_COUNT; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: LED_OFF, toneMapped: false });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.008, 0.009), mat);
      led.position.set(-0.022, 0.05, (i - (LED_COUNT - 1) / 2) * 0.0115);
      this.spin.add(led);
      this.leds.push(mat);
    }

    // Dash display (canvas, redrawn only when what it shows changes).
    this.canvas = document.createElement('canvas');
    this.canvas.width = 128; this.canvas.height = 64;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;
    this.screen = new THREE.CanvasTexture(this.canvas);
    this.screen.colorSpace = THREE.SRGBColorSpace;
    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05), new THREE.MeshBasicMaterial({ map: this.screen, toneMapped: false }));
    screenMesh.position.set(-0.0215, 0.006, 0);
    screenMesh.rotation.y = -Math.PI / 2; // face the driver
    this.spin.add(screenMesh);
    this.drawScreen(1, 0);
  }

  private drawScreen(gear: number, kmh: number): void {
    const c = this.ctx;
    c.fillStyle = '#050608'; c.fillRect(0, 0, 128, 64);
    c.fillStyle = '#ffffff';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = 'bold 44px system-ui, sans-serif';
    c.fillText(gear === 0 ? 'N' : gear < 0 ? 'R' : String(gear), 64, 30);
    c.font = 'bold 14px system-ui, sans-serif';
    c.fillStyle = '#9fe870';
    c.fillText(String(Math.round(kmh)), 22, 52);
    c.fillStyle = '#7f8a99';
    c.fillText('KM/H', 106, 52);
    this.screen.needsUpdate = true;
    this.shownGear = gear; this.shownSpeed = Math.round(kmh);
  }

  /**
   * `steer` in -1..1 (+ = left); `rpmFrac` engine speed as a fraction of the limiter; `dt` frame time.
   * Lights fill from 75 % of the limiter and flash at it.
   */
  update(steer: number, rpmFrac: number, gear: number, kmh: number, dt: number): void {
    // Left (+) turns the wheel anticlockwise as the driver sees it: a negative angle about +X.
    this.spin.rotation.x = -steer * LOCK;
    const lit = Math.max(0, Math.min(1, (rpmFrac - 0.75) / 0.22)) * LED_COUNT;
    this.flash = (this.flash + dt * 8) % 1;
    const limiter = rpmFrac > 0.985;
    for (let i = 0; i < LED_COUNT; i++) {
      const on = limiter ? this.flash < 0.5 : i < Math.round(lit);
      this.leds[i].color.setHex(on ? (limiter ? LED_ON[2] : LED_ON[Math.min(2, Math.floor((i / LED_COUNT) * 3))]) : LED_OFF);
    }
    if (gear !== this.shownGear || Math.abs(Math.round(kmh) - this.shownSpeed) >= 1) this.drawScreen(gear, kmh);
  }
}
