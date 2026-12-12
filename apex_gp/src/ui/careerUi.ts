import { RACE_TRACKS, isTrackId, trackName, type TrackId } from '../sim/factory';
import {
  ACADEMIES, LAPS_MAX, LAPS_MIN, LICENCE_BAN_AT, acceptOffer, activeChampionship, chooseAcademy, finishJunior, finishSeason,
  isBanned, licenceTotal, newCareer, recordRound, rejectAllOffers, setLaps, skipBannedRound, teamsByPace,
  type Career, type RoundInfo,
} from '../sim/career/career';
import { aiRoundRows, f1Entrants, inventedName, juniorEntrants } from '../sim/career/entrants';
import { deleteCareer, exportCareer, exportFileName, importCareer, loadCareer, saveCareer, type KeyValueStorage } from '../sim/career/store';
import { currentTrack, isComplete, standings } from '../sim/race/championship';
import { DIFFICULTIES, TEAMS, type Difficulty } from '../sim/race/roster';

/**
 * Career screens. DOM only: every rule lives in sim/career. The screen follows `career.stage`; each button calls one
 * rule function and saves the result, so closing the page at any point resumes on the same screen.
 */
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const DIFF_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };
const TIER_LABEL = { bottom: 'Back of the grid', lowmid: 'Lower midfield', mid: 'Midfield', top: 'Front runner' } as const;
const pct = (v: number) => Math.round(v * 100);

export class CareerUi {
  readonly el = document.createElement('div');
  career: Career | null = null;
  visible = false;
  /** Start the career's next round (the game reloads on the circuit first if needed). */
  onRace: (c: Career) => void = () => {};
  onClose: () => void = () => {};
  private note = '';
  private draft = { name: 'You', difficulty: 'medium' as Difficulty, laps: 5 };

  constructor(private readonly storage: KeyValueStorage | null) {
    this.el.className = 'overlay menu mainmenu career';
    document.body.appendChild(this.el);
    this.career = this.storage ? loadCareer(this.storage, isTrackId)?.career ?? null : null;
  }

  get hasCareer(): boolean { return this.career !== null; }

  open(): void { this.visible = true; this.el.classList.add('show'); this.render(); }
  close(): void { this.visible = false; this.el.classList.remove('show'); }

  /** Replace the career and save it. */
  set(c: Career | null): void {
    this.career = c;
    this.note = '';
    if (c && this.storage) {
      const r = saveCareer(this.storage, c, isTrackId, Date.now());
      if (!r.ok) this.note = r.reason === 'quota' ? 'Browser storage is full: export your save to keep it.' : 'Could not save in this browser: export your save to keep it.';
    }
    if (this.visible) this.render();
  }

  /** The race that just ended: record it, then show the career screen again. `info` carries penalties and lap pace. */
  recordRace(rows: readonly { code: string; points: number }[], info: RoundInfo): void {
    if (!this.career) return;
    this.set(recordRound(this.career, rows, info));
  }

  private nameOf(code: string): string {
    const c = this.career;
    if (code === 'YOU') return c?.player.name ?? 'You';
    return [...(c ? f1Entrants(c) : []), ...(c ? juniorEntrants(c) : [])].find((d) => d.code === code)?.name ?? inventedName(code);
  }

  private render(): void {
    const c = this.career;
    let body: string;
    if (!c) body = this.renderNew();
    else if (c.stage === 'academy') body = this.renderAcademy(c);
    else if (c.stage === 'junior') body = this.renderJunior(c);
    else if (c.stage === 'offer') body = this.renderOffers(c);
    else body = this.renderSeason(c);
    this.el.innerHTML = `
      <div class="mm-head"><button class="mm-back" data-act="back">← Menu</button><span class="rf-signature">RUSHFORM</span></div>
      <div class="rf-section"><span>CAREER</span></div>
      ${this.note ? `<p class="career-note">${esc(this.note)}</p>` : ''}
      ${body}
      <div class="menu-foot">${c ? '<button data-act="export">Export save</button> <button data-act="delete">Delete career</button>' : ''}
        <label class="career-import">Import save <input type="file" accept=".json,application/json" hidden></label></div>`;
    this.bind();
  }

  /* ---------------------------------------------------------------- screens */

  private renderNew(): string {
    const d = this.draft;
    return `<h2>New career</h2>
      <div class="mm-settings">
        <div class="menu-row"><div class="menu-label">Driver name</div><input data-f="name" maxlength="24" value="${esc(d.name)}"></div>
        <div class="menu-row"><div class="menu-label">AI difficulty</div><div class="seg" data-f="difficulty">${DIFFICULTIES.map((x) => `<button data-v="${x}" class="${x === d.difficulty ? 'on' : ''}">${DIFF_LABEL[x]}</button>`).join('')}</div></div>
        <div class="menu-row"><div class="menu-label">Laps per race<small>${LAPS_MIN} to ${LAPS_MAX}, changeable between rounds.</small></div>
          <input type="range" data-f="laps" min="${LAPS_MIN}" max="${LAPS_MAX}" value="${d.laps}"> <b data-laps>${d.laps}</b></div>
      </div>
      <p>Choose a driver academy, race a three-race junior series, then pick the team that offers you a seat.</p>
      <div class="menu-foot"><button data-act="start" class="primary">Start career ⏎</button></div>`;
  }

