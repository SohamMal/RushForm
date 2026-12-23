import type { TrackId } from '../sim/factory';
import { trackLengthKm } from './trackMeta';
import { CITY_NAMES, DOORWAYS } from './worldTourArt';

/**
 * World Tour: the picture-first home screen for the city circuits. The city's name stands in the sky
 * between two layers of a real view from the game (sky behind, buildings in front), the view changes
 * every few seconds, and the other cities are seen through doorways that open into the full screen.
 * DOM only; the main menu owns it and starts sessions.
 */
export type TourCity = keyof typeof CITY_NAMES & TrackId;
interface View { file: string; place: string; /** Top links' colour, where the picture needs another one. */ nav?: string; /** The name stands in front of this view: something here would hide too much of it. */ over?: true }
interface City {
  name: string; mood: string;
  /** The name's place in the picture: top, width, centre (% of the picture) and colour. */
  top: number; width: number; centre?: number; ink: string; nav?: string;
  /** Ground shade under the controls, strong and light. */
  shade: readonly [string, string];
  views: readonly View[];
}

export const TOUR: Record<TourCity, City> = {
  mumbai: {
    name: 'Mumbai', mood: 'Evening by the sea', top: 11.2, width: 83, ink: '#fff0d6', shade: ['#0d0716f2', '#0d071699'],
    views: [
      { file: 'mumbai', place: 'Gateway of India' }, { file: 'mumbai-marine', place: 'Marine Drive' },
      { file: 'mumbai-station', place: 'Chhatrapati Shivaji Maharaj Terminus' }, { file: 'mumbai-raja', place: 'Lalbaugcha Raja' },
      { file: 'mumbai-bridge', place: 'The sea bridge' }, { file: 'mumbai-temple', place: 'Mumbadevi temple' },
    ],
  },
  jaipur: {
    name: 'Jaipur', mood: 'Golden morning', top: 10.5, width: 66, ink: '#fff3df', shade: ['#1d1a24eb', '#1d1a24a6'],
    views: [
      { file: 'jaipur', place: 'Hawa Mahal' }, { file: 'jaipur-lake', place: 'Jal Mahal' }, { file: 'jaipur-gate', place: 'Patrika Gate' },
      { file: 'jaipur-hall', place: 'Albert Hall' }, { file: 'jaipur-obs', place: 'Jantar Mantar' }, { file: 'jaipur-city', place: 'The Pink City gate' },
    ],
  },
  delhi: {
    name: 'IIT Delhi', mood: 'Winter fog on campus', top: 10.5, width: 72, ink: '#b5492f', nav: '#232b26', shade: ['#11130feb', '#11130f99'],
    views: [
      { file: 'delhi', place: 'Dogra Hall' }, { file: 'delhi-avenue', place: 'The flower avenue', nav: '#fff4e2' },
      { file: 'delhi-circle', place: 'Himadri Circle' }, { file: 'delhi-square', place: 'Red Square' }, { file: 'delhi-food', place: import.meta.env.MODE === 'crazygames' ? 'Night mess, Hostel Road' : 'Rajdhani, Hostel Road' },
    ],
  },
  sahyadri: {
    name: 'Sahyadri', mood: 'Monsoon in the ghats', top: 9.5, width: 80, ink: '#f7ecd6', shade: ['#0c1512d9', '#0c151247'],
    views: [
      { file: 'sahyadri', place: 'Raigad' }, { file: 'sahyadri-devkund', place: 'Devkund falls' }, { file: 'sahyadri-kalavantin', place: 'Kalavantin Durg' },
      { file: 'sahyadri-kaas', place: 'Kaas flowers below Rajgad' }, { file: 'sahyadri-malshej', place: 'Malshej Ghat' }, { file: 'sahyadri-sandhan', place: 'Sandhan Valley' },
      { file: 'sahyadri-sindhudurg', place: 'Sindhudurg' }, { file: 'sahyadri-dudhsagar', place: 'Dudhsagar falls' }, { file: 'sahyadri-bazaar', place: 'Raigad Bazaar Peth' },
    ],
  },
  wonders: {
    name: 'Wonders', mood: 'Seven wonders, seven skies', top: 12.5, width: 84, ink: '#fffaf2', shade: ['#141b2eeb', '#141b2e8c'],
    views: [
      { file: 'wonders', place: 'Taj Mahal' }, { file: 'wonders-colosseum', place: 'Colosseum' }, { file: 'wonders-wall', place: 'Great Wall of China' },
      { file: 'wonders-petra', place: 'Petra', over: true }, { file: 'wonders-pyramid', place: 'Chichén Itzá' }, { file: 'wonders-machu', place: 'Machu Picchu' },
      { file: 'wonders-christ', place: 'Christ the Redeemer' },
    ],
  },
};
export const TOUR_CITIES = Object.keys(TOUR) as TourCity[];
export const isTourCity = (id: string): id is TourCity => Object.prototype.hasOwnProperty.call(TOUR, id);

