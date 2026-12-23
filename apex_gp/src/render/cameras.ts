import * as THREE from 'three';
import type { VehicleSnapshot } from '../sim/world';

/**
 * Critically damped smoothing that is stable for ANY dt (closed-form approximation of the
 * damped spring; Game Programming Gems 4, ch. 1.10). Explicit spring integration diverged when
 * frame times spiked (tab switch / throttled pane).
 */
function smoothDamp(cur: number, target: number, vel: THREE.Vector3, axis: 'x' | 'y' | 'z', smoothTime: number, dt: number): number {
  const omega = 2 / smoothTime, x = omega * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - target;
  const temp = (vel[axis] + omega * change) * dt;
  vel[axis] = (vel[axis] - omega * temp) * e;
  return target + (change + temp) * e;
}

export type CameraMode = 'chase' | 'tvpod' | 'cockpit' | 'trackside';
export const CAMERA_MODES: CameraMode[] = ['chase', 'tvpod', 'cockpit', 'trackside'];
/** On-screen names. */
export const CAMERA_LABEL: Record<CameraMode, string> = { chase: 'chase', tvpod: 'tv pod', cockpit: 'cockpit', trackside: 'trackside' };
/** TV pod: the broadcast camera on top of the airbox (car-local x from the CG, y from the ground; m). */
const TV_POD = { x: -0.25, y: 1.2 }; // ~0.5 m behind and 0.35 m above the helmet top

/**
 * Camera rig. Chase camera: rides with the car; its offset from the car is smoothed (not its world
 * position, which would lag by speed x smoothing time, ~14 m at 320 km/h), behind a heading that
 * lags the car's yaw so slides are visible; distance grows a little with speed. Cockpit: rigidly
 * attached at the driver's eye inside the helmet, inheriting body pitch/roll. Trackside: fixed
 * TV-style poles. Works purely from snapshots (render side).
 */
export class CameraRig {
  mode: CameraMode = 'chase';
  private readonly cam: THREE.PerspectiveCamera;
  private heading = 0;
  private initialised = false;
  private readonly pos = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly trackside: THREE.Vector3[];
  private readonly eye: { x: number; y: number };
  /** Chase camera offset from the car (three.js axes) and the car's last position. */
  private readonly offset = new THREE.Vector3();
  private lastX = 0;
  private lastY = 0;
  /** Chase view for a small screen: closer and narrower, so the car and the cars ahead are drawn larger. */
  close = false;
  /** Shake amount 0..1 (kerbs, bumps, high-speed buffet), set by the caller each frame. */
  shake = 0;
  private shakeLevel = 0;
  private clock = 0;

  /** `eye`: driver's eye in car-local coordinates (x forward from the CG, y up from the ground). */
  constructor(cam: THREE.PerspectiveCamera, tracksidePoints: THREE.Vector3[], eye = { x: 0.3, y: 0.8 }) {
    this.cam = cam;
    this.trackside = tracksidePoints;
    this.eye = eye;
  }

  cycle(): void {
    this.mode = CAMERA_MODES[(CAMERA_MODES.indexOf(this.mode) + 1) % CAMERA_MODES.length];
  }

  snap(): void { this.initialised = false; }

