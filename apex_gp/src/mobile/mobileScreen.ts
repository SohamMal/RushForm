import type { AssistLevel, AssistPreset, Assists } from '../sim/commands';
import type { LevelKey } from '../ui/assistsMenu';
import { rejoinText } from '../ui/rejoinCard';
import { hardOnPhone } from './phoneAssists';
import type { MobileDrive, TouchSettings } from '../input/mobileDrive';
import type { Race } from '../sim/race/race';
import type { Simulation } from '../sim/world';
import { StuckWatch } from '../input/touchModel';
import { formatLap } from '../ui/hud';
import { withoutKeys } from './messageText';
import { phoneShadows, setPhoneShadows } from './phoneShadows';

/**
 * Everything a phone shows while driving: position, lap, speed and gear; one message at a time; the pause
 * screen and the first drive. The computer's panels stay in the page but are hidden by mobile.css; the
 * messages they receive are read from them here, so the two layouts can never say different things
 * and the computer's code does not know the phone exists.
 */
export interface ScreenHost {
  resume(): void;
  restart(): void;
  leave(): void;
  /** Put the car back on the track. */
  rejoin(): void;
  quickRace(): void;
  assists(): AssistPreset | 'custom';
  setAssists(p: AssistPreset): void;
  levels(): Readonly<Assists>;
  setLevel(key: LevelKey, level: AssistLevel): void;
  autoRejoin(): boolean;
  setAutoRejoin(on: boolean): void;
  camera(): string;
  setCamera(id: string): void;
  line(): string;
  setLine(id: string): void;
  /** The engineer confirms a stop on this lap. */
  confirmBox(): void;
  /** May the game take the whole screen by itself? */
  fullScreen: boolean;
  sound(): { on: boolean; volume: number };
  toggleSound(): void;
  stepVolume(by: number): void;
  credits(): void;
  /** What "leave" goes back to. */
  leaveLabel(): string;
}

export interface FrameState {
  mode: 'menu' | 'practice' | 'qualifying' | 'race';
  sim: Simulation;
  race: Race | null;
  /** The driving view is up: not paused, no menu, no intro or finish show. */
  driving: boolean;
  /** Seconds until the car is put back on the track (0: waiting for a gap), or null. */
  rejoin: number | null;
  cancelRejoin: () => void;
  qualiLap: string;
}

interface Choice { label: string; main?: boolean; run: () => void }
interface Message { key: string; kicker?: string; text: string; tone?: 'alert' | 'plain'; choices?: Choice[] }

const COACH = 'rushform.mobileCoach.v1';
const CAMERAS = [['chase', 'Chase'], ['tvpod', 'TV pod'], ['cockpit', 'Cockpit']] as const;

const el = (cls: string, html = ''): HTMLDivElement => {
  const e = document.createElement('div');
  e.className = cls;
  e.innerHTML = html;
  return e;
};
const OPENED = 'rushform.mobileOpened.v1';
const opened = (): boolean => { try { const o = localStorage.getItem(OPENED) === '1'; localStorage.setItem(OPENED, '1'); return o; } catch { return false; } };
const seen = (): boolean => { try { return localStorage.getItem(COACH) === '1'; } catch { return false; } };

