import { teamMark } from './nameTags';
import { playEnter } from './enter';
import { CRAZYGAMES } from '../platform/crazygames';
import { constructorStandings } from '../sim/race/championship';
import { practiceBest } from './practiceBest';
import { medalFor, medalTarget, nextMedal } from './medals';
import type { ClassifiedResult, Race, RaceCar } from '../sim/race/race';
import { PENALTY_MODES, PENALTY_MODE_LABEL, PENALTY_MODE_NOTE } from '../sim/race/stewards';
import { DIFFICULTIES, TEAMS, AI_DRIVERS, teamNameOf, type Difficulty } from '../sim/race/roster';
import { GRID_MODES, LAP_CHOICES, OPPONENT_CHOICES, sanitizeWeekend, type GridMode, type QualiResult, type WeekendSettings } from '../sim/race/weekend';
import { formatLap } from './hud';
import { CLASSIC_TRACKS, RACE_TRACKS, SELECTABLE_TRACKS, trackName, type TrackId } from '../sim/factory';
import { MAX_ROUNDS, MIN_ROUNDS, currentTrack, isComplete, standings, type Championship } from '../sim/race/championship';
import type { PendingStart } from './trackChoice';
import { TRACK_META, trackLengthKm, trackMapSvg } from './trackMeta';
import { WorldTour, doorHtml, isTourCity, type TourCity } from './worldTour';

/**
 * Race-weekend screens and HUD: main menu, qualifying panel and results, race tower, start lights,
 * race results. DOM only; reads the Race, never writes to it.
 */
const KEY = 'apexgp.weekend';
/** Career or championship, whichever was played last: it gets the menu's big card. */
const LAST_KEY = 'apexgp.lastMode';
export const remember = (mode: 'career' | 'championship') => { try { localStorage.setItem(LAST_KEY, mode); } catch { /* ignore */ } };
/** What the menu needs to know about a saved career. */
export interface CareerInfo { season: number; stage: string; round?: number; next: TrackId | null }
export function loadWeekend(): WeekendSettings {
  try { return sanitizeWeekend(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return sanitizeWeekend(null); }
}
export function saveWeekend(w: WeekendSettings): void {
  try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* ignore */ }
}

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const teamColour = (c: RaceCar) => TEAMS[c.driver.team].base;
const teamAccent = (c: RaceCar) => TEAMS[c.driver.team].accent;

export function formatGap(g: number): string {
  if (!Number.isFinite(g)) return '';
  if (g >= 60) { const m = Math.floor(g / 60); return `+${m}:${(g - m * 60).toFixed(3).padStart(6, '0')}`; }
  return `+${g.toFixed(3)}`;
}

export const GRID_LABEL: Record<GridMode, string> = { qualifying: 'Qualifying', back: 'Back of grid', random: 'Random', pole: 'Pole' };
const PENALTY_LABEL = PENALTY_MODE_LABEL;
export const DIFF_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };
/** Track name without the generic suffix, for buttons ("Brianza Park", "Silver Airfield"). */
export const shortTrackName = (id: TrackId): string => trackName(id).replace(/\s+(Grand Prix |International )?Circuit$/i, '');

/** 'mode' is the Formula home, 'tour' the World Tour home, 'track' the circuit and race settings screen. */
export type MenuScreen = 'mode' | 'track' | 'tour';
/** The home screen used last: the menu opens on it again after a race. */
const WORLD_KEY = 'apexgp.world';

/** Main menu: 3-step launch screen -> mode selection -> track & weekend setup. */
/** Career ships in the next version: its card stays on the menu, marked and not clickable, until this is true. */
export const CAREER_OPEN: boolean = true;

/** The formation lap ships later: the menu row shows "Coming soon" and every race starts from the grid. */
export const FORMATION_OPEN: boolean = false;

/** Portal players see only what works: unfinished modes are hidden there instead of shown as "Coming soon". */
const SHOW_SOON = !CRAZYGAMES;

/** What the career's card says. */
export function careerCard(career: CareerInfo): { kicker: string; title: string; text: string } {
  const racing = career.next !== null;
  return {
    kicker: career.stage === 'f1' ? `Career · season ${career.season}${racing && career.round !== undefined ? `, round ${career.round + 1}` : ''}` : 'Career',
    title: career.next ? shortTrackName(career.next) : career.stage === 'offer' ? 'Team offers' : 'Your academy',
    text: career.stage === 'junior' ? 'Junior series' : racing ? 'Race weekend is next' : career.stage === 'offer' ? 'Teams are waiting for your answer' : 'Choose where you start',
  };
}

