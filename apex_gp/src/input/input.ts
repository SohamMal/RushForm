import { CRAZYGAMES } from '../platform/crazygames';
import { MobileDrive, isTouchDevice } from './mobileDrive';
import { autoGas, followSteer } from './touchModel';
import type { AssistLevel, DriverCommand } from '../sim/commands';
import { KeyboardShaper, type DigitalKeys } from './keyboardShaper';
import type { GripEstimate } from '../sim/gripEstimate';
import { openPhoneController, type PhoneState } from './phone';

/**
 * Turns keyboard / gamepad state into a typed DriverCommand once per simulation step.
 *
 * Keyboard inputs are digital, so they are shaped here (never in the vehicle model):
 *  - throttle/brake ramp rates (a 0->1 key press becomes a ~0.2 s squeeze);
 *  - steering rate limit that slows with speed;
 *  - steering assist (off/low/medium/high): caps road-wheel angle near what the front tyres can
 *    use at the current speed. Gamepad steering is analogue and only gets a deadzone + curve.
 */
export interface InputSettings {
  /** Keyboard steering assist level (mirrors Assists.steering). */
  steering: AssistLevel;
  /** Gamepad stick response exponent (1 = linear). */
  gamepadCurve: number;
  gamepadDeadzone: number;
}

export interface Actions {
  camera: boolean; reset: boolean; pause: boolean; telemetry: boolean;
  toggleAbs: boolean; toggleTc: boolean; toggleAuto: boolean; toggleAssist: boolean; toggleBraking: boolean; menu: boolean;
  quality: boolean; exportCsv: boolean; help: boolean; pitMenu: boolean; askTyre: boolean;
  mute: boolean; volumeUp: boolean; volumeDown: boolean; racingLine: boolean;
}

const ACTION_KEYS: Record<string, keyof Actions> = {
  KeyC: 'camera', KeyR: 'reset', KeyP: 'pause', Escape: 'pause', KeyT: 'telemetry',
  Digit1: 'toggleAbs', Digit2: 'toggleTc', Digit3: 'toggleAuto', Digit4: 'toggleAssist', Digit5: 'toggleBraking',
  KeyG: 'quality', KeyX: 'exportCsv', KeyH: 'help', KeyO: 'menu', KeyB: 'pitMenu', KeyN: 'askTyre',
  KeyL: 'racingLine', KeyM: 'mute', Equal: 'volumeUp', NumpadAdd: 'volumeUp', Minus: 'volumeDown', NumpadSubtract: 'volumeDown',
};

