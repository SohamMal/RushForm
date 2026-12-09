import type { DigitalKeys } from './keyboardShaper';
import './mobile.css';

type Steering = 'buttons' | 'tilt';
const choiceKey = 'apexgp.mobileSteering';

export class MobileDrive {
  readonly keys: DigitalKeys = { left: false, right: false, throttle: false, brake: false };
  mode: Steering = 'buttons';
  steer = 0;
  private centre: number | null = null;
  private calibrating = false;
  private attempt = 0;
  private readonly fingers = new Map<number, keyof DigitalKeys>();
  private readonly controls = document.createElement('section');
  private readonly setup = document.createElement('dialog');
  private readonly status: HTMLElement;

  constructor(action: (name: 'camera' | 'pause') => void) {
    document.body.classList.add('mobile-drive');
    this.controls.id = 'mobile-drive';
    this.controls.hidden = true;
    this.controls.innerHTML = `<div class="drive-tools"><button data-action="camera">Camera</button><button data-action="pause">Pause</button></div>
      <div class="drive-arrows"><button data-key="left" aria-label="Steer left">◀</button><button data-key="right" aria-label="Steer right">▶</button></div>
      <div class="drive-pedals"><button data-key="brake">Brake</button><button data-key="throttle">Gas</button></div>`;
    this.setup.id = 'drive-setup';
    this.setup.innerHTML = `<h2>Driving controls</h2><p>Hold your phone in landscape. Choose how to steer.</p>
      <button data-mode="buttons">Left / right buttons</button><button data-mode="tilt">Tilt · set centre</button><p role="status"></p>`;
    document.body.append(this.controls, this.setup);
    this.status = this.setup.querySelector('[role=status]')!;
    this.setup.oncancel = event => event.preventDefault();
    this.setup.querySelector<HTMLButtonElement>('[data-mode=buttons]')!.onclick = () => this.choose('buttons');
    this.setup.querySelector<HTMLButtonElement>('[data-mode=tilt]')!.onclick = () => void this.enableTilt();
    const settings = document.createElement('button');
    settings.textContent = 'Driving controls';
    settings.onclick = () => this.configure();
    document.querySelector('#paused .menu-foot')?.prepend(settings);
    this.controls.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(button => {
      button.onclick = () => action(button.dataset.action as 'camera' | 'pause');
    });
    this.controls.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(button => {
      const key = button.dataset.key as keyof DigitalKeys;
      button.onpointerdown = event => {
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        this.fingers.set(event.pointerId, key);
        this.keys[key] = true;
        button.classList.add('held');
      };
      const release = (event: PointerEvent) => {
        this.fingers.delete(event.pointerId);
        this.keys[key] = [...this.fingers.values()].includes(key);
        button.classList.toggle('held', this.keys[key]);
      };
      button.onpointercancel = button.onpointerup = button.onlostpointercapture = release;
    });
    window.addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear(); });
    window.addEventListener('devicemotion', e => {
      if (document.hidden || (!this.calibrating && (this.controls.hidden || this.mode !== 'tilt'))) return;
      const g = e.accelerationIncludingGravity;
      if (!g || g.x === null || g.y === null || !Number.isFinite(g.x) || !Number.isFinite(g.y) || Math.hypot(g.x, g.y) < 3) return;
      const angle = Math.atan2(g.x, g.y);
      if (this.calibrating) { this.centre = angle; this.choose('tilt'); }
      if (this.centre === null) return;
      const delta = angle - this.centre;
      const roll = Math.atan2(Math.sin(delta), Math.cos(delta)) * 180 / Math.PI;
      this.steer = Math.sign(roll) * Math.min(1, Math.max(0, (Math.abs(roll) - 3) / 45)) ** 1.5;
    });
    let saved = '';
    try { saved = localStorage.getItem(choiceKey) ?? ''; } catch { /* Storage is optional. */ }
    if (saved !== 'buttons') {
      this.configure();
      if (saved === 'tilt') this.status.textContent = 'Tilt selected. Hold your driving position and tap Set centre.';
    }
  }

  private configure() {
    this.clear();
    this.status.textContent = '';
    this.setup.showModal();
  }

  private async enableTilt() {
    const token = ++this.attempt;
    this.calibrating = false;
    try {
      const motion = window.DeviceMotionEvent as typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> };
      if (!window.isSecureContext || !motion || (motion.requestPermission && await motion.requestPermission() !== 'granted')) throw Error();
      if (token !== this.attempt) return;
      this.calibrating = true;
      this.status.textContent = 'Hold still in your driving position.';
      window.setTimeout(() => {
        if (token === this.attempt && this.calibrating) this.status.textContent = 'No tilt reading yet. Lift the screen toward you or choose buttons.';
      }, 1800);
    } catch {
      if (token === this.attempt) this.status.textContent = 'Motion unavailable. Choose buttons or allow motion on HTTPS.';
    }
  }

  private choose(mode: Steering) {
    this.attempt++;
    this.calibrating = false;
    this.mode = mode;
    this.clear();
    this.controls.querySelector<HTMLElement>('.drive-arrows')!.hidden = mode === 'tilt';
    try { localStorage.setItem(choiceKey, mode); } catch { /* Storage is optional. */ }
    this.setup.close();
  }

  get configuring() { return this.setup.open; }

  setActive(active: boolean) {
    if (this.controls.hidden === !active) return;
    this.controls.hidden = !active;
    if (!active) this.clear();
  }

  private clear() {
    this.fingers.clear();
    this.keys.left = this.keys.right = this.keys.throttle = this.keys.brake = false;
    this.steer = 0;
    this.controls.querySelectorAll('.held').forEach(button => button.classList.remove('held'));
  }
}