export class MainMenu {
  readonly el = h('div', 'overlay menu mainmenu');
  settings: WeekendSettings;
  visible = false;
  screen: MenuScreen = 'mode';
  pendingMode: PendingStart = 'grandprix';
  selectedTrack: TrackId;
  /** Circuits picked for a new championship, in race order. */
  calendar: TrackId[] = [...CLASSIC_TRACKS];
  /** Championship in progress (shown with Continue / Abandon); set by the game. */
  championship: Championship | null = null;
  onGrandPrix: (w: WeekendSettings) => void = () => {};
  onPractice: () => void = () => {};
  /** Another circuit was picked (the game reloads on it and optionally starts right away). */
  onTrack: (id: TrackId, then?: PendingStart) => void = () => {};
  onNewChampionship: (w: WeekendSettings, calendar: readonly TrackId[]) => void = () => {};
  onContinueChampionship: () => void = () => {};
  onAbandonChampionship: () => void = () => {};
  onCareer: () => void = () => {};
  onCredits: () => void = () => {};
  onQuickRace: (w: WeekendSettings) => void = () => {};
  careerInfo: () => CareerInfo | null = () => null;
  soundOn: () => boolean = () => true;
  onSound: () => void = () => {};
  /** World Tour asked for a race or a free drive in this city. */
  onTourStart: (id: TrackId, what: 'quick' | 'practice') => void = () => {};
  protected readonly tour: WorldTour;
  /** Where Back leads from the circuit screen. */
  protected home: 'mode' | 'tour' = 'mode';
  protected settingsOpen = false;
  /** Set when phone pairing is available (hosted build): shows the Phone controller button. */
  onPhone: (() => void) | null = null;