export class InputController {
  readonly settings: InputSettings = { steering: 'high', gamepadCurve: 1.6, gamepadDeadzone: 0.08 };
  private readonly held = new Set<string>();
  private readonly pressed = new Set<keyof Actions>();
  private readonly shaper: KeyboardShaper;
  private readonly keys: DigitalKeys = { left: false, right: false, throttle: false, brake: false };
  readonly mobile = isTouchDevice()
    ? new MobileDrive(action => this.pressed.add(action)) : null;
  source: 'keyboard' | 'gamepad' | 'phone' | 'touch' = 'keyboard';
  private readonly readPhone = CRAZYGAMES ? null : openPhoneController(action => this.pressed.add(action));
  private phone: PhoneState | null = null;
  private padShiftUp = false;
  private padShiftDown = false;
  private padPrevButtons: boolean[] = [];
  /** Max road-wheel angle, wheelbase and the car's grip estimate, used by the steering assist. */
  constructor(maxRoadWheel: number, wheelbase: number, grip?: GripEstimate) {
    this.shaper = new KeyboardShaper(maxRoadWheel, wheelbase, grip);
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      this.held.add(e.code);
      this.source = 'keyboard';
      if (!e.repeat && ACTION_KEYS[e.code]) this.pressed.add(ACTION_KEYS[e.code]);
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => this.held.clear());
  }

  /** Consume one-shot actions (called once per frame). */
  takeActions(): Actions {
    const a = {} as Actions;
    for (const k of Object.values(ACTION_KEYS)) a[k] = this.pressed.has(k);
    this.pressed.clear();
    return a;
  }

  get rearViewHeld(): boolean {
    return this.held.has('KeyV') || !!this.padPrevButtons[11] || !!this.mobile?.rear;
  }

  private key(...codes: string[]): boolean { return codes.some((c) => this.held.has(c)); }

  private pollGamepad(): { steer: number; thr: number; brk: number; up: boolean; down: boolean } | null {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    const gp = pads && Array.from(pads).find((p) => p && p.mapping === 'standard');
    if (!gp) { this.padPrevButtons = []; return null; }
    const dz = this.settings.gamepadDeadzone;
    let x = -(gp.axes[0] ?? 0); // stick left = +steer (physics +Y left)
    x = Math.abs(x) < dz ? 0 : Math.sign(x) * ((Math.abs(x) - dz) / (1 - dz)) ** this.settings.gamepadCurve;
    const thr = gp.buttons[7]?.value ?? 0, brk = gp.buttons[6]?.value ?? 0;
    const up = !!gp.buttons[5]?.pressed, down = !!gp.buttons[4]?.pressed;
    const btn = gp.buttons.map((b) => b.pressed);
    const edge = (i: number) => btn[i] && !this.padPrevButtons[i];
    if (edge(3)) this.pressed.add('camera');
    if (edge(9)) this.pressed.add('pause');
    if (edge(8)) this.pressed.add('reset');
    this.padPrevButtons = btn;
    if (Math.abs(x) > 0 || thr > 0.02 || brk > 0.02 || up || down) this.source = 'gamepad';
    return { steer: x, thr, brk, up, down };
  }

  private pad: { steer: number; thr: number; brk: number; up: boolean; down: boolean } | null = null;

  /** Poll devices once per rendered frame (the Gamepad API allocates; keep it out of the step loop). */
  beginFrame(): void {
    this.pad = this.pollGamepad();
    this.phone = this.readPhone?.() ?? null;
    if (this.phone) this.source = 'phone';
    else if (this.mobile && !this.pad) this.source = 'touch';
    else if (this.source === 'phone') this.source = 'keyboard';
  }

  /** Produce the command for one fixed step of length dt at the given forward speed (m/s). */
  sample(dt: number, speed: number, out: DriverCommand): DriverCommand {
    if (this.phone) {
      out.steer = this.phone.steer;
      if (this.phone.assistedSteering) {
        this.shaper.steering = this.settings.steering;
        out.steer *= this.shaper.steerLimit(Math.abs(speed));
      }
      out.throttle = this.phone.throttle;
      out.brake = this.phone.brake;
      out.shiftUp = this.key('KeyE');
      out.shiftDown = this.key('KeyQ');
      return out;
    }
    const pad = this.pad;
    if (pad && this.source === 'gamepad') {
      out.steer = pad.steer;
      out.throttle = pad.thr;
      out.brake = pad.brk;
      out.shiftUp = pad.up; out.shiftDown = pad.down;
      this.padShiftUp = pad.up; this.padShiftDown = pad.down;
      this.shaper.steer = out.steer; this.shaper.throttle = out.throttle; this.shaper.brake = out.brake;
      return out;
    }
    const sh = this.shaper;
    sh.steering = this.settings.steering;
    const touch = this.mobile?.keys;
    this.keys.left = !!touch?.left || this.key('KeyA', 'ArrowLeft');
    this.keys.right = !!touch?.right || this.key('KeyD', 'ArrowRight');
    this.keys.throttle = !!touch?.throttle || this.key('KeyW', 'ArrowUp');
    this.keys.brake = !!touch?.brake || this.key('KeyS', 'ArrowDown', 'Space');
    const m = this.mobile;
    const gas = m?.settings.autoGas ? autoGas(speed, this.keys.brake, m.wait, m.speedCap) : null;
    if (gas) this.keys.throttle = gas.throttle > 0;
    const before = sh.steer;
    sh.update(dt, speed, this.keys);
    if (m && m.settings.steering !== 'buttons' && !this.keys.left && !this.keys.right) {
      // A thumb is analogue, so it needs no turn-in ramp; but with the assist off a slide of a centimetre
      // would be full lock at 300 km/h. The lowest assist level is the least a touch screen works with.
      if (sh.steering === 'off') sh.steering = 'low';
      sh.steer = followSteer(before, m.steer, sh.steerLimit(Math.abs(speed)), dt);
    }
    out.steer = sh.steer;
    out.throttle = gas ? Math.min(sh.throttle, gas.throttle) : sh.throttle;
    out.brake = gas ? Math.max(sh.brake, this.keys.brake ? 0 : gas.brake) : sh.brake;
    out.shiftUp = this.key('KeyE', 'ShiftRight') || this.padShiftUp;
    out.shiftDown = this.key('KeyQ', 'ControlRight') || this.padShiftDown;
    return out;
  }

  /** Raw keyboard state of the last sample (telemetry): 1 left, 2 right, 4 throttle, 8 brake. */
  get keyMask(): number {
    const k = this.keys;
    return (k.left ? 1 : 0) | (k.right ? 2 : 0) | (k.throttle ? 4 : 0) | (k.brake ? 8 : 0);
  }

  reset(): void { this.shaper.reset(); }
}