  private renderAcademy(c: Career): string {
    const order = teamsByPace(c.teams);
    return `<h2>Choose your driver academy</h2>
      <p>The academy you pick decides which team always offers you a seat after the junior series.</p>
      <div class="mm-modes">${ACADEMIES.map((a) => `
        <button class="mm-mode-card" data-academy="${a.id}"><span class="mm-mode-tag">${TIER_LABEL[order.indexOf(a.sisterTeam) < 3 ? 'bottom' : 'lowmid'].toUpperCase()}</span>
          <strong>${esc(a.name)}</strong><small>Sister team: ${esc(TEAMS[a.sisterTeam].name)}</small></button>`).join('')}</div>`;
  }

  private renderJunior(c: Career): string {
    const j = c.junior!;
    const ch = j.championship;
    const done = isComplete(ch);
    const next = currentTrack(ch);
    const rows = standings(ch);
    const table = `<table class="res"><tr><th>POS</th><th>DRIVER</th><th>WINS</th><th>PTS</th></tr>${rows.map((r, i) =>
      `<tr class="${r.code === 'YOU' ? 'me' : ''}"><td>${i + 1}</td><td>${esc(this.nameOf(r.code))}</td><td>${r.wins || ''}</td><td>${r.points}</td></tr>`).join('')}</table>`;
    const academy = ACADEMIES.find((a) => a.id === c.academy);
    return `<h2>Junior series${j.attempt > 1 ? ` · attempt ${j.attempt}` : ''}</h2>
      <p>${esc(academy?.name ?? '')} · ${done ? 'All three races done.' : `Race ${ch.round + 1} of ${ch.calendar.length} · ${esc(trackName(next as TrackId))}`}</p>
      ${this.lapsRow(c)}
      ${rows.length ? table : '<p>No results yet. All three races count towards your offers.</p>'}
      <div class="menu-foot">${done ? '<button data-act="offers" class="primary">See offers ⏎</button>' : '<button data-act="race" class="primary">Race ⏎</button>'}</div>`;
  }

  private renderOffers(c: Career): string {
    const first = c.season === 0;
    const cards = c.offers.map((o, i) => {
      const t = c.teams[o.team];
      const mates = f1Entrants(c).filter((d) => d.team === o.team).map((d) => `${esc(d.name)} (${pct(d.rating)})`);
      return `<div class="mm-champ"><div><b>${esc(TEAMS[o.team].name)}</b>${o.sister ? ' · your academy\'s team' : ''}${o.renewal ? ' · renew' : ''}
          <small>${TIER_LABEL[o.tier]} · car ${pct(t.carPace)} · reliability ${pct(t.reliability)} · pit crew ${pct(t.pitCrew)}<br>Teammate: ${mates.join(' or ') || 'none'}</small></div>
        <div><button data-offer="${i}" class="primary">Accept</button></div></div>`;
    }).join('');
    return `<h2>${first ? 'Team offers' : `Contract renewal · season ${c.season}`}</h2>
      <p>${first ? 'Your junior results earned these seats.' : 'Your contract has ended. Renew or move.'} Teams with a slower car start further down the grid.</p>${cards}
      ${first ? '<p><button data-act="reject">Reject all offers and race the junior series again</button></p>' : ''}`;
  }

  private renderSeason(c: Career): string {
    const ch = c.championship!;
    const done = isComplete(ch);
    const next = currentTrack(ch);
    const p = c.player;
    const banned = isBanned(p);
    const standingsRows = standings(ch);
    const mine = standingsRows.findIndex((r) => r.code === 'YOU');
    const ratings = new Map(f1Entrants(c).map((d) => [d.code, d]));
    const table = `<table class="res"><tr><th>POS</th><th>DRIVER</th><th>TEAM</th><th>RATING</th><th>PTS</th></tr>${standingsRows.map((r, i) => {
      const d = ratings.get(r.code);
      const team = r.code === 'YOU' ? p.team : d?.team ?? 0;
      return `<tr class="${r.code === 'YOU' ? 'me' : ''}"><td>${i + 1}</td><td>${esc(this.nameOf(r.code))}</td><td>${TEAMS[team].name}</td><td>${d ? pct(d.rating) : '–'}</td><td>${r.points}</td></tr>`;
    }).join('')}</table>`;
    const skills = `pace ${pct(p.skill.pace)} · consistency ${pct(p.skill.consistency)} · racecraft ${pct(p.skill.racecraft)}`;
    return `<h2>Season ${c.season} · ${esc(TEAMS[p.team].name)}</h2>
      <div class="mm-champ"><div><b>${done ? 'SEASON COMPLETE' : `ROUND ${ch.round + 1} OF ${ch.calendar.length} · ${esc(trackName(next as TrackId)).toUpperCase()}`}</b>
        <small>${mine >= 0 ? `You are P${mine + 1} on ${standingsRows[mine].points} pts · ` : ''}Contract to season ${p.contract.endsSeason} · reputation ${Math.round(p.reputation)}<br>
        ${skills}<br>Licence points ${licenceTotal(p)} / ${LICENCE_BAN_AT}${banned ? ' · <b>BANNED: you miss the next round</b>' : ''}</small></div></div>
      ${done ? '' : this.lapsRow(c)}
      ${table}
      <div class="menu-foot">${done ? '<button data-act="season" class="primary">Finish season ⏎</button>'
        : banned ? '<button data-act="serve" class="primary">Serve the ban (skip this round) ⏎</button>' : '<button data-act="race" class="primary">Race ⏎</button>'}</div>`;
  }

