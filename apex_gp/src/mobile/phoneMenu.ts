import type { TrackId } from '../sim/factory';
import { SELECTABLE_TRACKS } from '../sim/factory';
import { MAX_ROUNDS, MIN_ROUNDS, currentTrack, isComplete, standings } from '../sim/race/championship';
import type { ClassifiedResult } from '../sim/race/race';
import { teamNameOf, type Difficulty } from '../sim/race/roster';
import { LAP_CHOICES, sanitizeWeekend } from '../sim/race/weekend';
import { formatLap } from '../ui/hud';
import { medalTarget } from '../ui/medals';
import { playEnter } from '../ui/enter';
import { practiceBest } from '../ui/practiceBest';
import { DIFF_LABEL, MainMenu, careerCard, formatGap, remember, saveWeekend, shortTrackName } from '../ui/raceUi';
import type { PendingStart } from '../ui/trackChoice';
import { TRACK_META, trackMapSvg } from '../ui/trackMeta';
import { TOUR, TOUR_CITIES, doorHtml, isTourCity, type TourCity } from '../ui/worldTour';

/**
 * The menus on a phone: Home, Career, circuit choice and World Tour, sized for thumbs. The same menu object as on a
 * computer (settings, championship, callbacks) with its own drawing. Settings live in mobileScreen.ts.
 */
export type PhoneTab = 'race' | 'career' | 'practice' | 'settings';
type CardMode = 'quick' | 'grandprix' | 'championship';
export type CareerDoor = 'home' | 'race' | 'standings';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const asset = (file: string) => `${import.meta.env.BASE_URL}assets/${file}`;
const ICON: Record<PhoneTab, string> = {
  race: '<path d="M5 21V4h13l-2.5 4L18 12H5"/>',
  career: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 4 3 4M17 6h3c0 3-1 4-3 4M12 14v4M8 20h8"/>',
  practice: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M10 2.5h4"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
};
const TAB_LABEL: Record<PhoneTab, string> = { race: 'Race', career: 'Career', practice: 'Practice', settings: 'Settings' };
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
/** The levels the phone offers; "Expert" set on a computer is kept until another one is tapped. */
const LEVELS: readonly Difficulty[] = ['easy', 'medium', 'hard'];

/** One step up or down the lap choices; a value from elsewhere snaps to its neighbour. */
export function stepLaps(laps: number, by: 1 | -1): number {
  const next = by > 0 ? LAP_CHOICES.find((n) => n > laps) : [...LAP_CHOICES].reverse().find((n) => n < laps);
  return next ?? (by > 0 ? LAP_CHOICES[LAP_CHOICES.length - 1]! : LAP_CHOICES[0]!);
}
/** Roughly how long a race takes, from the bronze lap time. */
export const raceMinutes = (id: TrackId, laps: number): number => Math.max(1, Math.round((medalTarget(id, 'bronze') * laps) / 60));
export const nextCity = (id: TourCity): TourCity => TOUR_CITIES[(TOUR_CITIES.indexOf(id) + 1) % TOUR_CITIES.length]!;
const cityPicture = (id: TourCity, part: 'sky' | 'front') => asset(`worldtour/${TOUR[id].views[0]!.file}-${part}.webp`);

export class PhoneMenu extends MainMenu {
  /** Open or close the settings pages (drawn by the phone screen, over this menu). */
  onSettings: (open: boolean) => void = () => {};
  /** Into the career: its hub, the coming race weekend, or the tables. */
  onCareerDoor: (door: CareerDoor) => void = () => {};
  /** Place and points in the running career season, if there are any yet. */
  careerPlace: () => { place: number; points: number } | null = () => null;
  private tab: PhoneTab = 'race';
  private mode: CardMode = 'quick';
  /** The base class draws once before the fields above exist. */
  private ready = false;