export class MobileScreen {
  private readonly hud = el('m-hud', '<div class="m-pos"></div><div class="m-sub"></div>');
  private readonly speed = el('m-speed', '<div class="m-lights"><i></i><i></i><i></i><i></i><i></i><i></i></div><b></b><em></em><small>km/h</small>');
  private readonly card = el('m-card');
  private readonly pause = el('m-pause-screen');
  private readonly options = el('m-options');
  private readonly turn = el('m-turn', `<svg viewBox="0 0 120 92" aria-hidden="true"><rect x="10" y="8" width="38" height="72" rx="8" opacity=".4"/><rect x="38" y="42" width="72" height="38" rx="8"/><path d="M62 12c16 0 24 7 25 19M79 24l8 8 8-8"/></svg>
    <h2>Turn your phone</h2><p>If the screen stays upright, turn off its rotation lock.</p><button class="m-go" hidden>Full screen</button>`);
  private readonly lights = Array.from(this.speed.querySelectorAll('i'));
  private readonly pos = this.hud.querySelector<HTMLElement>('.m-pos')!;
  private readonly sub = this.hud.querySelector<HTMLElement>('.m-sub')!;
  private readonly num = this.speed.querySelector('b')!;
  private readonly gear = this.speed.querySelector('em')!;
  private readonly cache = new Map<HTMLElement, string>();
  private readonly find = new Map<string, HTMLElement | null>();
  private cardKey = '';
  private nextDraw = 0;
  private race: Race | null = null;
  /** Lap on which the pit question was answered. */
  private answered = -1;
  private readonly stuck = new StuckWatch();
  private isStuck = false;
  private notice: { text: string; until: number } | null = null;
  private leaveArmed = false;
  private page: 'controls' | 'assists' | 'sound' | 'graphics' = 'controls';
  /** The settings are open from the menu (its bar stays under them), not from a pause. */
  private inMenu = false;
  /** Shadows were switched; the picture is set up when the game loads. */
  private shadowsChanged = false;
  /** First drive: 0 waiting for the first touch, 1 steer, 2 brake, 3 offer a race, 4 done. */
  private coach = seen() ? 4 : 0;
  private steered = 0;
  private wentFull = false;
  private coachTime = 0;