  constructor(readonly track: TrackId) {
    this.settings = loadWeekend();
    this.selectedTrack = track;
    this.tour = new WorldTour(isTourCity(track) ? track : 'mumbai');
    this.tour.soundOn = () => this.soundOn();
    this.tour.onSound = () => this.onSound();
    this.tour.onFormula = () => this.go('mode');
    this.tour.onRace = (id) => this.startTour(id, 'quick');
    this.tour.onDrive = (id) => this.startTour(id, 'practice');
    this.tour.onSettings = (id) => { this.selectedTrack = id; this.pendingMode = 'grandprix'; this.go('track'); };
    try { if (localStorage.getItem(WORLD_KEY) === 'tour') this.screen = this.home = 'tour'; } catch { /* storage unavailable */ }
    document.body.appendChild(this.el);
    this.render();
    window.addEventListener('keydown', (e) => {
      if (!this.visible) return;
      // A dialog or the loading screen in front takes the key.
      if (document.getElementById('boot') || document.querySelector('dialog[open], #phone-panel[open]')) return;
      // Typing in a form field (e.g. the phone pairing panel) must not trigger menu shortcuts.
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
      if (e.code === 'Enter') {
        // A focused menu button presses itself; otherwise Enter presses the screen's main button.
        const onButton = e.target instanceof HTMLButtonElement && this.el.contains(e.target);
        if (onButton && (this.screen !== 'track' || this.settingsOpen) && !e.repeat) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        if (this.settingsOpen) this.closeSettings();
        else if (this.screen === 'track') this.launchSelected();
        else if (this.screen === 'tour') this.startTour(this.tour.city, 'quick');
        else this.runHero();
      } else if (this.screen === 'tour' && (e.code === 'ArrowRight' || e.code === 'ArrowLeft')) {
        e.preventDefault();
        this.tour.step(e.code === 'ArrowRight' ? 1 : -1);
      } else if (e.code === 'Escape' && this.screen !== 'mode') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (this.settingsOpen) this.closeSettings(); else this.go(this.screen === 'tour' ? 'mode' : this.home);
      }
    }, true);
  }

  /** World Tour is the home the player came from. */
  get onTour(): boolean { return this.home === 'tour'; }

  /** Open World Tour at a city. */
  openTour(id: TourCity): void { this.tour.stop(); this.tour.city = id; this.go('tour'); }

  /** Jump straight to a mode's setup screen (used by the race result's "Start a championship"). */
  openSetup(mode: PendingStart): void {
    this.pendingMode = mode;
    this.go('track');
  }

  protected go(screen: MenuScreen, door: Element | null = null): void {
    this.screen = screen;
    this.settingsOpen = false;
    if (screen !== 'track') {
      this.home = screen;
      try { localStorage.setItem(WORLD_KEY, screen === 'tour' ? 'tour' : 'formula'); } catch { /* storage unavailable */ }
    }
    this.render(door);
    playEnter(this.el);
  }

  protected startTour(id: TourCity, what: 'quick' | 'practice'): void {
    saveWeekend(this.settings);
    this.selectedTrack = id;
    this.onTourStart(id, what);
  }

  protected launchSelected(): void {
    saveWeekend(this.settings);
    if (this.pendingMode === 'championship') {
      if (this.calendar.length < MIN_ROUNDS || this.calendar.length > MAX_ROUNDS) return;
      if (this.championship && !isComplete(this.championship) && !confirm('Start a new championship? The one in progress will be lost.')) return;
      remember('championship');
      this.onNewChampionship(this.settings, this.calendar);
      return;
    }
    if (this.selectedTrack !== this.track) {
      this.onTrack(this.selectedTrack, this.pendingMode);
      return;
    }
    if (this.pendingMode === 'practice') this.onPractice();
    else this.onGrandPrix(this.settings);
  }

  protected render(door: Element | null = null): void {
    if (this.screen === 'tour') { this.renderTour(door); return; }
    this.tour.stop();
    if (this.screen === 'mode') { this.renderMode(); return; }
    this.renderTrack();
  }

  /** World Tour keeps its own element between visits. Through a doorway, the Formula menu stays behind until it is open. */
  private renderTour(door: Element | null): void {
    this.tour.onPhone = this.onPhone;
    if (this.tour.el.parentElement === this.el) { this.tour.drawNav(); if (this.visible) void this.tour.start(); return; }
    if (!door) { this.el.replaceChildren(this.tour.el); if (this.visible) void this.tour.start(); return; }
    this.el.append(this.tour.el);
    void this.tour.start(door).then(() => { if (this.screen === 'tour') this.el.replaceChildren(this.tour.el); });
  }

  /** The big card: carry on with whatever is in progress (career or championship), else a quick race. */
  private hero(): { kind: 'quick' | 'championship' | 'career'; kicker: string; title: string; text: string; go: string } {
    const champ = this.championship && !isComplete(this.championship) ? this.championship : null;
    const career = CAREER_OPEN ? this.careerInfo() : null;
    let last: string | null = null;
    try { last = localStorage.getItem(LAST_KEY); } catch { /* storage unavailable */ }
    if (career && (!champ || last === 'career')) return { kind: 'career', ...careerCard(career), go: 'Continue ⏎' };
    if (champ) {
      const me = standings(champ).findIndex((s) => s.code === 'YOU');
      return {
        kind: 'championship',
        kicker: `Championship · round ${champ.round + 1} of ${champ.calendar.length}`,
        title: shortTrackName(currentTrack(champ) as TrackId),
        text: champ.round === 0 ? `${champ.settings.laps} laps` : `You are P${me + 1} on ${standings(champ)[me]?.points ?? 0} points`,
        go: 'Continue ⏎',
      };
    }
    const w = this.settings;
    return { kind: 'quick', kicker: 'Quick race', title: shortTrackName(this.track), text: `${w.laps} laps · ${w.opponents} rivals · ${DIFF_LABEL[w.difficulty]}`, go: 'Race ⏎' };
  }

  protected runHero(): void {
    const { kind } = this.hero();
    if (kind === 'career') this.openCareer();
    else if (kind === 'championship') { remember('championship'); this.onContinueChampionship(); }
    else this.onQuickRace(this.settings);
  }

  protected openCareer(): void {
    remember('career');
    this.onCareer();
  }

  protected renderMode(): void {
    const hero = this.hero();
    const c = this.championship;
    const tile = (attr: string, name: string, text: string) => `<button class="sm-panel mn-tile" ${attr}><b>${name}</b><span>${text}</span></button>`;
    this.el.innerHTML = `
      <div class="sm mn">
        <div class="mn-art" aria-hidden="true"><i></i><i></i><b></b></div>
        <div class="sm-head">
          <span class="rf-signature">RUSHFORM</span>
          <div class="mn-links">
            ${this.onPhone ? '<button data-act="phone">Phone controller</button>' : ''}
            <button data-act="sound" aria-pressed="${this.soundOn()}">${this.soundOn() ? 'Sound on' : 'Sound off'}</button>
            <button data-act="credits">Credits</button>
          </div>
        </div>
        <div class="mn-body">
          <div class="mn-row">
            <div class="sm-panel mn-hero">
              <span class="sm-kicker">${hero.kicker}</span>
              <h1>${esc(hero.title)}</h1>
              <p>${hero.text}</p>
              <button class="sm-go" data-act="hero">${hero.go}</button>
            </div>
            <button class="mn-tour" data-act="tour">${doorHtml(this.tour.city)}World Tour</button>
          </div>
          <div class="mn-tiles">
            ${tile('data-mode="grandprix"', 'Grand Prix', 'Qualify, then race')}
            ${tile('data-mode="championship"', 'Championship', c ? isComplete(c) ? 'See your season results' : `Round ${c.round + 1} of ${c.calendar.length} in progress` : `A season of ${MIN_ROUNDS}–${MAX_ROUNDS} rounds`)}
            ${CAREER_OPEN || SHOW_SOON ? tile(`data-act="career" ${CAREER_OPEN ? '' : 'disabled'}`, 'Career', CAREER_OPEN ? 'Academy to champion' : 'Coming soon') : ''}
            ${tile('data-mode="practice"', 'Practice', 'Learn a circuit')}
          </div>
        </div>
      </div>`;
    this.el.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => b.addEventListener('click', () => {
      this.pendingMode = b.dataset.mode as PendingStart;
      this.go('track');
    }));
    // The picture behind changes with the mode being pointed at.
    const root = this.el.querySelector<HTMLElement>('.mn')!;
    this.el.querySelectorAll<HTMLButtonElement>('.mn-tile').forEach((b) => {
      const look = () => { root.dataset.look = b.dataset.mode ?? b.dataset.act ?? ''; };
      b.addEventListener('pointerenter', look);
      b.addEventListener('focus', look);
    });
    this.on('hero', () => this.runHero());
    this.on('tour', () => this.go('tour', this.el.querySelector('.mn-tour .wt-hole')));
    this.on('credits', () => this.onCredits());
    this.on('phone', () => this.onPhone?.());
    this.on('career', () => this.openCareer());
    this.on('sound', () => { this.onSound(); this.render(); });
  }

  protected on(act: string, fn: () => void): void {
    this.el.querySelector(`[data-act="${act}"]`)?.addEventListener('click', fn);
  }

  protected renderTrack(): void {
    const w = this.settings;
    const id = this.selectedTrack, meta = TRACK_META[id];
    const practice = this.pendingMode === 'practice', champ = this.pendingMode === 'championship', rounds = this.calendar.length;
    const best = practiceBest(id), target = nextMedal(id, best);
    const modeTitle = practice ? 'Practice' : champ ? 'Championship' : 'Grand Prix';
    const startLabel = practice ? 'Start Practice ⏎' : champ ? rounds >= MIN_ROUNDS ? `Start Championship (${rounds} rounds) ⏎` : `Choose at least ${MIN_ROUNDS} circuits` : 'Start Grand Prix ⏎';
    const seg = <T extends string | number>(key: keyof WeekendSettings, opts: readonly T[], label: (v: T) => string) =>
      `<div class="seg" data-key="${key}">${opts.map((o) => `<button data-v="${o}" class="${String(w[key]) === String(o) ? 'on' : ''}">${label(o)}</button>`).join('')}</div>`;
    const row = (label: string, note: string, control: string) => `<div class="menu-row"><div class="menu-label">${label}${note ? `<small>${note}</small>` : ''}</div>${control}</div>`;
    const penalties = w.penalties === 'off' ? PENALTY_LABEL[w.penalties] : `${PENALTY_LABEL[w.penalties]} penalties`;
    const summary = `${w.laps} laps · ${w.opponents} rivals · ${DIFF_LABEL[w.difficulty]} · ${GRID_LABEL[w.grid]} · ${penalties}`;

    // Every choice redraws the screen: keep the circuit strip where the player scrolled it.
    const scrolled = this.el.querySelector('.ct-cards')?.scrollLeft;

    this.el.innerHTML = `
      <div class="sm ct">
        <div class="sm-head">
          <button class="mm-back" data-act="back">← Back</button>
          ${this.onPhone ? '<button class="ct-phone" data-act="phone">Phone controller</button>' : ''}
          <span class="rf-signature">RUSHFORM</span>
        </div>
        <div class="ct-title"><span class="sm-kicker">${modeTitle}</span><h2>${champ ? 'Choose circuits' : 'Select circuit'}</h2></div>
        ${champ ? this.championshipPanel() : ''}
        <div class="ct-stage">
          <div class="ct-info">
            <span class="sm-kicker">${esc(meta.country)}</span>
            <h3>${esc(shortTrackName(id))}</h3>
            <p>${esc(meta.summary)}</p>
            <div class="ct-facts">
              <div><b>${trackLengthKm(id)}</b><span>km</span></div>
              <div><b>${meta.turns}</b><span>corners</span></div>
              <div><b>${meta.difficulty}</b><span>difficulty</span></div>
              <div><b>${Number.isFinite(best) ? formatLap(best) : '–'}</b><span>your best</span></div>
              <div class="ct-medal ${target ?? 'gold'}"><b>${formatLap(medalTarget(id, target ?? 'gold'))}</b><span>${target ? `${target} target` : 'gold won'}</span></div>
            </div>
          </div>
          <div class="ct-map">${trackMapSvg(id)}</div>
        </div>
        <div class="ct-strip">
          <button class="ct-arrow" data-scroll="-1" aria-label="Previous circuits">‹</button>
          <div class="ct-cards">
            ${SELECTABLE_TRACKS.map((t) => {
              const round = champ ? this.calendar.indexOf(t) + 1 : 0;
              const picked = champ ? round > 0 : t === id;
              const lap = practiceBest(t), medal = medalFor(t, lap);
              return `<button data-v="${t}" class="sm-panel ct-card ${picked ? 'on' : ''}" aria-pressed="${picked}">
                <i>${trackMapSvg(t)}</i><b>${esc(shortTrackName(t))}</b><span>${round ? `<em>Round ${round}</em>` : TRACK_META[t].difficulty}${medal ? `<u class="medal ${medal}" title="${medal} medal"></u>` : ''}${Number.isFinite(lap) ? ` · ${formatLap(lap)}` : ''}</span></button>`;
            }).join('')}
          </div>
          <button class="ct-arrow" data-scroll="1" aria-label="More circuits">›</button>
        </div>
        <div class="ct-foot">
          ${practice ? '' : `<button class="sm-panel ct-setup" data-act="settings" aria-expanded="${this.settingsOpen}"><b>Race settings</b><span>${summary}</span></button>`}
          ${champ ? `<div class="ct-rounds"><span>Rounds</span><div class="seg"><button data-rounds="-1" aria-label="One round fewer">−</button><button class="on" tabindex="-1">${rounds}</button><button data-rounds="1" aria-label="One round more">+</button><button data-rounds="0">Clear</button></div></div>` : ''}
          <button data-act="start" class="sm-go" ${champ && rounds < MIN_ROUNDS ? 'disabled' : ''}>${startLabel}</button>
        </div>
      </div>
      ${practice || !this.settingsOpen ? '' : `
      <div class="ct-shade" data-act="done"></div>
      <div class="ct-drawer" role="dialog" aria-label="Race settings">
        <h2>Race settings</h2>
        ${row('Race distance', '', seg('laps', LAP_CHOICES, (v) => `${v} laps`))}
        ${row('Opponents', 'All AI cars drive the same car physics as you.', seg('opponents', OPPONENT_CHOICES, (v) => String(v)))}
        ${row('AI difficulty', 'Pace and consistency only; never their car.', seg('difficulty', DIFFICULTIES, (v) => DIFF_LABEL[v]))}
        ${row('Starting grid', '', seg('grid', GRID_MODES, (v) => GRID_LABEL[v]))}
        ${row('Penalties', PENALTY_MODE_NOTE[w.penalties], seg('penalties', PENALTY_MODES, (v) => PENALTY_LABEL[v]))}
        ${!(FORMATION_OPEN || SHOW_SOON) ? '' : row('Formation lap', 'One slow lap before the start. Press Enter during it to skip.', FORMATION_OPEN ? seg('formation', ['true', 'false'], (v) => (v === 'true' ? 'On' : 'Off')) : '<span class="soon">Coming soon</span>')}
        <button class="sm-go" data-act="done">Done ⏎</button>
      </div>`}`;

    const strip = this.el.querySelector<HTMLElement>('.ct-cards')!;
    if (scrolled !== undefined) strip.scrollLeft = scrolled;
    else {
      // First time on this screen: bring the chosen circuit into view.
      const on = strip.querySelector<HTMLElement>('.ct-card.on');
      if (on) strip.scrollLeft = on.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - on.offsetWidth) / 2;
    }

    this.on('back', () => this.go(this.home));
    this.on('settings', () => { this.settingsOpen = true; this.render(); this.el.querySelector<HTMLButtonElement>('.ct-drawer .sm-go')?.focus({ preventScroll: true }); });
    this.el.querySelectorAll('[data-act="done"]').forEach((b) => b.addEventListener('click', () => this.closeSettings()));
    this.el.querySelectorAll<HTMLButtonElement>('[data-scroll]').forEach((b) => b.addEventListener('click', () => {
      strip.scrollBy({ left: Number(b.dataset.scroll) * strip.clientWidth, behavior: 'smooth' });
    }));
    this.el.querySelectorAll<HTMLButtonElement>('.ct-card').forEach((b) => b.addEventListener('click', () => {
      this.selectedTrack = b.dataset.v as TrackId;
      if (champ) {
        const at = this.calendar.indexOf(this.selectedTrack);
        if (at >= 0) this.calendar.splice(at, 1); else if (this.calendar.length < MAX_ROUNDS) this.calendar.push(this.selectedTrack);
      }
      this.render();
    }));
    this.el.querySelectorAll<HTMLButtonElement>('[data-rounds]').forEach((b) => b.addEventListener('click', () => {
      const step = Number(b.dataset.rounds);
      if (step === 0) this.calendar = [];
      else if (step < 0) { if (this.calendar.length > MIN_ROUNDS) this.calendar.pop(); }
      else {
        const free = RACE_TRACKS.find((t) => !this.calendar.includes(t));
        if (free && this.calendar.length < MAX_ROUNDS) this.calendar.push(free);
      }
      this.render();
    }));
    this.el.querySelectorAll<HTMLElement>('.seg[data-key]').forEach((sg) => {
      const key = sg.dataset.key as keyof WeekendSettings;
      sg.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', () => {
        const raw = b.dataset.v as string;
        const val = typeof w[key] === 'number' ? Number(raw) : key === 'formation' ? raw === 'true' : raw;
        (this.settings as unknown as Record<string, unknown>)[key] = val;
        this.settings = sanitizeWeekend(this.settings);
        saveWeekend(this.settings);
        this.render();
      }));
    });
    this.on('start', () => this.launchSelected());
    this.on('phone', () => this.onPhone?.());
    this.on('champ-continue', () => { remember('championship'); this.onContinueChampionship(); });
    this.on('champ-abandon', () => { if (confirm('Abandon the championship in progress?')) this.onAbandonChampionship(); });
  }

  private closeSettings(): void {
    this.settingsOpen = false;
    this.render();
    this.el.querySelector<HTMLButtonElement>('[data-act="settings"]')?.focus({ preventScroll: true });
  }

  private championshipPanel(): string {
    const c = this.championship;
    if (!c) return '';
    if (isComplete(c)) return '<div class="mm-champ"><b>Completed championship</b><button data-act="champ-continue">Season results</button></div>';
    const next = currentTrack(c) as TrackId;
    const me = standings(c).findIndex((s) => s.code === 'YOU');
    const where = c.round === 0 ? 'not started' : `you are P${me + 1} on ${standings(c)[me]?.points ?? 0} pts`;
    return `<div class="mm-champ"><div><b>CHAMPIONSHIP · ROUND ${c.round + 1} OF ${c.calendar.length}</b><small>Next: ${esc(TRACK_META[next].country)} (${esc(TRACK_META[next].circuit)}) · ${where} · ${c.settings.laps} laps</small></div>
      <div><button data-act="champ-abandon">Abandon</button> <button data-act="champ-continue" class="primary">Continue</button></div></div>`;
  }

  /** Re-render (after the championship changed). */
  refresh(): void { this.render(); }

  setScreen(screen: MenuScreen): void { this.screen = screen; this.settingsOpen = false; this.render(); }

  setVisible(v: boolean): void {
    if (v && !this.visible) {
      // A session may have moved the career or championship on.
      this.settingsOpen = false;
      this.render();
      playEnter(this.el);
    }
    this.visible = v; this.el.classList.toggle('show', v);
    if (this.screen === 'tour') { if (v) void this.tour.start(); else this.tour.stop(); }
  }
}