  constructor(track: TrackId) {
    super(track);
    this.ready = true;
    this.tour.phoneSetup = () => `${this.settings.laps} laps, ${DIFF_LABEL[this.settings.difficulty]}`;
    this.tour.el.querySelector('.wt-home span')!.innerHTML = '<b aria-hidden="true">←</b> Home';
    this.el.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-p]');
      if (b && !b.closest('.wt')) this.press(b.dataset.p!);
    });
  }

  /** Home, whichever menu the player came from. */
  openHome(): void { this.mode = this.championship && !isComplete(this.championship) && this.mode === 'championship' ? 'championship' : 'quick'; this.tab = 'race'; this.go('mode'); }
  /** The circuit choice, from a result. */
  openCircuits(): void { this.pendingMode = 'quick'; this.go('track'); }

  override setVisible(v: boolean): void {
    if (!v || !this.visible) { this.tab = 'race'; this.onSettings(false); }
    super.setVisible(v);
  }

  protected override render(door: Element | null = null): void {
    if (!this.ready) return;
    if (this.screen === 'tour') { super.render(door); return; }
    this.tour.stop();
    if (this.screen === 'track') { if (this.onTour && this.pendingMode === 'grandprix' && isTourCity(this.selectedTrack)) this.drawSetup(this.selectedTrack); else this.drawCircuits(); }
    else if (this.tab === 'career') this.drawCareer();
    else this.drawHome();
  }

  private tabs(): string {
    return `<nav class="pm-tabs">${(Object.keys(ICON) as PhoneTab[]).map((t) => `<button data-p="tab:${t}" class="${t === this.tab ? 'on' : ''}"${t === this.tab ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[t]}</svg>${TAB_LABEL[t]}</button>`).join('')}</nav>`;
  }

  private drawHome(): void {
    const w = this.settings, c = this.championship, running = c && !isComplete(c) ? c : null;
    const seg = ([['quick', 'Quick race'], ['grandprix', 'Grand Prix'], ['championship', 'Championship']] as const)
      .map(([id, label]) => `<button data-p="mode:${id}" class="${id === this.mode ? 'on' : ''}" aria-pressed="${id === this.mode}">${label}</button>`).join('');
    let track = this.selectedTrack, title = shortTrackName(track), text = `${w.laps} laps, ${w.opponents} rivals, ${DIFF_LABEL[w.difficulty]}`, go = 'Race', other = 'Change';
    if (this.mode === 'championship') {
      if (running) {
        const table = standings(running), me = table.findIndex((s) => s.code === 'YOU');
        track = currentTrack(running) as TrackId; title = shortTrackName(track);
        text = `Round ${running.round + 1} of ${running.calendar.length}${running.round && me >= 0 ? `, P${me + 1} on ${table[me]!.points} points` : ''}`;
        go = 'Continue'; other = 'New season';
      } else if (c) { title = 'Season over'; text = 'See how it ended'; go = 'Results'; other = 'New season'; }
      else { title = 'New season'; text = `${MIN_ROUNDS} to ${MAX_ROUNDS} rounds, you pick them`; go = 'Choose circuits'; other = ''; }
    }
    this.el.innerHTML = `<div class="pm pm-home">${this.backdrop('paddock-studio.webp')}<div class="pm-word">Rushform</div>
      <div class="pm-card pm-lead"><div class="m-seg">${seg}</div>
        <div class="pm-row"><div><h1>${esc(title)}</h1><p>${text}</p></div><i class="pm-map">${trackMapSvg(track)}</i></div>
        <div class="pm-acts"><button class="m-go" data-p="go">${go}</button>${other ? `<button class="m-sec" data-p="change">${other}</button>` : ''}</div></div>
      <button class="pm-door" data-p="tour">${doorHtml(this.tour.city)}World Tour</button>${this.tabs()}</div>`;
  }

  private drawCareer(): void {
    const info = this.careerInfo(), card = info ? careerCard(info) : { kicker: 'Career', title: 'Your story', text: 'From the junior series to champion' };
    const at = this.careerPlace();
    this.el.innerHTML = `<div class="pm pm-home">${this.backdrop('career-garage.webp')}<div class="pm-word">Career</div>
      <div class="pm-card pm-lead"><div class="pm-row"><div><span class="m-kick">${card.kicker}</span><h1>${esc(card.title)}</h1><p>${at ? `P${at.place} in the standings, ${at.points} points` : card.text}</p></div>${info?.next ? `<i class="pm-map">${trackMapSvg(info.next)}</i>` : ''}</div>
        <div class="pm-acts"><button class="m-go" data-p="career:${info?.next ? 'race' : 'home'}">${!info ? 'Start a career' : info.next ? 'Go to race' : 'Continue'}</button></div></div>
      ${info?.next ? '<div class="pm-pair"><button class="m-sec" data-p="career:standings">Standings</button><button class="m-sec" data-p="career:home">My team</button></div>' : ''}${this.tabs()}</div>`;
  }

  private backdrop(file: string): string { return `<img class="pm-art" src="${asset(file)}" alt=""><i class="pm-shade"></i>`; }

  private lapsSeg(): string {
    const n = this.settings.laps;
    return `<div class="m-seg pm-laps"><button data-p="laps:-1" aria-label="Fewer laps"${n <= LAP_CHOICES[0]! ? ' disabled' : ''}>−</button><b>${n} laps</b><button data-p="laps:1" aria-label="More laps"${n >= LAP_CHOICES[LAP_CHOICES.length - 1]! ? ' disabled' : ''}>+</button></div>`;
  }
  private levelSeg(): string {
    const on = this.settings.difficulty;
    return `<div class="m-seg pm-level">${LEVELS.map((d) => `<button data-p="level:${d}" class="${d === on ? 'on' : ''}" aria-pressed="${d === on}">${DIFF_LABEL[d]}</button>`).join('')}</div>`;
  }

  /** Swipe through the circuits. A championship picks several, in race order. */
  private drawCircuits(): void {
    const practice = this.pendingMode === 'practice', champ = this.pendingMode === 'championship', rounds = this.calendar.length;
    const scrolled = this.el.querySelector('.pm-strip')?.scrollLeft;
    const go = practice ? 'Practice' : champ ? rounds < MIN_ROUNDS ? `Pick ${MIN_ROUNDS} or more` : `Start, ${rounds} rounds` : 'Race';
    this.el.innerHTML = `<div class="pm pm-circuits">${this.backdrop('paddock-studio.webp')}
      <header><button class="pm-back" data-p="back" aria-label="Back">${BACK}</button><h2>${practice ? 'Practice' : champ ? 'Championship' : 'Circuit'}</h2></header>
      <div class="pm-strip">${SELECTABLE_TRACKS.map((t) => {
        const round = champ ? this.calendar.indexOf(t) + 1 : 0, on = champ ? round > 0 : t === this.selectedTrack, best = practiceBest(t), m = TRACK_META[t];
        return `<button data-p="track:${t}" class="pm-card pm-track${on ? ' on' : ''}" aria-pressed="${on}"><i class="pm-map">${trackMapSvg(t)}</i><b>${esc(shortTrackName(t))}</b><span>${round ? `<em>Round ${round}</em>, ` : ''}${practice && Number.isFinite(best) ? `Your best ${formatLap(best)}` : `${esc(m.country)}, ${m.turns} turns`}</span></button>`;
      }).join('')}</div>
      <footer>${practice ? '' : this.lapsSeg() + this.levelSeg()}<button class="m-go" data-p="launch"${champ && rounds < MIN_ROUNDS ? ' disabled' : ''}>${go}</button></footer></div>`;
    const strip = this.el.querySelector<HTMLElement>('.pm-strip')!, on = strip.querySelector<HTMLElement>('.on');
    if (scrolled !== undefined) strip.scrollLeft = scrolled;
    else if (on) strip.scrollLeft = on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2;
  }

  /** World Tour's race settings, over the city. */
  private drawSetup(id: TourCity): void {
    this.el.innerHTML = `<div class="pm pm-setup"><img class="pm-city" src="${cityPicture(id, 'sky')}" alt=""><img class="pm-city" src="${cityPicture(id, 'front')}" alt=""><i class="pm-shade"></i>
      <button class="pm-slant" data-p="back"><span>← ${TOUR[id].name}</span></button><h2>Race settings</h2>
      <div class="pm-line"><b>Laps</b>${this.lapsSeg()}<span>About ${raceMinutes(id, this.settings.laps)} minutes</span></div>
      <div class="pm-line"><b>Rivals</b>${this.levelSeg()}</div>
      <button class="m-go" data-p="tour-race">Race</button></div>`;
  }

  private change(patch: Partial<typeof this.settings>): void {
    this.settings = sanitizeWeekend({ ...this.settings, ...patch });
    saveWeekend(this.settings);
    this.render();
  }

  private press(what: string): void {
    const [act, value = ''] = what.split(':');
    if (act === 'tab') this.openTab(value as PhoneTab);
    else if (act === 'mode') { this.mode = value as CardMode; this.render(); }
    else if (act === 'tour') this.go('tour', this.el.querySelector('.pm-door .wt-hole'));
    else if (act === 'career') { remember('career'); this.onCareerDoor(value as CareerDoor); }
    else if (act === 'go') this.runCard();
    else if (act === 'change') { this.pendingMode = this.mode as PendingStart; this.go('track'); }
    else if (act === 'back') { this.tab = 'race'; this.go(this.onTour ? 'tour' : 'mode'); }
    else if (act === 'laps') this.change({ laps: stepLaps(this.settings.laps, value === '1' ? 1 : -1) });
    else if (act === 'level') this.change({ difficulty: value as Difficulty });
    else if (act === 'tour-race') this.startTour(this.selectedTrack as TourCity, 'quick');
    else if (act === 'track') this.pick(value as TrackId);
    else if (act === 'launch') this.launchSelected();
  }

  private openTab(tab: PhoneTab): void {
    this.onSettings(tab === 'settings');
    if (tab === 'practice') { this.tab = 'race'; this.pendingMode = 'practice'; this.go('track'); return; }
    this.tab = tab;
    this.render();
    playEnter(this.el);
  }

  private pick(id: TrackId): void {
    this.selectedTrack = id;
    if (this.pendingMode === 'championship') {
      const at = this.calendar.indexOf(id);
      if (at >= 0) this.calendar.splice(at, 1); else if (this.calendar.length < MAX_ROUNDS) this.calendar.push(id);
    }
    this.render();
  }

  /** The lime button on Home. */
  private runCard(): void {
    if (this.mode === 'championship') {
      if (this.championship) { remember('championship'); this.onContinueChampionship(); }
      else { this.pendingMode = 'championship'; this.go('track'); }
      return;
    }
    this.pendingMode = this.mode;
    this.launchSelected();
  }

  protected override runHero(): void { this.runCard(); }

  protected override launchSelected(): void {
    if (this.pendingMode === 'quick' && this.selectedTrack === this.track) { saveWeekend(this.settings); this.onQuickRace(this.settings); return; }
    super.launchSelected();
  }
}