  constructor(private readonly drive: MobileDrive, private readonly host: ScreenHost) {
    this.card.setAttribute('role', 'status');
    this.hud.hidden = this.speed.hidden = this.card.hidden = this.pause.hidden = this.options.hidden = true;
    document.body.append(this.hud, this.speed, this.card, this.pause, this.options, this.turn);
    this.drive.onTiltFailed = () => {
      this.say('This phone gives no tilt readings here. Steering is back to Slide.', 5);
      if (!this.pause.hidden) this.drawPause();
      if (!this.options.hidden) this.drawOptions();
    };
    const full = this.turn.querySelector('button')!;
    full.hidden = !host.fullScreen || !document.fullscreenEnabled;
    full.onclick = () => void this.fullScreen();
    // The browser's bars take a fifth of a phone's height: use the whole screen from the first tap, and again after a pause.
    if (host.fullScreen && document.fullscreenEnabled) addEventListener('pointerup', (e) => {
      if (document.fullscreenElement || this.upright || (this.wentFull && !(e.target as Element).closest?.('[data-m=resume]'))) return;
      this.wentFull = true;
      void this.fullScreen();
    });
    for (const screen of [this.pause, this.options]) screen.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-m]');
      if (b) this.press(b.dataset.m!);
    });
  }

  get upright(): boolean { return innerHeight > innerWidth; }
  /** The first drive is teaching; the computer's tips stay quiet. */
  get coaching(): boolean { return this.coach < 4; }
  /** The very first visit goes straight to the first drive; later ones open the menu. */
  readonly firstVisit = !seen() && !opened();

  /** A short notice in the message slot. */
  say(text: string, seconds = 3): void { this.notice = { text, until: performance.now() + seconds * 1000 }; }

  private async fullScreen(): Promise<void> {
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
    } catch { /* not allowed here (iPhone, some pages): turning the phone still works */ }
  }

  // ------------------------------------------------------------------ pause

  setPaused(show: boolean): void {
    if (this.pause.hidden === !show && this.options.hidden) return;
    this.leaveArmed = false;
    this.leaveMenu();
    this.pause.hidden = !show;
    this.options.hidden = true;
    if (show) this.drawPause();
  }

  /** The menu's Settings tab. */
  openSettings(): void { this.inMenu = true; this.page = 'controls'; this.options.classList.add('in-menu'); this.options.hidden = false; this.drawOptions(); }
  closeSettings(): void { if (this.inMenu) { this.leaveMenu(); this.options.hidden = true; } }
  private leaveMenu(): void { this.inMenu = false; this.options.classList.remove('in-menu'); }

  private seg(kind: string, items: readonly (readonly [string, string])[], on: string): string {
    return `<div class="m-seg">${items.map(([id, label]) => `<button data-m="${kind}:${id}" class="${id === on ? 'on' : ''}" aria-pressed="${id === on}">${label}</button>`).join('')}</div>`;
  }

  /** Can the player still ask for a tyre stop? */
  private canBox(): boolean {
    const r = this.race, s = r?.player.stint;
    return !!r && !!s && !!r.player.sim.track.pit && !s.active && !r.player.finished && r.lapOf(r.player) < r.config.laps;
  }

  private drawPause(): void {
    const s = this.drive.settings, h = this.host, r = this.race;
    const boxing = !!r && r.player.stint?.boxLap === r.lapOf(r.player);
    this.pause.innerHTML = `<div class="m-col"><h2>Paused</h2>
      <button class="m-go" data-m="resume">Resume</button>
      ${this.canBox() ? `<button class="m-sec" data-m="box">${boxing ? 'Cancel pit stop' : 'Pit this lap'}</button>` : ''}
      <div class="m-two"><button class="m-sec" data-m="restart">Restart</button><button class="m-sec" data-m="leave">${this.leaveArmed ? 'Tap again' : h.leaveLabel()}</button></div></div>
      <div class="m-panel">
      <h3>Steering</h3>${this.seg('steering', [['slide', 'Slide'], ['tilt', 'Tilt'], ['buttons', 'Buttons']], s.steering)}
      <h3>Help</h3>${this.seg('assists', [['easy', 'Easy'], ['medium', 'Medium'], ['pro', 'Pro'], ['custom', 'Custom']], h.assists())}
      <h3>Camera</h3>${this.seg('camera', CAMERAS, h.camera())}
      <button class="m-more" data-m="options"><span>More controls</span><span>Open</span></button></div>`;
  }

  /** The top line: Back and a title in a pause, the four pages in the menu. */
  private head(title: string, extra = ''): string {
    if (this.inMenu) return `<header>${this.seg('page', [['controls', 'Controls'], ['assists', 'Help'], ['sound', 'Sound'], ['graphics', 'Graphics']], this.page)}</header>${extra}`;
    return `<header><button class="m-round" data-m="back" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><h2>${title}</h2>${extra}</header>`;
  }

  private toggle(key: string, label: string, on: boolean): string {
    return `<button class="m-switch${on ? ' on' : ''}" data-m="${key}" aria-pressed="${on}"><span>${label}</span><i></i></button>`;
  }

  private drawSound(): void {
    const s = this.host.sound();
    this.options.innerHTML = `${this.head('Sound')}<div class="m-switches">${this.toggle('sound', 'Sound', s.on)}</div>
      <div class="m-rows"><div><h3>Volume</h3><div class="m-seg"><button data-m="volume:-0.1" aria-label="Quieter">−</button><b>${Math.round(s.volume * 100)} %</b><button data-m="volume:0.1" aria-label="Louder">+</button></div></div></div>`;
  }

  private drawGraphics(): void {
    this.options.innerHTML = `${this.head('Graphics')}<div class="m-switches">${this.toggle('shadows', this.shadowsChanged ? 'Shadows: next start' : 'Shadows', phoneShadows())}</div>
      <p class="m-note">Sharpness adapts to your phone's speed by itself. Turn shadows off if racing feels slow.</p><button class="m-sec m-credits" data-m="credits">Credits</button>`;
  }

  private drawAssists(): void {
    const h = this.host, a = h.levels();
    const levels = [['off', 'Off'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] as const;
    const row = (key: LevelKey, label: string, help: string, items: readonly (readonly [string, string])[] = levels) =>
      `<div><h3>${label}<span>${help}</span></h3>${this.seg('level:' + key, items, a[key])}</div>`;
    const line = this.inMenu ? `<div><h3>Racing line<span>Shows where to brake</span></h3>${this.seg('line', [['off', 'Off'], ['corners', 'Corners'], ['full', 'Full']], h.line())}</div>` : '';
    this.options.innerHTML = `${this.head('Assists', this.seg('assists', [['easy', 'Easy'], ['medium', 'Medium'], ['pro', 'Pro'], ['custom', 'Custom']], h.assists()))}
      <div class="m-assists">${row('braking', 'Braking', 'Brakes before corners')}${row('abs', 'Anti-lock brakes', 'Stops wheels locking')}
      ${row('tractionControl', 'Traction control', 'Stops wheelspin')}${row('steering', 'Steering', 'Stops turning too sharply', levels.slice(1))}
      <div><h3>Auto rejoin<span>Back on track after 5 s</span></h3>${this.seg('rejoin', [['off', 'Off'], ['on', 'On']], h.autoRejoin() ? 'on' : 'off')}</div>${line}
      <p>${hardOnPhone(a) ? '<b>Hard on a phone.</b> With little help the car locks up and spins easily.' : 'Gears are automatic on a phone.'}</p></div>`;
  }

  private drawOptions(): void {
    if (this.page === 'assists') { this.drawAssists(); return; }
    if (this.page === 'sound') { this.drawSound(); return; }
    if (this.page === 'graphics') { this.drawGraphics(); return; }
    const s = this.drive.settings;
    const toggle = this.toggle;
    const pick = (id: string, label: string, text: string, svg: string) => `<button class="m-pick${s.steering === id ? ' on' : ''}" data-m="steering:${id}" aria-pressed="${s.steering === id}"><svg viewBox="0 0 78 48" aria-hidden="true">${svg}</svg><b>${label}</b><span>${text}</span></button>`;
    // In the menu the four pages share these; in a pause this one page has them all.
    const size = `<button class="m-switch" data-m="size:${{ small: 'medium', medium: 'large', large: 'small' }[s.size]}"><span>Button size</span><b>${s.size.replace(/^./, (c) => c.toUpperCase())}</b></button>`;
    this.options.innerHTML = `${this.head('Controls')}
      <div class="m-picks">${pick('slide', 'Slide', 'Move your thumb', '<rect x="6" y="10" width="66" height="28" rx="14"/><circle cx="50" cy="24" r="9" fill="currentColor"/>')}
      ${pick('tilt', 'Tilt', 'Turn the phone like a wheel', '<rect x="14" y="12" width="50" height="24" rx="5" transform="rotate(-14 39 24)"/><path d="M8 42c-4-6-4-12-1-17M70 6c4 6 4 12 1 17"/>')}
      ${pick('buttons', 'Buttons', 'Tap left or right', '<rect x="6" y="9" width="30" height="30" rx="7"/><rect x="42" y="9" width="30" height="30" rx="7"/><path d="M24 18l-6 6 6 6M54 18l6 6-6 6"/>')}</div>
      <div class="m-switches">${toggle('autoGas', 'Automatic gas', s.autoGas)}${toggle('swap', 'Swap sides', s.swap)}${this.inMenu ? size : toggle('shadows', this.shadowsChanged ? 'Shadows: next start' : 'Shadows', phoneShadows())}</div>
      ${this.inMenu ? '' : `<div class="m-rows"><div><h3>Button size</h3>${this.seg('size', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], s.size)}</div>
      <div><h3>Racing line</h3>${this.seg('line', [['off', 'Off'], ['corners', 'Corners'], ['full', 'Full']], this.host.line())}</div></div>`}`;
  }

  private press(what: string): void {
    const [kind, value, level] = what.split(':');
    const h = this.host, s = this.drive.settings;
    if (kind === 'resume') { h.resume(); return; }
    if (kind === 'restart') { h.restart(); return; }
    if (kind === 'leave') {
      // Two taps, so a race is not lost to a stray thumb.
      if (this.leaveArmed || !this.race) { this.leaveArmed = false; h.leave(); return; }
      this.leaveArmed = true;
    } else if (kind === 'box') {
      const r = this.race, stint = r?.player.stint;
      if (r && stint) this.box(stint.boxLap !== r.lapOf(r.player));
      h.resume();
      return;
    } else if (kind === 'steering') this.drive.set('steering', value as TouchSettings['steering']);
    else if (kind === 'size') this.drive.set('size', value as TouchSettings['size']);
    else if (kind === 'autoGas') this.drive.set('autoGas', !s.autoGas);
    else if (kind === 'swap') this.drive.set('swap', !s.swap);
    else if (kind === 'shadows') { setPhoneShadows(!phoneShadows()); this.shadowsChanged = true; }
    else if (kind === 'page') this.page = value as typeof this.page;
    else if (kind === 'sound') h.toggleSound();
    else if (kind === 'volume') h.stepVolume(Number(value));
    else if (kind === 'credits') { h.credits(); return; }
    else if (kind === 'assists' && value === 'custom') { this.page = 'assists'; this.pause.hidden = true; this.options.hidden = false; }
    else if (kind === 'assists') h.setAssists(value as AssistPreset);
    else if (kind === 'level') h.setLevel(value as LevelKey, level as AssistLevel);
    else if (kind === 'rejoin') h.setAutoRejoin(value === 'on');
    else if (kind === 'camera') h.setCamera(value);
    else if (kind === 'line') h.setLine(value);
    else if (kind === 'options') { this.page = 'controls'; this.pause.hidden = true; this.options.hidden = false; }
    else if (kind === 'back') { this.options.hidden = true; this.pause.hidden = false; }
    if (this.options.hidden) this.drawPause(); else this.drawOptions();
  }

  // ------------------------------------------------------------------ driving

  private box(yes: boolean): void {
    const r = this.race, s = r?.player.stint;
    if (!r || !s) return;
    const lap = r.lapOf(r.player);
    this.answered = lap;
    // Staying out moves the plan on a lap, as long as one is left to stop on.
    s.boxLap = yes ? lap : lap + 1 < r.config.laps ? lap + 1 : Infinity;
    if (yes) this.host.confirmBox();
  }

  /** Ask about a stop on the run to the pit entry, when one is planned, needed or worth it. */
  private pitQuestion(): Message | null {
    const r = this.race, p = r?.player, s = p?.stint, pit = p?.sim.track.pit;
    if (!r || !p || !s || !pit || !r.started || s.active || s.guiding || p.finished || p.retired || s.service !== 'tyres' || !r.control.pitOpen) return null;
    const lap = r.lapOf(p), toEntry = pit.def.entryS - 480 - pit.rel(p.sim.s);
    if (lap >= r.config.laps || this.answered === lap || toEntry < 0 || toEntry > 1500) return null;
    const flag = r.control.flag, last = r.stopRequired && s.stops === 0 && lap >= r.config.laps - 1;
    const why = last ? 'Last chance for your pit stop.' : s.wear >= 0.82 ? 'Your tyres are worn out.' : lap >= s.boxLap ? 'Time for your pit stop.'
      : (flag === 'vsc' || flag === 'safety') && s.stops === 0 && s.wear >= 0.2 && lap < r.config.laps - 1 ? 'Slow race: a stop costs less now.' : '';
    if (!why) return null;
    return { key: 'pit' + lap, kicker: 'Engineer', text: `${why} Pit this lap?`, choices: [
      { label: `Pit · ${s.next}`, main: true, run: () => this.box(true) }, { label: 'Stay out', run: () => this.box(false) }] };
  }

  /** First drive: one thing at a time, and the next only when the player has done this one. */
  private teach(f: FrameState, dt: number): Message | null {
    if (this.coach >= 4 || f.mode !== 'practice') return null;
    const d = this.drive, s = d.settings;
    this.coachTime += dt;
    const next = (n: number) => { this.coach = n; this.coachTime = 0; };
    const kicker = 'First drive';
    if (this.coach === 0) {
      if (d.touched || (s.steering === 'tilt' && this.coachTime > 2)) next(1);
      else return { key: 'c0', kicker, text: s.steering === 'slide' ? `Put your ${s.swap ? 'right' : 'left'} thumb on the slider` : 'Touch the screen to start' };
    }
    if (this.coach === 1) {
      if (Math.abs(d.steer) > 0.25 || d.keys.left || d.keys.right) this.steered += dt;
      if ((this.steered > 1 && this.coachTime > 4) || this.coachTime > 25) next(2);
      else return { key: 'c1', kicker, text: `${s.steering === 'slide' ? 'Slide to steer' : s.steering === 'tilt' ? 'Turn the phone to steer' : 'Tap the arrows to steer'}. ${s.autoGas ? 'The gas is automatic.' : 'Hold Gas to go.'}` };
    }
    if (this.coach === 2) {
      if ((d.keys.brake && this.coachTime > 1.5) || this.coachTime > 25) next(3);
      else return { key: 'c2', kicker, text: `Hold Brake on the ${s.swap ? 'left' : 'right'} before a corner` };
    }
    if (this.coachTime > 14) { this.finishCoach(); return null; }
    return { key: 'c3', kicker: 'Well done', text: 'Ready to race? 3 laps against 9 cars.', choices: [
      { label: 'Race', main: true, run: () => { this.finishCoach(); this.host.quickRace(); } }, { label: 'Keep driving', run: () => this.finishCoach() }] };
  }

  private finishCoach(): void {
    this.coach = 4;
    try { localStorage.setItem(COACH, '1'); } catch { /* asked again next visit */ }
  }

  /** An element of the computer's interface (kept once found; they are all made at start-up). */
  private at(selector: string): HTMLElement | null {
    let e = this.find.get(selector);
    if (!e) { e = document.querySelector<HTMLElement>(selector); this.find.set(selector, e); }
    return e;
  }

  /** The most important thing to say now, or null. */
  private message(teaching: Message | null, f: FrameState): Message | null {
    const on = (sel: string) => { const e = this.at(sel); return e?.classList.contains('show') ? e : null; };
    const text = (e: Node | null | undefined) => e?.textContent?.trim() ?? '';
    if (on('.start-lights')) return null; // the lights stand where the messages go
    const pit = this.pitQuestion();
    if (pit) return pit;
    if (f.rejoin !== null) return { key: 'rejoin', kicker: 'Off the track', text: rejoinText(f.rejoin), choices: [
      { label: 'Now', main: true, run: () => this.host.rejoin() }, { label: 'Cancel', run: f.cancelRejoin }] };
    if (this.isStuck) return { key: 'stuck', text: 'Stuck?', choices: [{ label: 'Back on track', main: true, run: () => { this.isStuck = false; this.host.rejoin(); } }] };
    if (teaching) return teaching;
    const quick = on('.quick-card');
    if (quick) {
      const tap = (q: string) => () => quick.querySelector<HTMLButtonElement>(`[data-q=${q}]`)?.click();
      return { key: 'quick', kicker: 'Ready to race?', text: text(quick.querySelector('.grid-line')), choices: [{ label: 'Race', main: true, run: tap('race') }, { label: 'Keep driving', run: tap('keep') }] };
    }
    const serving = this.at('.penalty-serving');
    if (serving && !serving.hidden) return { key: 'serving', tone: 'alert', kicker: text(serving.querySelector('span')), text: text(serving.querySelector('strong')) };
    const steward = on('.steward-popup');
    if (steward) return { key: 'steward', tone: steward.classList.contains('penalty') ? 'alert' : 'plain', kicker: text(steward.querySelector('.sp-head')), text: text(steward.querySelector('.sp-detail')) };
    const strip = this.at('.rc-strip');
    if (strip && !strip.hidden) return { key: 'strip', kicker: text(strip.querySelector('span')), text: text(strip.querySelector('em')).split(' · ').filter((t) => !t.startsWith('Δ')).join(' · ') }; // the running time difference is too small to read and drive by
    if (this.notice) {
      if (performance.now() < this.notice.until) return { key: 'notice', text: this.notice.text };
      this.notice = null;
    }
    const tip = on('.tip-toast');
    if (tip && text(tip.querySelector('b')) && !text(tip.querySelector('b')).startsWith('Try another view')) return { key: 'tip', kicker: text(tip.querySelector('b')), text: text(tip.querySelector('small')).replace('Rear view button', 'mirror button') };
    const flash = withoutKeys(text(on('#hud-flash')));
    if (flash && !/^P\d+$/.test(flash)) return { key: 'flash', text: flash };
    const radio = on('.radio-toast');
    if (radio) return { key: 'radio', kicker: 'Engineer', text: text(radio.querySelector('span')?.lastChild) };
    return null;
  }

  private drawCard(m: Message | null): void {
    const key = m ? `${m.key}|${m.kicker ?? ''}|${m.text}|${m.choices?.map((c) => c.label).join() ?? ''}` : '';
    if (key === this.cardKey) return;
    // A countdown changes only its text: new buttons every second would swallow a tap.
    if (m?.key === 'rejoin' && this.cardKey.startsWith('rejoin|')) { this.cardKey = key; this.card.querySelector('.m-text')!.textContent = m.text; return; }
    this.cardKey = key;
    this.card.hidden = !m || !(m.text || m.kicker);
    if (!m) return;
    this.card.className = `m-card${m.tone === 'alert' ? ' alert' : ''}${m.choices ? ' ask' : ''}`;
    this.card.replaceChildren();
    if (m.kicker) { const k = el('m-kick'); k.textContent = m.kicker; this.card.append(k); }
    if (m.text) { const t = el('m-text'); t.textContent = m.text; this.card.append(t); }
    if (m.choices) {
      const row = el('m-choices');
      for (const c of m.choices) {
        const b = document.createElement('button');
        b.className = c.main ? 'm-go' : 'm-sec';
        b.textContent = c.label;
        b.onclick = () => { c.run(); this.cardKey = ' '; this.nextDraw = 0; };
        row.append(b);
      }
      this.card.append(row);
    }
  }

  private put(e: HTMLElement, text: string): void {
    if (this.cache.get(e) === text) return;
    this.cache.set(e, text);
    e.textContent = text;
  }

  /** Call every frame. Sets what automatic gas may do, and draws at most 15 times a second. */
  update(f: FrameState, dt: number, now: number): void {
    const r = f.race, p = r?.player, d = this.drive, v = f.sim.vehicle;
    if (this.race !== r) { this.race = r; this.answered = -1; this.isStuck = false; this.notice = null; }
    d.wait = r ? !r.started : f.mode === 'practice' && !d.touched && d.settings.steering !== 'tilt';
    d.speedCap = r && p && !p.inPit && !p.finished ? r.control.speedLimit(p) : Infinity;
    this.hud.hidden = this.speed.hidden = !f.driving;
    if (!f.driving) { if (!this.card.hidden) { this.card.hidden = true; this.cardKey = ''; } return; }
    const teaching = this.teach(f, dt);
    const selfDriven = !!r && !!p && (r.autoPiloted(p) || !!p.stint?.guiding);
    // Gas is held (or automatic) and the car is not moving. Pressing the brake is already doing something about it.
    const shouldMove = !d.wait && !selfDriven && !d.keys.brake && (d.settings.autoGas || d.keys.throttle) && !(p && (p.finished || p.retired));
    // The rejoin countdown says the same thing: no second question during or right after it.
    if (f.rejoin !== null) this.isStuck = false;
    this.isStuck = this.stuck.update(dt, v.speed, shouldMove && f.rejoin === null) || (this.isStuck && v.speed < 6 && !selfDriven);
    if (now < this.nextDraw) return;
    this.nextDraw = now + 66;
    if (r && p) {
      this.put(this.pos, `P${p.position}`);
      this.put(this.sub, `Lap ${r.lapOf(p)} / ${r.config.laps}`);
    } else {
      const t = f.sim.timing;
      this.put(this.pos, f.mode === 'qualifying' ? f.qualiLap : t.timing ? formatLap(t.currentLapTime).slice(0, -2) : 'Practice');
      this.put(this.sub, Number.isFinite(t.bestLap) ? `Best ${formatLap(t.bestLap)}` : t.timing ? 'First timed lap' : 'Out lap');
    }
    this.put(this.num, String(Math.round(Math.abs(v.vx) * 3.6)));
    this.put(this.gear, v.gear === 0 ? 'N' : v.gear < 0 ? 'R' : String(v.gear));
    const shift = v.p.gearbox.autoUpshiftRpm;
    const lit = Math.round(((v.rpm - (shift - 2500)) / 2500) * this.lights.length);
    this.lights.forEach((l, i) => l.classList.toggle('on', i < lit));
    this.drawCard(this.message(teaching, f));
  }
}