/** Generic modal with a title, HTML body and buttons. */
export class Modal {
  readonly el = h('div', 'overlay menu results');
  visible = false;
  private actions: { label: string; key?: string; fn: () => void }[] = [];
  constructor() {
    document.body.appendChild(this.el);
    window.addEventListener('keydown', (e) => {
      if (!this.visible) return;
      const a = this.actions.find((x) => x.key === e.code);
      if (a) { e.preventDefault(); e.stopImmediatePropagation(); a.fn(); }
    }, true);
  }
  /** `phone`: the phone's result screen, with this picture (CSS background-image) behind it. */
  show(title: string, body: string, actions: { label: string; key?: string; fn: () => void }[], phone?: string): void {
    this.actions = actions;
    this.el.classList.toggle('pr-screen', phone !== undefined);
    this.el.style.backgroundImage = phone ?? '';
    const touch = document.body.classList.contains('mobile-drive'); // a phone has no Enter key to point at
    this.el.innerHTML = `<h2>${title}</h2><div class="res-body">${body}</div><div class="menu-foot">${actions.map((a, i) => `<button data-i="${i}" class="${i === actions.length - 1 ? 'primary' : ''}">${touch ? a.label.replace(' ⏎', '') : a.label}</button>`).join(' ')}</div>`;
    this.el.querySelectorAll<HTMLButtonElement>('button[data-i]').forEach((b) => b.addEventListener('click', () => this.actions[Number(b.dataset.i)].fn()));
    if (!this.visible) playEnter(this.el);
    this.visible = true;
    this.el.classList.add('show');
  }
  /** Replace only the body (live-updating results). */
  setBody(body: string): void {
    const b = this.el.querySelector('.res-body'), at = b?.querySelector('.pr-list')?.scrollTop;
    if (!b) return;
    b.innerHTML = body;
    if (at) b.querySelector('.pr-list')!.scrollTop = at;
  }
  hide(): void { this.visible = false; this.el.classList.remove('show'); }
}

