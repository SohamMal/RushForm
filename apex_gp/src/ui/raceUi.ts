import type { ClassifiedResult, Race, RaceCar } from '../sim/race/race';
import { DIFFICULTIES, TEAMS, type Difficulty } from '../sim/race/roster';
import { GRID_MODES, LAP_CHOICES, OPPONENT_CHOICES, sanitizeWeekend, type GridMode, type QualiResult, type WeekendSettings } from '../sim/race/weekend';
import { formatLap } from './hud';
import { RACE_TRACKS, trackName, type TrackId } from '../sim/factory';
import { currentTrack, isComplete, standings, type Championship } from '../sim/race/championship';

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
const DIFF_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };
/** Track name without the generic suffix, for buttons ("Parco Reale", "Ashby Fields"). */
export const shortTrackName = (id: TrackId): string => trackName(id).replace(/\s+(Grand Prix |International )?Circuit$/i, '');

/** Main menu: circuit, Grand Prix settings, championship, or practice. */
export class MainMenu {
  readonly el = h('div', 'overlay menu mainmenu');
  settings: WeekendSettings;
  visible = false;
  /** Championship in progress (shown with Continue / Abandon); set by the game. */
  championship: Championship | null = null;
  onGrandPrix: (w: WeekendSettings) => void = () => {};
  onPractice: () => void = () => {};
  /** Another circuit was picked (the game reloads on it). */
  onTrack: (id: TrackId) => void = () => {};
  onNewChampionship: (w: WeekendSettings) => void = () => {};
  onContinueChampionship: () => void = () => {};
  onAbandonChampionship: () => void = () => {};
  onCredits: () => void = () => {};
  /** Set when phone pairing is available (hosted build): shows the Phone controller button. */
  onPhone: (() => void) | null = null;