  update(s: VehicleSnapshot, dt: number, rearView = false): void {
    const cam = this.cam;
    if (!this.initialised) { this.heading = s.yaw; }
    // Heading lag: unwrap then low-pass.
    let d = s.yaw - this.heading;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    this.heading += d * (1 - Math.exp(-6 * dt));
    const speed = Math.abs(s.vx);
    // Shake: rises fast, settles over ~0.15 s; two incommensurate frequencies so it never looks periodic.
    this.clock += dt;
    this.shakeLevel += (this.shake - this.shakeLevel) * Math.min(1, dt * (this.shake > this.shakeLevel ? 30 : 7));
    const t = this.clock, A = this.shakeLevel;
    const n1 = Math.sin(t * 113) * 0.6 + Math.sin(t * 71 + 1.3) * 0.4, n2 = Math.sin(t * 97 + 0.7) * 0.6 + Math.sin(t * 59 + 2.1) * 0.4;

    if (rearView) {
      const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
      cam.fov = 73;
      cam.position.set(s.x - 2.9*c, 1.15 + s.heave, -s.y + 2.9*sn);
      this.look.set(s.x - 36*c, 0.75 + s.heave, -s.y + 36*sn);
      cam.up.set(0, 1, 0);
      cam.lookAt(this.look);
    } else if (this.mode === 'chase') {
      cam.fov = 58 + Math.min(10, speed * 0.1);
      const dist = (this.close ? 5.6 : 6.2) + speed * (this.close ? 0.018 : 0.03), height = 1.9 + speed * 0.006;
      if (this.close) cam.fov = 48 + Math.min(8, speed * 0.08);
      const ch = Math.cos(this.heading), sh = Math.sin(this.heading);
      // Wanted offset from the car, physics -> three: (x, z, -y).
      this.tmp.set(-ch * dist, height, sh * dist);
      const jumped = (s.x - this.lastX) ** 2 + (s.y - this.lastY) ** 2 > 30 * 30;
      // Snap on first use or after a teleport (reset); otherwise critically-damped smoothing of the offset.
      if (!this.initialised || jumped || !Number.isFinite(this.offset.x)) { this.offset.copy(this.tmp); this.vel.set(0, 0, 0); }
      this.offset.x = smoothDamp(this.offset.x, this.tmp.x, this.vel, 'x', 0.12, dt);
      this.offset.y = smoothDamp(this.offset.y, this.tmp.y, this.vel, 'y', 0.12, dt);
      this.offset.z = smoothDamp(this.offset.z, this.tmp.z, this.vel, 'z', 0.12, dt);
      this.pos.set(s.x + this.offset.x, Math.max(0.4, this.offset.y), -s.y + this.offset.z); // never below the ground
      cam.position.copy(this.pos);
      cam.position.y += A * 0.05 * n1;
      const ahead = 4 + speed * 0.12;
      this.look.set(s.x + Math.cos(s.yaw) * ahead, 0.75, -(s.y + Math.sin(s.yaw) * ahead));
      cam.up.set(0, 1, 0);
      cam.lookAt(this.look);
    } else if (this.mode === 'tvpod') {
      // Rigid on the roll hoop above the driver's head, looking over the halo; rides the body.
      // The view widens a little at speed (up to +6 degrees), so the edges stream past.
      cam.fov = 70 + THREE.MathUtils.clamp((speed - 25) * 0.09, 0, 6);
      const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
      cam.position.set(s.x + c * TV_POD.x, TV_POD.y + s.heave, -(s.y + sn * TV_POD.x));
      cam.rotation.set(-s.pitch - 0.1 + A * 0.008 * n1, s.yaw - Math.PI / 2 + A * 0.003 * n2, -s.roll + A * 0.005 * n2, 'YXZ');
    } else if (this.mode === 'cockpit') {
      cam.fov = 72;
      const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
      const ex = this.eye.x, ez = this.eye.y + s.heave; // eye relative to CG ground point (physics body frame)
      cam.position.set(s.x + c * ex, ez, -(s.y + sn * ex));
      // three cameras look down -Z: yaw - PI/2 aligns the view with car +X; then pitch (nose down
      // = look down) about camera X, then roll (left side up = right side down) about camera Z.
      cam.rotation.set(-s.pitch - 0.14 + A * 0.012 * n1, s.yaw - Math.PI / 2 + A * 0.005 * n2, -s.roll + A * 0.008 * n2, 'YXZ');
      cam.position.y += A * 0.008 * n2;
    } else {
      cam.fov = 30;
      let best = this.trackside[0], bd = Infinity;
      for (const p of this.trackside) {
        const dd = (p.x - s.x) ** 2 + (p.z + s.y) ** 2;
        if (dd < bd) { bd = dd; best = p; }
      }
      cam.position.copy(best);
      cam.fov = THREE.MathUtils.clamp(2000 / Math.max(20, Math.sqrt(bd)), 8, 45);
      this.look.set(s.x, 0.6, -s.y);
      cam.up.set(0, 1, 0);
      cam.lookAt(this.look);
    }
    cam.updateProjectionMatrix();
    this.lastX = s.x; this.lastY = s.y;
    this.initialised = true;
  }
}
