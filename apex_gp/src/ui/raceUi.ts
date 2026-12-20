import { teamMark } from './nameTags';
import { CRAZYGAMES } from '../platform/crazygames';
import { constructorStandings } from '../sim/race/championship';
import { practiceBest } from './practiceBest';
import type { ClassifiedResult, Race, RaceCar } from '../sim/race/race';
import { PENALTY_MODES, PENALTY_MODE_LABEL, PENALTY_MODE_NOTE } from '../sim/race/stewards';
import { DIFFICULTIES, TEAMS, type Difficulty } from '../sim/race/roster';
import { GRID_MODES, LAP_CHOICES, OPPONENT_CHOICES, sanitizeWeekend, type GridMode, type QualiResult, type WeekendSettings } from '../sim/race/weekend';
import { formatLap } from './hud';
import { CLASSIC_TRACKS, RACE_TRACKS, SELECTABLE_TRACKS, trackName, type TrackId } from '../sim/factory';
import { MAX_ROUNDS, MIN_ROUNDS, currentTrack, isComplete, standings, type Championship } from '../sim/race/championship';
import type { PendingStart } from './trackChoice';
import { TRACK_META, trackLengthKm, trackMapSvg } from './trackMeta';

/**
 * Race-weekend screens and HUD: main menu, qualifying panel and results, race tower, start lights,
 * race results. DOM only; reads the Race, never writes to it.
 */