export function qualiTable(q: QualiResult[]): string {
  const pole = q[0]?.time;
  return `<table class="res"><tr><th>POS</th><th>DRIVER</th><th>TEAM</th><th>TIME</th><th>GAP</th></tr>${q.map((r, i) => `
    <tr class="${r.entry === 0 ? 'me' : ''}"><td>${i + 1}</td><td><i class="tc" style="background:${TEAMS[r.driver.team].base};border-color:${TEAMS[r.driver.team].accent}"></i>${esc(r.driver.name)}</td><td>${teamNameOf(r.driver)}</td>
    <td>${Number.isFinite(r.time) ? formatLap(r.time) : 'NO TIME'}</td><td>${i > 0 && Number.isFinite(r.time) ? formatGap(r.time - pole) : ''}</td></tr>`).join('')}</table>`;
}

export function raceTable(rows: ClassifiedResult[], laps: number): string {
  return `<table class="res"><tr><th>POS</th><th>DRIVER</th><th>TEAM</th><th>TIME / GAP</th><th>BEST LAP</th>${rows[0]?.car.stint ? '<th>STOPS</th><th>PEN</th>' : ''}<th>PTS</th></tr>${rows.map((r) => {
    const c = r.car;
    let t: string;
    if (c.retired) t = 'DNF';
    else if (!r.finished) t = r.lapsBehind > 0 ? `+${r.lapsBehind} LAP${r.lapsBehind > 1 ? 'S' : ''} · running` : 'running';
    else if (r.position === 1) t = formatLap(r.time);
    else if (r.laps < laps) t = `+${laps - r.laps} LAP${laps - r.laps > 1 ? 'S' : ''}`;
    else t = formatGap(r.gap);
    return `<tr class="${c.isPlayer ? 'me' : ''}"><td>${r.position}</td><td><i class="tc" style="background:${teamColour(c)};border-color:${teamAccent(c)}"></i>${esc(c.driver.name)}</td><td>${teamNameOf(c.driver)}</td><td>${t}</td>
      <td class="${r.fastest ? 'fl' : ''}">${formatLap(r.bestLap)}</td>${c.stint ? `<td>${c.stint.stops}</td><td title="${esc(c.penalties.join(', '))}">${c.timePenalty ? '+' + c.timePenalty + 's' : '–'}</td>` : ''}<td>${r.finished || r.position <= 10 ? r.points || '' : ''}</td></tr>`;
  }).join('')}</table>`;
}

