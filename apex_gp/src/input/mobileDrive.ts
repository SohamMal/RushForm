import type { DigitalKeys } from './keyboardShaper';
import { slideCentre, slideSteer, tiltSteer } from './touchModel';
import { portalDevice } from '../platform/sdkReady';
import '../mobile/mobile.css';

export type TouchSteering = 'slide' | 'tilt' | 'buttons';
export type ButtonSize = 'small' | 'medium' | 'large';
export interface TouchSettings {
  steering: TouchSteering;
  /** The car accelerates by itself; the right thumb only brakes. */
  autoGas: boolean;
  /** Steering on the right, pedals on the left. */
  swap: boolean;
  size: ButtonSize;
}

const STORE = 'rushform.touch.v1';
/** The choice saved by the first phone version ('buttons' or 'tilt'). */
const OLD_STORE = 'apexgp.mobileSteering';
const SCALE: Record<ButtonSize, number> = { small: 0.85, medium: 1, large: 1.18 };
/** Thumb travel (CSS px) from straight to full steering. */
const REACH = 58;

/** Phones and tablets get the touch layout. `?mobile=1` / `?mobile=0` force it, for testing. */
export function isTouchDevice(): boolean {
  const forced = new URLSearchParams(location.search).get('mobile');
  if (forced) return forced === '1';
  // CrazyGames asks games to go by its own answer: many laptops have touch screens.
  if (portalDevice) return portalDevice !== 'desktop';
  return navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches;
}

function load(): TouchSettings {
  const s: TouchSettings = { steering: 'slide', autoGas: true, swap: false, size: 'medium' };
  try {
    if (localStorage.getItem(OLD_STORE) === 'tilt') s.steering = 'tilt';
    const raw = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Partial<TouchSettings> | null;
    if (raw && typeof raw === 'object') {
      if (raw.steering === 'slide' || raw.steering === 'tilt' || raw.steering === 'buttons') s.steering = raw.steering;
      if (typeof raw.autoGas === 'boolean') s.autoGas = raw.autoGas;
      if (typeof raw.swap === 'boolean') s.swap = raw.swap;
      if (raw.size && raw.size in SCALE) s.size = raw.size;
    }
  } catch { /* storage unavailable: defaults */ }
  return s;
}

/** On-screen steering and pedals, and the tilt sensor. Says what the thumbs ask for; input.ts turns it into a command. */
export class MobileDrive {
  readonly settings = load();
  readonly keys: DigitalKeys = { left: false, right: false, throttle: false, brake: false };
  /** Thumb or tilt steering, -1 right .. +1 left. */
  steer = 0;
  /** The look-behind button is held. */
  rear = false;
  /** Automatic gas waits: before the lights go out, or until the first touch of a practice session. */
  wait = false;
  /** Speed (m/s) automatic gas keeps to under a caution. */
  speedCap = Infinity;
  /** A thumb has touched the driving controls since this was last cleared. */
  touched = false;
  /** Tilt was chosen but the phone gives no readings. */
  onTiltFailed: () => void = () => {};
  readonly el = document.createElement('section');
  private readonly stick = document.createElement('div');
  private readonly knob = document.createElement('i');
  private readonly fingers = new Map<number, keyof DigitalKeys>();
  private thumb: number | null = null;
  private centre = 0;
  private lastTilt = -Infinity;
  private tiltAsked = false;