const KEY = 'apexgp.weekend';
export function loadWeekend(): WeekendSettings {
  try { return sanitizeWeekend(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return sanitizeWeekend(null); }
}
function saveWeekend(w: WeekendSettings): void {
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

const GRID_LABEL: Record<GridMode, string> = { qualifying: 'Qualifying', back: 'Back of grid', random: 'Random', pole: 'Pole' };
const PENALTY_LABEL = PENALTY_MODE_LABEL;
const DIFF_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };
/** Track name without the generic suffix, for buttons ("Parco Reale", "Ashby Fields"). */
export const shortTrackName = (id: TrackId): string => trackName(id).replace(/\s+(Grand Prix |International )?Circuit$/i, '');

export type MenuScreen = 'launch' | 'mode' | 'track';

/** Main menu: 3-step launch screen -> mode selection -> track & weekend setup. */
/** Career ships in the next version: its card stays on the menu, marked and not clickable, until this is true. */
export const CAREER_OPEN: boolean = false;

/** The formation lap ships later: the menu row shows "Coming soon" and every race starts from the grid. */
export const FORMATION_OPEN: boolean = false;

/** Portal players see only what works: unfinished modes are hidden there instead of shown as "Coming soon". */
const SHOW_SOON = !CRAZYGAMES;

export class MainMenu {
  readonly el = h('div', 'overlay menu mainmenu');
  settings: WeekendSettings;
  visible = false;
  screen: MenuScreen = 'launch';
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
  /** Set when phone pairing is available (hosted build): shows the Phone controller button. */
  onPhone: (() => void) | null = null;

  constructor(readonly track: TrackId) {
    this.settings = loadWeekend();
    this.selectedTrack = track;
    document.body.appendChild(this.el);
    this.render();
    window.addEventListener('keydown', (e) => {
      if (!this.visible) return;
      // Typing in a form field (e.g. the phone pairing panel) must not trigger menu shortcuts.
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
      if (e.code === 'Enter') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (this.screen === 'launch') this.go('mode');
        else if (this.screen === 'track') this.launchSelected();
      } else if (e.code === 'Escape' && this.screen !== 'launch') {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.go(this.screen !== 'mode' ? 'mode' : 'launch');
      }
    }, true);
  }

  /** Jump straight to a mode's setup screen (used by the race result's "Start a championship"). */
  openSetup(mode: PendingStart): void {
    this.pendingMode = mode;
    this.go('track');
  }

  private go(screen: MenuScreen): void {
    this.screen = screen;
    this.render();
  }

  private launchSelected(): void {
    saveWeekend(this.settings);
    if (this.pendingMode === 'championship') {
      if (this.calendar.length < MIN_ROUNDS || this.calendar.length > MAX_ROUNDS) return;
      if (this.championship && !isComplete(this.championship) && !confirm('Start a new championship? The one in progress will be lost.')) return;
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

  private render(): void {
    if (this.screen === 'launch') { this.renderLaunch(); return; }
    if (this.screen === 'mode') { this.renderMode(); return; }
    this.renderTrack();
  }

  private renderLaunch(): void {
    this.el.innerHTML = `
      <div class="mm-launch">
        <header class="rf-masthead">
          <h1 class="rf-wordmark">RUSHFORM</h1>
          <p class="rf-motto">Find your own line.</p>
        </header>
        <div class="rf-studio" role="img" aria-label="Blue and lime open-wheel concept car"></div><div class="mm-launch-actions">
          <button data-act="enter" class="primary mm-enter">Enter Paddock ⏎</button>
          <div class="mm-launch-sub">
            ${this.onPhone ? '<button data-act="phone">Phone controller</button>' : ''}
            <button data-act="credits">Credits</button>
          </div>
        </div>
      </div>`;
    this.el.querySelector('[data-act="enter"]')?.addEventListener('click', () => this.go('mode'));
    this.el.querySelector('[data-act="phone"]')?.addEventListener('click', () => this.onPhone?.());
    this.el.querySelector('[data-act="credits"]')?.addEventListener('click', () => this.onCredits());
  }

  private renderMode(): void {
    this.el.innerHTML = `
      <div class="mm-head">
        <button class="mm-back" data-act="back">← Back</button>
        <span class="rf-series"><b>RUSHFORM FORMULA</b></span><span class="rf-signature">RUSHFORM</span></div><div class="rf-section"><h2>Select mode</h2>
      </div>
      ${this.championshipPanel()}
      <div class="mm-modes">
        <button class="mm-mode-card" data-mode="grandprix">
          <span class="mm-mode-tag">RACE WEEKEND</span>
          <strong>Grand Prix</strong>
          <small>Qualifying, grid start &amp; full race against up to 19 AI cars.</small>
        </button>
        <button class="mm-mode-card" data-mode="championship">
          <span class="mm-mode-tag">${MIN_ROUNDS}–${MAX_ROUNDS} ROUNDS</span>
          <strong>Championship</strong>
          <small>Your season: choose the number of rounds and the circuits.</small>
        </button>
        ${CAREER_OPEN || SHOW_SOON ? `<button class="mm-mode-card" data-act="career" ${CAREER_OPEN ? '' : 'disabled'}>
          <span class="mm-mode-tag">${CAREER_OPEN ? 'NEW' : 'COMING SOON'}</span>
          <strong>Career</strong>
          <small>Academy, junior series, team offers and seasons, saved in your browser.</small>
        </button>` : ''}
        <button class="mm-mode-card" data-mode="practice">
          <span class="mm-mode-tag">FREE DRIVE</span>
          <strong>Practice</strong>
          <small>Solo track session to learn braking points and lines.</small>
        </button>
      </div>
      <div class="menu-foot">
        <button data-act="credits">Credits</button>
        ${this.onPhone ? '<button data-act="phone">Phone controller</button>' : ''}
      </div>`;
    this.el.querySelector('[data-act="back"]')?.addEventListener('click', () => this.go('launch'));
    this.el.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => b.addEventListener('click', () => {
      this.pendingMode = b.dataset.mode as PendingStart;
      this.go('track');
    }));
    this.el.querySelector('[data-act="credits"]')?.addEventListener('click', () => this.onCredits());
    this.el.querySelector('[data-act="phone"]')?.addEventListener('click', () => this.onPhone?.());
    this.el.querySelector('[data-act="career"]')?.addEventListener('click', () => this.onCareer());
    this.el.querySelector('[data-act="champ-continue"]')?.addEventListener('click', () => this.onContinueChampionship());
    this.el.querySelector('[data-act="champ-abandon"]')?.addEventListener('click', () => {
      if (confirm('Abandon the championship in progress?')) this.onAbandonChampionship();
    });
  }

  private renderTrack(): void {
    const w = this.settings;
    const meta = TRACK_META[this.selectedTrack];
    const modeTitle = this.pendingMode === 'practice' ? 'PRACTICE' : this.pendingMode === 'championship' ? 'CHAMPIONSHIP' : 'GRAND PRIX';
    const startLabel = this.pendingMode === 'practice' ? 'Start Practice ⏎' : this.pendingMode === 'championship' ? this.calendar.length >= MIN_ROUNDS ? `Start Championship (${this.calendar.length} rounds) ⏎` : `Choose at least ${MIN_ROUNDS} circuits` : 'Start Grand Prix ⏎';
    const seg = <T extends string | number>(key: keyof WeekendSettings, opts: readonly T[], label: (v: T) => string) =>
      `<div class="seg" data-key="${key}">${opts.map((o) => `<button data-v="${o}" class="${String(w[key]) === String(o) ? 'on' : ''}">${label(o)}</button>`).join('')}</div>`;
    const champ = this.pendingMode === 'championship', rounds = this.calendar.length;
    const bars = [1, 2, 3].map((i) => `<i class="${i <= meta.diffLevel ? 'on' : ''}"></i>`).join('');

    // Every choice redraws the screen: keep the circuit list where the player scrolled it.
    const listTop = this.el.querySelector('.mm-track-list')?.scrollTop;

    this.el.innerHTML = `
      <div class="mm-head">
        <button class="mm-back" data-act="back">← Back</button>
        <span class="rf-signature">RUSHFORM</span></div><div class="rf-section"><span>${modeTitle}</span><h2>Select circuit</h2>
      </div>
      <div class="mm-track-layout">
        <div class="mm-track-list" data-track>
          ${SELECTABLE_TRACKS.map((id) => {
            const tm = TRACK_META[id];
            const round = champ ? this.calendar.indexOf(id) + 1 : 0;
            return `<button data-v="${id}" class="mm-track-card ${(champ ? round > 0 : id === this.selectedTrack) ? 'on' : ''}">
              <div><strong>${esc(shortTrackName(id))}</strong><small>${esc(tm.country)}</small></div>
              ${round ? `<em class="mm-round">Round ${round}</em>` : ''}
              <span class="mm-diff diff-${tm.difficulty.toLowerCase()}">${tm.difficulty}</span>
            </button>`;
          }).join('')}
        </div>
        <div class="mm-track-detail">
          <div class="mm-map-box">${trackMapSvg(this.selectedTrack)}</div>
          <div class="mm-detail-head">
            <div><h3>${esc(meta.country)}</h3><small>${esc(meta.circuit)}</small></div>
            <div class="mm-diff-meter"><span>Difficulty: <b>${meta.difficulty}</b></span><div class="mm-bars">${bars}</div></div>
          </div>
          <p class="mm-track-desc">${esc(meta.summary)}</p>
          <div class="mm-track-stats">
            <span><b>${trackLengthKm(this.selectedTrack)} km</b> length</span>
            <span><b>${meta.turns}</b> corners</span>
            <span>Flat layout</span>
            ${this.pendingMode === 'practice' ? `<span>Personal best <b>${formatLap(practiceBest(this.selectedTrack))}</b></span>` : ''}
          </div>
        </div>
      </div>
      ${this.pendingMode === 'practice' ? '' : `
      <div class="mm-settings">
        ${champ ? `<div class="menu-row"><div class="menu-label">Rounds<small>Click circuits to add or remove them; they race in the order picked.</small></div>
          <div class="seg"><button data-rounds="-1" aria-label="One round fewer">−</button><button class="on" tabindex="-1">${rounds}</button><button data-rounds="1" aria-label="One round more">+</button><button data-rounds="0">Clear</button></div></div>` : ''}
        <div class="menu-row"><div class="menu-label">Race distance</div>${seg('laps', LAP_CHOICES, (v) => `${v} laps`)}</div>
        <div class="menu-row"><div class="menu-label">Opponents<small>All AI cars drive the same car physics as you.</small></div>${seg('opponents', OPPONENT_CHOICES, (v) => String(v))}</div>
        <div class="menu-row"><div class="menu-label">AI difficulty<small>Pace and consistency only; never their car.</small></div>${seg('difficulty', DIFFICULTIES, (v) => DIFF_LABEL[v])}</div>
        <div class="menu-row"><div class="menu-label">Starting grid</div>${seg('grid', GRID_MODES, (v) => GRID_LABEL[v])}</div>
        <div class="menu-row"><div class="menu-label">Penalties<small>${PENALTY_MODE_NOTE[w.penalties]}</small></div>${seg('penalties', PENALTY_MODES, (v) => PENALTY_LABEL[v])}</div>
        ${FORMATION_OPEN || SHOW_SOON ? `<div class="menu-row"><div class="menu-label">Formation lap<small>One slow lap before the start. Press Enter during it to skip.</small></div>${FORMATION_OPEN ? seg('formation', ['true', 'false'], (v) => (v === 'true' ? 'On' : 'Off')) : '<span class="soon">Coming soon</span>'}</div>` : ''}
      </div>`}
      <div class="menu-foot">
        ${this.onPhone ? '<button data-act="phone">Phone controller</button> ' : ''}
        <button data-act="start" class="primary" ${champ && rounds < MIN_ROUNDS ? 'disabled' : ''}>${startLabel}</button>
      </div>`;

    const list = this.el.querySelector<HTMLElement>('.mm-track-list');
    if (list) {
      if (listTop !== undefined) list.scrollTop = listTop;
      else {
        // First time on this screen: bring the chosen circuit into view.
        const on = list.querySelector<HTMLElement>('.mm-track-card.on');
        if (on) list.scrollTop = on.getBoundingClientRect().top - list.getBoundingClientRect().top - (list.clientHeight - on.offsetHeight) / 2;
      }
    }

    this.el.querySelector('[data-act="back"]')?.addEventListener('click', () => this.go('mode'));
    this.el.querySelectorAll<HTMLButtonElement>('[data-track] button').forEach((b) => b.addEventListener('click', () => {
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
        const free = RACE_TRACKS.find((id) => !this.calendar.includes(id));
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
    this.el.querySelector('[data-act="start"]')?.addEventListener('click', () => this.launchSelected());
    this.el.querySelector('[data-act="phone"]')?.addEventListener('click', () => this.onPhone?.());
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

  setScreen(screen: MenuScreen): void { this.screen = screen; this.render(); }

  setVisible(v: boolean): void { this.visible = v; this.el.classList.toggle('show', v); }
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
  show(title: string, body: string, actions: { label: string; key?: string; fn: () => void }[]): void {
    this.actions = actions;
    this.el.innerHTML = `<h2>${title}</h2><div class="res-body">${body}</div><div class="menu-foot">${actions.map((a, i) => `<button data-i="${i}" class="${i === actions.length - 1 ? 'primary' : ''}">${a.label}</button>`).join(' ')}</div>`;
    this.el.querySelectorAll<HTMLButtonElement>('button[data-i]').forEach((b) => b.addEventListener('click', () => this.actions[Number(b.dataset.i)].fn()));
    this.visible = true;
    this.el.classList.add('show');
  }
  /** Replace only the body (live-updating results). */
  setBody(body: string): void { const b = this.el.querySelector('.res-body'); if (b) b.innerHTML = body; }
  hide(): void { this.visible = false; this.el.classList.remove('show'); }
}

export function qualiTable(q: QualiResult[]): string {
  const pole = q[0]?.time;
  return `<table class="res"><tr><th>POS</th><th>DRIVER</th><th>TEAM</th><th>TIME</th><th>GAP</th></tr>${q.map((r, i) => `
    <tr class="${r.entry === 0 ? 'me' : ''}"><td>${i + 1}</td><td><i class="tc" style="background:${TEAMS[r.driver.team].base};border-color:${TEAMS[r.driver.team].accent}"></i>${esc(r.driver.name)}</td><td>${TEAMS[r.driver.team].name}</td>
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
    return `<tr class="${c.isPlayer ? 'me' : ''}"><td>${r.position}</td><td><i class="tc" style="background:${teamColour(c)};border-color:${teamAccent(c)}"></i>${esc(c.driver.name)}</td><td>${TEAMS[c.driver.team].name}</td><td>${t}</td>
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
    const a=round.order.indexOf('YOU'), b=round.order.indexOf('VAN');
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
    <p><b>Track layouts.</b> ${names} are based on the <a href="https://github.com/TUMFTM/racetrack-database" target="_blank" rel="noopener">TUMFTM racetrack-database</a>, Technical University of Munich, licensed under the GNU LGPL-3.0 (<a href="./LICENSE-LGPL-3.0.txt" target="_blank">licence text</a>). Modified: smoothed, resampled, re-originated, constant width, flat. Circuit names in the game are original.</p>
    <p><b>Software.</b> <a href="https://threejs.org" target="_blank" rel="noopener">three.js</a>, MIT licence (<a href="./LICENSE-three.txt" target="_blank">licence</a>).</p>
    <p><b>Everything else</b> (car, liveries, textures, circuit dressing, sounds, teams, drivers and code) is original work for this game. Team, driver and sponsor names are invented.</p>
    <p><a href="./CREDITS.txt" target="_blank">Full credits</a></p></div>`;
  // Portals allow no outbound links: keep the wording, drop the anchors (the licence files ship in the build).
  return CRAZYGAMES ? html.replace(/<\/?a\b[^>]*>/g, '') : html;
}