/** How long each view stays (ms). */
const HOLD = 3000;
const WALK_MS = 1250;
const art = (file: string) => `${import.meta.env.BASE_URL}assets/worldtour/${file}`;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** A doorway as a clip-path: in % of its own box, or in px at a place on the screen. */
const doorShape = (id: TourCity) => `polygon(${DOORWAYS[id].map(([x, y]) => `${(x * 100).toFixed(1)}% ${(y * 100).toFixed(1)}%`).join(',')})`;
const doorAt = (id: TourCity, x: number, y: number, w: number, h: number) =>
  `polygon(${DOORWAYS[id].map(([u, v]) => `${(x + u * w).toFixed(1)}px ${(y + v * h).toFixed(1)}px`).join(',')})`;

/** A doorway with the city seen through it (also the way in from the Formula menu). */
export const doorHtml = (id: TourCity) => `<span class="wt-hole" style="--door:${doorShape(id)}"><i></i><img src="${art(`door-${id}.webp`)}" alt="" width="270" height="360"></span>`;

export class WorldTour {
  readonly el = document.createElement('section');
  onRace: (id: TourCity) => void = () => {};
  onDrive: (id: TourCity) => void = () => {};
  onFormula: () => void = () => {};
  onSettings: (id: TourCity) => void = () => {};
  onSound: () => void = () => {};
  soundOn: () => boolean = () => true;
  /** On a phone: the race settings in a few words, shown as the one button at the top. Also turns on swiping between cities. */
  phoneSetup: (() => string) | null = null;
  /** Set when phone pairing is available. */
  onPhone: (() => void) | null = null;
  private readonly scenes = new Map<TourCity, HTMLElement>();
  private view = 0;
  private walking = false;
  private running = false;
  private timer = 0;
  private raf = 0;
  private pointer = 0;
  private lean = 0;
  private readonly onPointer = (e: PointerEvent) => { this.pointer = e.clientX / innerWidth - 0.5; };