  constructor(readonly track: TrackId) {
    this.settings = loadWeekend();
    document.body.appendChild(this.el);
    this.render();
    window.addEventListener('keydown', (e) => {
      if (!this.visible) return;
      // Typing in a form field (e.g. the phone pairing panel) must not start a race.
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
      if (e.code === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); this.start(); }
    }, true);
  }

  private start(): void { saveWeekend(this.settings); this.onGrandPrix(this.settings); }

  private render(): void {
    const w = this.settings;
    const seg = <T extends string | number>(key: keyof WeekendSettings, opts: readonly T[], label: (v: T) => string) =>
      `<div class="seg" data-key="${key}">${opts.map((o) => `<button data-v="${o}" class="${w[key] === o ? 'on' : ''}">${label(o)}</button>`).join('')}</div>`;
    this.el.innerHTML = `
      <div class="mm-brand">APEX <span>GP</span></div>
      <div class="mm-sub">${esc(trackName(this.track).toUpperCase())}</div>
      ${this.championshipPanel()}
      <h2>Grand Prix</h2>
      <div class="menu-row"><div class="menu-label">Circuit<small>Real layouts under original names; flat (no elevation yet).</small></div><div class="seg" data-track>${RACE_TRACKS.map((id) => `<button data-v="${id}" class="${id === this.track ? 'on' : ''}">${esc(shortTrackName(id))}</button>`).join('')}</div></div>
      <div class="menu-row"><div class="menu-label">Race distance</div>${seg('laps', LAP_CHOICES, (v) => `${v} laps`)}</div>
      <div class="menu-row"><div class="menu-label">Opponents<small>All AI cars drive the same car physics as you.</small></div>${seg('opponents', OPPONENT_CHOICES, (v) => String(v))}</div>
      <div class="menu-row"><div class="menu-label">AI difficulty<small>Changes how close to the grip limit they drive and how consistent they are; never their car.</small></div>${seg('difficulty', DIFFICULTIES, (v) => DIFF_LABEL[v])}</div>
      <div class="menu-row"><div class="menu-label">Starting grid<small>Qualifying: set your best lap in up to 3 timed laps.</small></div>${seg('grid', GRID_MODES, (v) => GRID_LABEL[v])}</div>
      <div class="menu-foot"><button data-act="credits">Credits</button> ${this.onPhone ? '<button data-act="phone">Phone controller</button> ' : ''}<button data-act="practice">Practice (free drive)</button> <button data-act="champ">New championship (${RACE_TRACKS.length} rounds)</button> <button data-act="gp" class="primary">Start Grand Prix ⏎</button></div>`;
    this.el.querySelectorAll<HTMLButtonElement>('[data-track] button').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.v as TrackId;
      if (id !== this.track) this.onTrack(id);
    }));
    this.el.querySelectorAll<HTMLElement>('.seg[data-key]').forEach((sg) => {
      const key = sg.dataset.key as keyof WeekendSettings;
      sg.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', () => {
        const raw = b.dataset.v as string;
        const val = typeof w[key] === 'number' ? Number(raw) : raw;
        (this.settings as unknown as Record<string, unknown>)[key] = val;
        this.settings = sanitizeWeekend(this.settings);
        saveWeekend(this.settings);
        this.render();
      }));
    });
    this.el.querySelector('[data-act="gp"]')?.addEventListener('click', () => this.start());
    this.el.querySelector('[data-act="practice"]')?.addEventListener('click', () => this.onPractice());
    this.el.querySelector('[data-act="champ"]')?.addEventListener('click', () => {
      if (this.championship && !isComplete(this.championship) && !confirm('Start a new championship? The one in progress will be lost.')) return;
      saveWeekend(this.settings);
      this.onNewChampionship(this.settings);
    });
    this.el.querySelector('[data-act="credits"]')?.addEventListener('click', () => this.onCredits());
    this.el.querySelector('[data-act="phone"]')?.addEventListener('click', () => this.onPhone?.());
    this.el.querySelector('[data-act="champ-continue"]')?.addEventListener('click', () => this.onContinueChampionship());
    this.el.querySelector('[data-act="champ-abandon"]')?.addEventListener('click', () => {
      if (confirm('Abandon the championship in progress?')) this.onAbandonChampionship();
    });
  }

  private championshipPanel(): string {
    const c = this.championship;
    if (!c || isComplete(c)) return '';
    const next = currentTrack(c) as TrackId;
    const me = standings(c).findIndex((s) => s.code === 'YOU');
    const where = c.round === 0 ? 'not started' : `you are P${me + 1} on ${standings(c)[me]?.points ?? 0} pts`;
    return `<div class="mm-champ"><div><b>CHAMPIONSHIP · ROUND ${c.round + 1} OF ${c.calendar.length}</b><small>Next: ${esc(trackName(next))} · ${where} · ${c.settings.laps} laps, ${DIFF_LABEL[c.settings.difficulty]}</small></div>
      <div><button data-act="champ-abandon">Abandon</button> <button data-act="champ-continue" class="primary">Continue</button></div></div>`;
  }

  /** Re-render (after the championship changed). */
  refresh(): void { this.render(); }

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
  return `<table class="res"><tr><th>POS</th><th>DRIVER</th><th>TEAM</th><th>TIME / GAP</th><th>BEST LAP</th><th>PTS</th></tr>${rows.map((r) => {
    const c = r.car;
    let t: string;
    if (!r.finished) t = r.lapsBehind > 0 ? `+${r.lapsBehind} LAP${r.lapsBehind > 1 ? 'S' : ''} · running` : 'running';
    else if (r.position === 1) t = formatLap(r.time);
    else if (r.laps < laps) t = `+${laps - r.laps} LAP${laps - r.laps > 1 ? 'S' : ''}`;
    else t = formatGap(r.gap);
    return `<tr class="${c.isPlayer ? 'me' : ''}"><td>${r.position}</td><td><i class="tc" style="background:${teamColour(c)};border-color:${teamAccent(c)}"></i>${esc(c.driver.name)}</td><td>${TEAMS[c.driver.team].name}</td><td>${t}</td>
      <td class="${r.fastest ? 'fl' : ''}">${formatLap(r.bestLap)}</td><td>${r.finished || r.position <= 10 ? r.points || '' : ''}</td></tr>`;
  }).join('')}</table>`;
}