const surname = (name: string) => name.split(' ').slice(-1)[0];

const TYRE_COLOUR = { soft: '#ff4b40', medium: '#f5c518', hard: '#f2f2f2', intermediate: '#39c46a', wet: '#3f8ff0' } as const;

/** In-race HUD: timing tower, lap/position header and start lights. */
export class RaceHud {
  private readonly tower = h('div', 'tower');
  private readonly timing = h('div', 'timing2');
  private readonly safety = h('div', 'sc-card');
  private safetyLeft = 0;
  private flagSeen = 'green';
  private timingMarkup = '';
  private readonly header = h('div', 'race-head');
  private readonly lights = h('div', 'start-lights', '<i></i><i></i><i></i><i></i><i></i>');
  private readonly qpanel = h('div', 'quali-panel');
  private lastTower = 0;
  private headerKey = '';
  private towerMarkup = '';
  private lit = -1;
  private readonly banner = h('div', 'lap-banner');
  private bestShown = Infinity;
  private bannerLeft = 0;
  private bannerRace: Race | null = null;

  constructor() {
    this.banner.hidden = true;
    this.safety.hidden = true;
    document.body.append(this.tower, this.header, this.lights, this.qpanel, this.banner, this.timing, this.safety);
  }

  hideAll(): void {
    for (const e of [this.tower, this.header, this.lights, this.qpanel, this.timing]) e.classList.remove('show');
    this.banner.hidden = this.safety.hidden = true;
  }