  constructor(public city: TourCity) {
    this.el.className = 'wt';
    this.el.setAttribute('aria-label', 'World Tour');
    this.el.innerHTML = `
      <header class="wt-top"><button class="wt-home" data-wt="formula"><span><b aria-hidden="true">←</b> Formula home</span></button><span class="wt-brand">RUSHFORM</span><nav aria-label="Menu"></nav></header>
      <div class="wt-ui">
        <div class="wt-about"><h1></h1><p></p></div>
        <div class="wt-go"><button class="wt-race" data-wt="race">RACE</button><button class="wt-drive" data-wt="drive">Free drive</button></div>
        <div class="wt-doors" role="group" aria-label="Go to another city"></div>
      </div>`;
    this.el.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button');
      if (!b || this.walking) return;
      const act = b.dataset.wt;
      if (b.dataset.city) void this.walkTo(b.dataset.city as TourCity, b.querySelector('.wt-hole'));
      else if (act === 'race') this.onRace(this.city);
      else if (act === 'drive') this.onDrive(this.city);
      else if (act === 'formula') this.onFormula();
      else if (act === 'settings') this.onSettings(this.city);
      else if (act === 'phone') this.onPhone?.();
      else if (act === 'sound') { this.onSound(); this.drawNav(); }
    });
    let from: { x: number; y: number } | null = null;
    this.el.addEventListener('touchstart', (e) => { const t = e.touches[0]; from = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
    this.el.addEventListener('touchend', (e) => {
      const t = e.changedTouches[0], a = from;
      from = null;
      if (!this.phoneSetup || !a || !t) return;
      const dx = t.clientX - a.x;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 1.6 * Math.abs(t.clientY - a.y)) this.step(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  /** Redraw the top links (the sound was switched, or phone pairing became available). */
  drawNav(): void {
    const nav = this.el.querySelector('nav')!, on = this.soundOn();
    if (this.phoneSetup) { nav.innerHTML = `<button class="wt-setup" data-wt="settings">${this.phoneSetup()} <b>Change</b></button>`; return; }
    nav.innerHTML = `<button data-wt="settings">Race settings</button>
      ${this.onPhone ? '<button class="wt-extra" data-wt="phone">Phone controller</button>' : ''}<button data-wt="sound" aria-pressed="${on}">${on ? 'Sound on' : 'Sound off'}</button>`;
  }

  /** Show the current city and let it move. `from`: the doorway it was entered through. */
  async start(from: Element | null = null): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.drawNav();
    this.place(this.city, 0);
    this.drawDoors();
    this.scene(this.city).hidden = false;
    for (const [id, s] of this.scenes) s.hidden = id !== this.city;
    addEventListener('pointermove', this.onPointer);
    if (!calm()) this.follow();
    if (from && !calm()) {
      this.walking = true;
      this.el.style.visibility = 'hidden';
      const box = from.getBoundingClientRect();
      await this.ready(this.city, 1);
      this.el.style.visibility = '';
      await this.open(this.el, this.scene(this.city), box);
      this.walking = false;
    }
    if (this.running) void this.tour();
  }

  stop(): void {
    this.running = false;
    clearInterval(this.timer);
    cancelAnimationFrame(this.raf);
    removeEventListener('pointermove', this.onPointer);
  }

  /** Next or previous city (arrow keys). */
  step(by: number): void {
    const n = TOUR_CITIES.length, id = TOUR_CITIES[(TOUR_CITIES.indexOf(this.city) + by + n) % n]!;
    void this.walkTo(id, this.el.querySelector(`[data-city="${id}"] .wt-hole`));
  }

  private async walkTo(id: TourCity, from: Element | null): Promise<void> {
    if (this.walking || id === this.city) return;
    this.walking = true;
    clearInterval(this.timer);
    const old = this.scene(this.city), next = this.scene(id), box = from?.getBoundingClientRect(), doors = this.el.querySelector<HTMLElement>('.wt-doors')!;
    const keyboard = doors.contains(document.activeElement);
    this.city = id;
    await this.ready(id, 1);
    this.place(id, 0);
    next.hidden = false;
    if (box && !calm()) {
      doors.style.visibility = 'hidden';
      next.style.zIndex = '2';
      await this.open(next, next, box);
      next.style.zIndex = '';
      doors.style.visibility = '';
      doors.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }
    old.hidden = true;
    this.drawDoors();
    if (keyboard) doors.querySelector('button')?.focus({ preventScroll: true });
    this.walking = false;
    if (this.running) void this.tour();
  }

  /** Walk through a doorway: its shape grows until it is wider than the screen, while the view inside pulls back. */
  private async open(layer: HTMLElement, scene: HTMLElement, box: DOMRect): Promise<void> {
    const W = innerWidth, H = innerHeight, k = Math.max(W, H) * 2.6 / box.width, w = box.width * k, h = box.height * k;
    const how: KeyframeAnimationOptions = { duration: WALK_MS, easing: 'cubic-bezier(.62,.02,.2,1)', fill: 'both' };
    const clip = layer.animate([{ clipPath: doorAt(this.city, box.left, box.top, box.width, box.height) }, { clipPath: doorAt(this.city, W / 2 - w / 2, H / 2 - h * 0.62, w, h) }], how);
    const zoom = scene.querySelector('.wt-zoom')!.animate([{ transform: `translate(${box.left + box.width / 2 - W / 2}px,${box.top + box.height * 0.62 - H / 2}px) scale(2)` }, { transform: 'none' }], how);
    await clip.finished.catch(() => undefined);
    clip.cancel(); zoom.cancel();
  }

  /** The city's picture layers, built the first time it is visited. */
  private scene(id: TourCity): HTMLElement {
    const made = this.scenes.get(id);
    if (made) return made;
    const c = TOUR[id], n = CITY_NAMES[id], e = document.createElement('div');
    const layer = (part: string) => c.views.map((v, i) => `<img class="wt-view ${i ? '' : 'on'}" src="${art(`${v.file}-${part}.webp`)}" alt="" draggable="false">`).join('');
    e.className = 'wt-city';
    e.innerHTML = `<div class="wt-zoom" style="--top:${c.top}%;--w:${c.width}%;--x:${c.centre ?? 50}%;--ink:${c.ink};--g1:${c.shade[0]};--g2:${c.shade[1]}"><div class="wt-plate">
      <div class="wt-sky"><div class="wt-move" data-depth=".25"><div class="wt-drift">${layer('sky')}</div></div></div>
      <div class="wt-move wt-name" data-depth=".6"><svg viewBox="0 0 ${n.w} ${n.h}" role="img" aria-label="${c.name}"><path fill-rule="evenodd" d="${n.d}"/></svg></div>
      <div class="wt-front"><div class="wt-move" data-depth="1">${layer('front')}</div></div>
      </div><div class="wt-floor"></div></div>`;
    this.el.prepend(e);
    this.scenes.set(id, e);
    return e;
  }

  /** Wait until the first `views` views are decoded, but never long: a slow connection must not lock the menu. */
  private async ready(id: TourCity, views = TOUR[id].views.length): Promise<void> {
    const s = this.scene(id), parts = ['.wt-sky', '.wt-front'].flatMap((q) => [...s.querySelectorAll<HTMLImageElement>(`${q} .wt-view`)].slice(0, views));
    await Promise.race([Promise.all(parts.map((i) => i.decode().catch(() => undefined))), new Promise((r) => setTimeout(r, views === 1 ? 2500 : 20000))]);
  }

  private place(id: TourCity, i: number): void {
    const c = TOUR[id], v = c.views[i]!, s = this.scene(id), about = this.el.querySelector('.wt-about')!;
    this.view = i;
    for (const q of ['.wt-sky', '.wt-front']) s.querySelectorAll(`${q} .wt-view`).forEach((e, j) => e.classList.toggle('on', j === i));
    s.querySelector('.wt-name')!.classList.toggle('over', !!v.over);
    about.querySelector('h1')!.textContent = v.place;
    about.querySelector('p')!.textContent = `${c.mood}, ${Number(trackLengthKm(id)).toFixed(1)} km`;
    this.el.querySelector<HTMLElement>('nav')!.style.color = v.nav ?? c.nav ?? '';
    about.classList.remove('swap');
    void (about as HTMLElement).offsetWidth;
    about.classList.add('swap');
  }

  /** The city walks through its places by itself. */
  private async tour(): Promise<void> {
    clearInterval(this.timer);
    if (calm()) return;
    const id = this.city;
    await this.ready(id);
    if (!this.running || this.walking || this.city !== id) return;
    clearInterval(this.timer);
    this.timer = window.setInterval(() => {
      if (!this.walking && !document.hidden && !document.querySelector('dialog[open], #boot')) this.place(id, (this.view + 1) % TOUR[id].views.length);
    }, HOLD);
  }

  private drawDoors(): void {
    this.el.querySelector('.wt-doors')!.innerHTML = TOUR_CITIES.filter((id) => id !== this.city)
      .map((id) => `<button class="wt-door" data-city="${id}">${doorHtml(id)}${TOUR[id].name}</button>`).join('');
  }

  /** Depth: sky, name and buildings shift by different amounts as the mouse moves. */
  private follow(): void {
    const frame = () => {
      this.raf = requestAnimationFrame(frame);
      const d = this.pointer - this.lean;
      if (Math.abs(d) < 0.0005) return;
      this.lean += d * 0.05;
      for (const m of this.scene(this.city).querySelectorAll<HTMLElement>('.wt-move')) m.style.transform = `translateX(${(-this.lean * Number(m.dataset.depth) * 18).toFixed(2)}px)`;
    };
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(frame);
  }
}