  constructor(action: (name: 'pause') => void) {
    document.body.classList.add('mobile-drive');
    this.el.id = 'm-drive';
    this.el.hidden = true;
    this.el.innerHTML = `<div class="m-zone m-steer-zone"></div><div class="m-zone m-brake-zone"></div>
      <div class="m-arrows"><button data-key="left" aria-label="Steer left"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><button data-key="right" aria-label="Steer right"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div>
      <div class="m-pedals"><button data-key="brake">Brake</button><button data-key="throttle">Gas</button></div>
      <div class="m-tools"><button class="m-round m-rear" aria-label="Hold to look behind"><svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="9" rx="3"/><path d="M12 16v4M9 10l3 3 3-3"/></svg></button><button class="m-round m-pause" aria-label="Pause"><svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg></button></div>`;
    this.stick.className = 'm-stick';
    this.stick.append(this.knob);
    this.el.append(this.stick);
    document.body.append(this.el);

    const zone = this.el.querySelector<HTMLElement>('.m-steer-zone')!;
    zone.onpointerdown = (e) => {
      if (this.thumb !== null) return;
      e.preventDefault();
      zone.setPointerCapture(e.pointerId);
      this.thumb = e.pointerId;
      this.centre = e.clientX;
      this.touched = true;
      // The slider comes to the thumb: there is no spot to find without looking.
      const w = this.stick.offsetWidth / 2, h = this.stick.offsetHeight / 2;
      this.stick.style.left = `${Math.max(w, Math.min(innerWidth - w, e.clientX))}px`;
      this.stick.style.top = `${Math.max(h, Math.min(innerHeight - h, e.clientY))}px`;
      this.stick.classList.add('held');
      this.slide(e.clientX);
    };
    zone.onpointermove = (e) => { if (e.pointerId === this.thumb) this.slide(e.clientX); };
    zone.onpointerup = zone.onpointercancel = zone.onlostpointercapture = (e) => { if (e.pointerId === this.thumb) this.releaseThumb(); };

    // With automatic gas the whole lower right side brakes; the button only shows where.
    this.hold(this.el.querySelector<HTMLElement>('.m-brake-zone')!, 'brake', this.el.querySelector<HTMLElement>('[data-key=brake]')!);
    this.el.querySelectorAll<HTMLElement>('[data-key]').forEach((b) => this.hold(b, b.dataset.key as keyof DigitalKeys, b));

    const rear = this.el.querySelector<HTMLElement>('.m-rear')!;
    rear.onpointerdown = (e) => { e.preventDefault(); rear.setPointerCapture(e.pointerId); this.rear = true; rear.classList.add('held'); };
    rear.onpointerup = rear.onpointercancel = rear.onlostpointercapture = () => { this.rear = false; rear.classList.remove('held'); };
    this.el.querySelector<HTMLElement>('.m-pause')!.onclick = () => action('pause');

    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear(); });
    window.addEventListener('devicemotion', (e) => {
      if (this.settings.steering !== 'tilt') return;
      const g = e.accelerationIncludingGravity;
      if (!g || g.x === null || g.y === null) return;
      this.lastTilt = performance.now();
      const s = tiltSteer(g.x, g.y);
      if (s !== null && !this.el.hidden) this.steer = s;
    });
    // iPhones give motion readings only after being asked from a tap, once per visit.
    window.addEventListener('click', () => { if (this.settings.steering === 'tilt' && !this.tiltAsked) void this.askTilt(); });
    this.apply();
  }

  private hold(target: HTMLElement, key: keyof DigitalKeys, shown: HTMLElement): void {
    target.onpointerdown = (e) => {
      e.preventDefault();
      target.setPointerCapture(e.pointerId);
      this.fingers.set(e.pointerId, key);
      this.keys[key] = true;
      this.touched = true;
      shown.classList.add('held');
    };
    target.onpointerup = target.onpointercancel = target.onlostpointercapture = (e) => {
      if (!this.fingers.delete(e.pointerId)) return;
      this.keys[key] = [...this.fingers.values()].includes(key);
      shown.classList.toggle('held', this.keys[key]);
    };
  }

  private slide(x: number): void {
    const reach = REACH * SCALE[this.settings.size];
    this.centre = slideCentre(this.centre, x, reach);
    this.steer = slideSteer(x - this.centre, reach);
    this.knob.style.transform = `translateX(${(x - this.centre).toFixed(1)}px)`;
  }

  private releaseThumb(): void {
    this.thumb = null;
    this.steer = 0;
    this.stick.classList.remove('held');
    this.stick.style.left = this.stick.style.top = this.knob.style.transform = '';
  }

  /** Change a setting, keep it for the next visit and redraw the controls. */
  set<K extends keyof TouchSettings>(key: K, value: TouchSettings[K]): void {
    this.settings[key] = value;
    try { localStorage.setItem(STORE, JSON.stringify(this.settings)); } catch { /* this visit only */ }
    this.clear();
    this.apply();
    if (key === 'steering' && value === 'tilt') void this.askTilt();
  }

  /** Ask for the motion sensor. Back to the slider when the phone or the page does not allow it. */
  private async askTilt(): Promise<void> {
    this.tiltAsked = true;
    const asked = performance.now();
    let ok = window.isSecureContext && 'DeviceMotionEvent' in window;
    if (ok) {
      const motion = window.DeviceMotionEvent as typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> };
      try { ok = !motion.requestPermission || (await motion.requestPermission()) === 'granted'; } catch { ok = false; }
    }
    if (ok) {
      await new Promise((r) => setTimeout(r, 1500));
      ok = this.lastTilt >= asked;
    }
    if (ok || this.settings.steering !== 'tilt') return;
    this.set('steering', 'slide');
    this.onTiltFailed();
  }

  private apply(): void {
    const s = this.settings;
    for (const m of ['slide', 'tilt', 'buttons']) this.el.classList.toggle(`m-${m}`, s.steering === m);
    this.el.classList.toggle('m-auto', s.autoGas);
    document.body.classList.toggle('m-swap', s.swap);
    this.el.style.setProperty('--ms', String(SCALE[s.size]));
  }

  setActive(active: boolean): void {
    if (this.el.hidden === !active) return;
    this.el.hidden = !active;
    if (!active) this.clear();
  }

  private clear(): void {
    this.fingers.clear();
    this.keys.left = this.keys.right = this.keys.throttle = this.keys.brake = false;
    this.rear = false;
    this.releaseThumb();
    this.el.querySelectorAll('.held').forEach((b) => b.classList.remove('held'));
  }
}