  /** Qualifying panel (session state). */
  quali(lap: number, maxLaps: number, best: number, timing: boolean): void {
    this.qpanel.classList.add('show');
    this.qpanel.innerHTML = `<b>QUALIFYING</b><span>${timing ? `TIMED LAP ${Math.min(lap, maxLaps)} / ${maxLaps}` : 'OUT LAP'}</span><span>BEST ${formatLap(best)}</span><small>Enter: end session</small>`;
  }

  update(race: Race, dt: number): void {
    this.qpanel.classList.remove('show');
    this.tower.classList.add('show');
    this.header.classList.add('show');
    const p = race.player;
    const lap = race.lapOf(p);
    const key = [p.position, race.cars.length, lap, race.config.laps].join('/');
    if (this.headerKey !== key) {
      this.headerKey = key;
      this.header.innerHTML = `<span class="pos">P${p.position}<small>/${race.cars.length}</small></span><span class="lap">LAP ${race.lapOf(p)}<small>/${race.config.laps}</small></span>`;
    }
    // Lights.
    const showLights = race.phase === 'lights' || (race.phase === 'racing' && race.raceTime < 1.2);
    this.lights.classList.toggle('show', showLights);
    if (this.lit !== race.lightsLit) {
      this.lit = race.lightsLit;
      this.lights.querySelectorAll('i').forEach((e, i) => e.classList.toggle('on', i < this.lit));
    }
    this.drawTiming(race);
    this.drawSafety(race, dt);
    // A banner for each new fastest lap of this race.
    if (this.bannerRace !== race) { this.bannerRace = race; this.bestShown = Infinity; this.bannerLeft = 0; }
    const best = race.fastestLap();
    if (best && best.time < this.bestShown) {
      this.bestShown = best.time;
      this.bannerLeft = 4.5;
      this.lastTower = 0;
      this.banner.innerHTML = `<i>◷</i><span><b>FASTEST LAP</b>${esc(best.car.driver.name)} · ${formatLap(best.time)}</span>`;
    }
    this.bannerLeft = Math.max(0, this.bannerLeft - dt);
    this.banner.hidden = this.bannerLeft === 0;
    // Tower at ~8 Hz is plenty.
    this.lastTower -= dt;
    if (this.lastTower > 0) return;
    this.lastTower = 0.12;
    const fl = race.fastestLap();
    const rows = race.order.map((c, i) => {
      let gap: string;
      if (i === 0) gap = race.started ? `LAP ${race.lapOf(c)}` : race.phase === 'formation' ? 'FORMATION' : 'GRID';
      else if (!race.started) gap = '';
      else {
        const lb = race.lapsBehind(c);
        if (lb > 0) gap = `+${lb} LAP${lb > 1 ? 'S' : ''}`;
        else {
          const g = race.gapToLeader(c) - race.gapToLeader(race.order[i - 1]);
          gap = Number.isFinite(g) ? `+${Math.max(0, g).toFixed(1)}` : '';
        }
      }
      const owed = race.stewards.pending(c);
      const pen = (c.timePenalty ? `<b class="pen">+${c.timePenalty}s</b>` : '') + (owed ? `<b class="pen">${owed.kind === 'drivethrough' ? 'DT' : 'SG'}</b>` : '');
      const flag = c.inPit ? 'PIT' : c.finished ? '▚ ' + gap : i === 0 && race.started ? 'Leader' : gap;
      const compound = c.stint?.compound ?? 'soft';
      const team = TEAMS[c.driver.team];
      const mark = teamMark(c.driver.team);
      return `<div class="tr${c.isPlayer ? ' me' : ''}${fl?.car === c ? ' fl' : ''}"><span class="p">${i + 1}</span><i class="bar" style="background:${mark}"></i><i class="badge" style="background:${mark}">${team.name[0]}</i><span class="c">${esc(surname(c.driver.name))}</span><b class="ty" style="--tyre:${TYRE_COLOUR[compound]}" title="${compound}">${compound[0].toUpperCase()}</b><span class="g">${pen}${flag}</span></div>`;
    });
    // A six-car window that keeps the player in view.
    const first = Math.max(0, Math.min(race.order.indexOf(p) - 3, rows.length - 6));
    const markup = `<div class="th"><span class="logo">RUSH<b>FORM</b></span>RACE</div><div class="lapc">LAP <b>${lap}</b> / ${race.config.laps}</div>` + rows.slice(first, first + 6).join('');
    if (markup !== this.towerMarkup) {
      this.tower.innerHTML = markup;
      this.towerMarkup = markup;
    }
  }