/** In-race HUD: timing tower, lap/position header and start lights. */
export class RaceHud {
  private readonly tower = h('div', 'tower');
  private readonly header = h('div', 'race-head');
  private readonly lights = h('div', 'start-lights', '<i></i><i></i><i></i><i></i><i></i>');
  private readonly qpanel = h('div', 'quali-panel');
  private lastTower = 0;

  constructor() {
    document.body.append(this.tower, this.header, this.lights, this.qpanel);
  }

  hideAll(): void {
    for (const e of [this.tower, this.header, this.lights, this.qpanel]) e.classList.remove('show');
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
    this.header.innerHTML = `<span class="pos">P${p.position}<small>/${race.cars.length}</small></span><span class="lap">LAP ${race.lapOf(p)}<small>/${race.config.laps}</small></span>`;
    // Lights.
    const showLights = race.phase === 'lights' || (race.phase === 'racing' && race.raceTime < 1.2);
    this.lights.classList.toggle('show', showLights);
    this.lights.querySelectorAll('i').forEach((e, i) => e.classList.toggle('on', i < race.lightsLit));
    // Tower at ~8 Hz is plenty.
    this.lastTower -= dt;
    if (this.lastTower > 0) return;
    this.lastTower = 0.12;
    const fl = race.fastestLap();
    const rows = race.order.map((c, i) => {
      let gap: string;
      if (i === 0) gap = race.started ? `LAP ${race.lapOf(c)}` : 'GRID';
      else if (!race.started) gap = '';
      else {
        const lb = race.lapsBehind(c);
        if (lb > 0) gap = `+${lb} LAP${lb > 1 ? 'S' : ''}`;
        else {
          const g = race.gapToLeader(c) - race.gapToLeader(race.order[i - 1]);
          gap = Number.isFinite(g) ? `+${Math.max(0, g).toFixed(1)}` : '';
        }
      }
      const flag = c.finished ? '<b class="chq">▚</b>' : '';
      const fast = fl?.car === c ? '<b class="flp">◷</b>' : '';
      return `<div class="tr ${c.isPlayer ? 'me' : ''}"><span class="p">${i + 1}</span><i style="background:${teamColour(c)};border-color:${teamAccent(c)}"></i><span class="c">${c.driver.code}</span>${flag}${fast}<span class="g">${gap}</span></div>`;
    });
    this.tower.innerHTML = rows.join('');
  }
}

/** Championship standings table (after `round` rounds). */
export function standingsTable(c: Championship, nameOf: (code: string) => { name: string; team: number }): string {
  const rows = standings(c);
  return `<table class="res"><tr><th>POS</th><th>DRIVER</th><th>TEAM</th><th>WINS</th><th>PTS</th></tr>${rows.map((r, i) => {
    const d = nameOf(r.code), t = TEAMS[d.team];
    return `<tr class="${r.code === 'YOU' ? 'me' : ''}"><td>${i + 1}</td><td><i class="tc" style="background:${t.base};border-color:${t.accent}"></i>${esc(d.name)}</td><td>${t.name}</td><td>${r.wins || ''}</td><td>${r.points}</td></tr>`;
  }).join('')}</table>`;
}

/** Credits screen body. The full texts ship next to index.html (public/), so they work on any host. */
export function creditsHtml(): string {
  const names = RACE_TRACKS.map((id) => esc(trackName(id))).join(', ');
  return `<div class="credits">
    <p><b>Track layouts.</b> ${names} are based on the <a href="https://github.com/TUMFTM/racetrack-database" target="_blank" rel="noopener">TUMFTM racetrack-database</a>, Technical University of Munich, licensed under the GNU LGPL-3.0 (<a href="./LICENSE-LGPL-3.0.txt" target="_blank">licence text</a>). Modified: smoothed, resampled, re-originated, constant width, flat. Circuit names in the game are original.</p>
    <p><b>Software.</b> <a href="https://threejs.org" target="_blank" rel="noopener">three.js</a>, MIT licence (<a href="./LICENSE-three.txt" target="_blank">licence</a>).</p>
    <p><b>Everything else</b> (car, liveries, textures, circuit dressing, sounds, teams, drivers and code) is original work for this game. Team, driver and sponsor names are invented.</p>
    <p><a href="./CREDITS.txt" target="_blank">Full credits</a></p></div>`;
}