  private lapsRow(c: Career): string {
    return `<div class="menu-row"><div class="menu-label">Laps per race</div><input type="range" data-f="careerLaps" min="${LAPS_MIN}" max="${LAPS_MAX}" value="${c.laps}"> <b data-laps>${c.laps}</b></div>`;
  }

  /* ---------------------------------------------------------------- events */

  private bind(): void {
    const $ = <T extends Element>(s: string) => this.el.querySelector<T>(s);
    const on = (s: string, fn: () => void) => $(s)?.addEventListener('click', fn);
    on('[data-act="back"]', () => { this.close(); this.onClose(); });
    on('[data-act="start"]', () => this.start());
    on('[data-act="race"]', () => { if (this.career) this.onRace(this.career); });
    on('[data-act="offers"]', () => this.apply((c) => finishJunior(c)));
    on('[data-act="reject"]', () => { if (confirm('Reject every offer? You will race the junior series again.')) this.apply((c) => rejectAllOffers(c, RACE_TRACKS)); });
    on('[data-act="season"]', () => this.apply((c) => finishSeason(c, RACE_TRACKS)));
    on('[data-act="serve"]', () => this.apply((c) => skipBannedRound(c, aiRoundRows(c))));
    on('[data-act="delete"]', () => {
      if (!confirm('Delete this career? Export it first if you may want it back.')) return;
      if (this.storage) deleteCareer(this.storage);
      this.career = null; this.note = ''; this.render();
    });
    on('[data-act="export"]', () => this.exportFile());
    this.el.querySelectorAll<HTMLButtonElement>('[data-academy]').forEach((b) => b.addEventListener('click', () => this.apply((c) => chooseAcademy(c, b.dataset.academy as string, RACE_TRACKS))));
    this.el.querySelectorAll<HTMLButtonElement>('[data-offer]').forEach((b) => b.addEventListener('click', () => this.apply((c) => acceptOffer(c, Number(b.dataset.offer), RACE_TRACKS))));
    this.el.querySelectorAll<HTMLButtonElement>('.seg[data-f="difficulty"] button').forEach((b) => b.addEventListener('click', () => { this.draft.difficulty = b.dataset.v as Difficulty; this.render(); }));
    $<HTMLInputElement>('input[data-f="name"]')?.addEventListener('input', (e) => { this.draft.name = (e.target as HTMLInputElement).value; });
    $<HTMLInputElement>('input[data-f="laps"]')?.addEventListener('input', (e) => {
      this.draft.laps = Number((e.target as HTMLInputElement).value);
      const out = $('[data-laps]'); if (out) out.textContent = String(this.draft.laps);
    });
    $<HTMLInputElement>('input[data-f="careerLaps"]')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      const out = $('[data-laps]'); if (out) out.textContent = String(v);
      if (this.career) { this.career = setLaps(this.career, v); }
    });
    $<HTMLInputElement>('input[data-f="careerLaps"]')?.addEventListener('change', () => { if (this.career) this.set(this.career); });
    $<HTMLInputElement>('.career-import input')?.addEventListener('change', (e) => void this.importFile(e.target as HTMLInputElement));
  }

  private apply(fn: (c: Career) => Career): void {
    if (!this.career) return;
    try { this.set(fn(this.career)); } catch (e) { this.note = e instanceof Error ? e.message : 'That action is not possible now.'; this.render(); }
  }

  private start(): void {
    const d = this.draft;
    this.set(newCareer({ seed: (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0, name: d.name, difficulty: d.difficulty, laps: d.laps, now: Date.now() }));
  }

  private exportFile(): void {
    const c = this.career;
    if (!c) return;
    const now = Date.now();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportCareer(c, now)], { type: 'application/json' }));
    a.download = exportFileName(c, now);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  private async importFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const r = importCareer(await file.text(), isTrackId);
    if (!r.ok) { this.note = r.error; this.render(); return; }
    if (this.career && !confirm('Replace the career on this browser with the imported one?')) return;
    this.set(r.career);
  }

  /** The circuit of the round about to be raced, or null. */
  nextTrack(): TrackId | null {
    const ch = this.career ? activeChampionship(this.career) : null;
    return ch ? currentTrack(ch) : null;
  }
}