  /** Position, running lap time, sector chips and best lap. */
  private drawTiming(race: Race): void {
    this.timing.classList.add('show');
    const p = race.player, tm = p.sim.timing;
    const invalid = tm.timing && tm.invalid;
    const sectors = [0, 1, 2].map((i) => {
      const t = tm.currentSectors[i];
      let cls = '';
      if (race.control.yellow[i]) cls = 'yellow';
      else if (Number.isFinite(t)) cls = race.cars.every((c) => !(c.sim.timing.bestSectors[i] < t)) ? 'p' : t <= tm.bestSectors[i] ? 'g' : 'done';
      return `<i class="${cls}">SECTOR ${i + 1}</i>`;
    }).join('');
    const time = tm.timing ? formatLap(tm.currentLapTime) : '-:--.---';
    const markup = `<div class="t2top"><div class="t2pos">P${p.position}<small>/${race.cars.length}</small></div><div class="t2time${invalid ? ' invalid' : ''}"><span>${invalid ? 'LAP INVALID' : 'LAP TIME'}</span><b>${time}</b></div></div><div class="t2sec">${sectors}</div><div class="t2best"><b>BEST</b>${formatLap(tm.bestLap)}</div>`;
    if (markup !== this.timingMarkup) {
      this.timing.innerHTML = markup;
      this.timingMarkup = markup;
    }
  }

  /** The yellow card over the position list when the safety car or virtual safety car is called. */
  private drawSafety(race: Race, dt: number): void {
    const flag = race.control.flag;
    if (this.flagSeen !== flag) {
      this.flagSeen = flag;
      this.safetyLeft = flag === 'safety' || flag === 'vsc' ? 8 : 0;
      if (this.safetyLeft) this.safety.innerHTML = `<div class="h">${flag === 'vsc' ? 'VIRTUAL SAFETY CAR' : 'SAFETY CAR'}</div><div class="y"><span><i>⚑⚑</i>RUSHFORM</span><b>INCIDENT</b></div>`;
    }
    this.safetyLeft = Math.max(0, this.safetyLeft - dt);
    this.safety.hidden = this.safetyLeft === 0;
    this.tower.classList.toggle('show', this.safety.hidden);
  }
}

/** Championship standings table (after `round` rounds). */
export function standingsTable(c: Championship, nameOf: (code: string) => { name: string; team: number }): string {
  const rows = standings(c);
  const teams = constructorStandings(c);
  const constructorTable = '<h3>Constructors</h3><table class="res"><tr><th>POS</th><th>CONSTRUCTOR</th><th>WINS</th><th>PTS</th></tr>' +
    teams.map((row,i)=>`<tr class="${row.team===0?'me':''}"><td>${i+1}</td><td>${TEAMS[row.team].name}</td><td>${row.places[0]??0}</td><td>${row.points}</td></tr>`).join('')+'</table>';
  let you=0, teammate=0;
  for (const round of c.results) {
    const a=round.order.indexOf('YOU'), b=round.order.indexOf(AI_DRIVERS.find((d) => d.team === 0)!.code);
    if (a<0 || b<0) continue;
    if(a<b) you++; else teammate++;
  }
  const duel = `<p>Race finishes ahead · You ${you} – ${teammate} Teodor Vance</p>`;
  return duel + constructorTable + `<h3>Drivers</h3><table class="res"><tr><th>POS</th><th>DRIVER</th><th>TEAM</th><th>WINS</th><th>PTS</th></tr>${rows.map((r, i) => {
    const d = nameOf(r.code), t = TEAMS[d.team];
    return `<tr class="${r.code === 'YOU' ? 'me' : ''}"><td>${i + 1}</td><td><i class="tc" style="background:${t.base};border-color:${t.accent}"></i>${esc(d.name)}</td><td>${t.name}</td><td>${r.wins || ''}</td><td>${r.points}</td></tr>`;
  }).join('')}</table>`;
}

/** Credits screen body. The full texts ship next to index.html (public/), so they work on any host. */
export function creditsHtml(): string {
  const names = RACE_TRACKS.map((id) => esc(trackName(id))).join(', ');
  const html = `<div class="credits">
    <p><b>Track layouts.</b> ${names} are based on the <a href="https://github.com/TUMFTM/racetrack-database" target="_blank" rel="noopener">TUMFTM racetrack-database</a>, Technical University of Munich, licensed under the GNU LGPL-3.0 (<a href="./LICENSE-LGPL-3.0.txt" target="_blank">licence text</a>). Modified: smoothed, resampled, re-originated, constant width, flat.</p>
    <p><b>Software.</b> <a href="https://threejs.org" target="_blank" rel="noopener">three.js</a>, MIT licence (<a href="./LICENSE-three.txt" target="_blank">licence</a>).</p>
    <p><b>World Tour lettering font.</b> Anek Latin by Ek Type, SIL Open Font License 1.1 (<a href="./LICENSE-anek.txt" target="_blank">licence</a>).</p>
    <p><b>Everything else</b> (car, liveries, textures, circuit dressing, sounds and code) is original work for this game. Sponsor names are invented.</p>
    <p>Team, driver and circuit names are altered versions of real motorsport names. This is an unofficial game, not affiliated with or endorsed by any racing series, team, driver or circuit.</p>
    <p><a href="./CREDITS.txt" target="_blank">Full credits</a></p></div>`;
  // Portals allow no outbound links: keep the wording, drop the anchors (the licence files ship in the build).
  return CRAZYGAMES ? html.replace(/<\/?a\b[^>]*>/g, '') : html;
}