export interface PhoneResult { rows: readonly ClassifiedResult[]; laps: number; track: TrackId; startedAt: number; provisional: boolean; newBest: boolean; retired: boolean; note?: string }

/** The result on a phone: your place first, the whole field in a list beside it. */
export function phoneResultHtml(r: PhoneResult): string {
  const me = r.rows.find((x) => x.car.isPlayer);
  const gained = me ? r.startedAt - me.position : 0;
  const places = `${Math.abs(gained)} place${Math.abs(gained) === 1 ? '' : 's'}`;
  const change = r.retired ? 'Did not finish' : !gained ? 'Same place as you started' : gained > 0 ? `Up ${places}` : `Down ${places}`;
  const gap = (x: ClassifiedResult) => x.car.retired ? 'Out' : !x.finished ? 'Racing' : x.position === 1 ? 'Winner' : x.laps < r.laps ? `+${r.laps - x.laps} lap${r.laps - x.laps > 1 ? 's' : ''}` : formatGap(x.gap);
  const pen = me?.car.timePenalty ?? 0;
  return `<div class="pr"><div class="pr-me"><span class="m-kick">${esc(shortTrackName(r.track))}</span><strong>${r.retired ? 'Out' : `P${me?.position ?? '–'}`}</strong><b>${change}</b>
      <p>${me && Number.isFinite(me.bestLap) ? `Best lap ${formatLap(me.bestLap)}${r.newBest ? ', a new record' : ''}` : 'No timed lap'}${pen ? `<br>${pen} s penalty added` : ''}${r.note ? `<br>${esc(r.note)}` : ''}${r.provisional ? '<br>Other cars are still finishing' : ''}</p></div>
    <ol class="pm-card pr-list">${r.rows.map((x) => `<li class="${x.car.isPlayer ? 'me' : ''}" title="${esc(teamNameOf(x.car.driver))}"><b>${x.position}</b><span>${x.car.isPlayer ? 'You' : esc(x.car.driver.name)}</span><i>${gap(x)}</i></li>`).join('')}</ol></div>`;
}
export const nextCityLabel = (id: TourCity): string => `${doorHtml(id)}${TOUR[id].name}`;
/** The city behind a World Tour result. */
export const resultPicture = (id: TourCity): string => `linear-gradient(90deg,#0b0810e6,#0b081080),url(${cityPicture(id, 'front')}),url(${cityPicture(id, 'sky')})`;
