import { formatLap } from './hud';
import { playEnter } from './enter';
import { HUB_TABS, driverArt, renderHub, type HubData, type HubDriver, type HubTab } from './careerHub';
import { TRACK_META, trackLengthKm, trackMapSvg } from './trackMeta';
import { RACE_TRACKS, isTrackId, trackName, type TrackId } from '../sim/factory';
import {
  ACADEMIES, JUNIOR_PASS_PLACE, juniorResult, retryJunior, LAPS_MAX, LAPS_MIN, LICENCE_BAN_AT, acceptOffer, activeChampionship, passPractice, practiceDone, PRACTICE_BONUS, careerConstructors, chooseAcademy, finishJunior, finishSeason,
  isBanned, licenceTotal, answerInterview, INTERVIEW_TEAM_BONUS, type InterviewAnswer, raceTarget, rivalCode, storyOf, TRUST_DROPPED, TRUST_LEAD, TRUST_STEP, type RaceReport, type TargetKind, newCareer, recordRound, rejectAllOffers, setLaps, skipBannedRound, teamsByPace,
  type Career, type RoundInfo,
} from '../sim/career/career';
import { aiRoundRows, careerPlayer, practiceTarget, f1Entrants, inventedName, juniorEntrants } from '../sim/career/entrants';
import { deleteCareer, exportCareer, exportFileName, importCareer, loadCareer, saveCareer, type KeyValueStorage } from '../sim/career/store';
import { currentTrack, isComplete, standings } from '../sim/race/championship';
import { DIFFICULTIES, PLAYER_DRIVER, TEAMS, teamNameOf, type Difficulty } from '../sim/race/roster';

/**
 * Career screens. DOM only: every rule lives in sim/career. The screen follows `career.stage`; each button calls one
 * rule function and saves the result, so closing the page at any point resumes on the same screen.
 */
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const DIFF_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };
const TIER_LABEL = { bottom: 'Back of the grid', lowmid: 'Lower midfield', mid: 'Midfield', top: 'Front runner' } as const;
const pct = (v: number) => Math.round(v * 100);

/** The team's car, rendered from the game's own model (tools/loader-car.html). */
const carPicture = (team: number) => `<img class="cr-car" src="${import.meta.env.BASE_URL}assets/cars/team-${team}.webp" alt="" width="720" height="280">`;

export class CareerUi {
  readonly el = document.createElement('div');
  career: Career | null = null;
  visible = false;
  private shown = '';
  /** Start the career's next round (the game reloads on the circuit first if needed). */
  onRace: (c: Career) => void = () => {};
  /** Free practice for the coming round. */
  onPractice: (c: Career) => void = () => {};
  /** Make sure the game is on the coming round's circuit before the weekend screen; false means it is reloading. */
  onWeekend: (c: Career) => boolean = () => true;
  onClose: () => void = () => {};
  private note = '';
  private tab: HubTab = 'home';
  /** The briefing before a race, and the report after one, sit in front of the stage's own screen. */
  private step: 'home' | 'weekend' | 'report' = 'home';
  /** Where the waiting interview is: the invitation, the invitation explained, the question, or her reply. */
  private talk: 'invite' | 'angle' | 'question' | 'reply' = 'invite';
  private reply = '';
  private draft = { name: 'You', difficulty: 'medium' as Difficulty, laps: 5, rounds: 5 };

  constructor(private readonly storage: KeyValueStorage | null) {
    this.el.className = 'overlay menu mainmenu career';
    document.body.appendChild(this.el);
    // The interview's choices are numbered: 1, 2, 3 pick them.
    // On the hub, Q and E change tab and Enter presses the main button.
    document.addEventListener('keydown', (e) => {
      if (!this.visible || e.repeat || e.target instanceof HTMLInputElement) return;
      const press = (q: string) => this.el.querySelector<HTMLButtonElement>(q)?.click();
      press(`[data-key="${e.key}"]`);
      if (!this.el.querySelector('.hub')) return;
      const by = e.code === 'KeyE' ? 1 : e.code === 'KeyQ' ? -1 : 0;
      if (by) { this.tab = HUB_TABS[(HUB_TABS.indexOf(this.tab) + by + HUB_TABS.length) % HUB_TABS.length]; this.render(); }
      else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); press('[data-main]'); }
    });
    this.career = this.storage ? loadCareer(this.storage, isTrackId)?.career ?? null : null;
  }

  get hasCareer(): boolean { return this.career !== null; }

  /** Show the race weekend of the coming round. */
  openWeekend(): void { this.open(); this.step = 'weekend'; this.render(); }
  passPractice(): void { if (this.career) this.set(passPractice(this.career)); }

  open(tab?: HubTab): void { if (tab) this.tab = tab; if (this.step === 'weekend') this.step = 'home'; this.visible = true; this.el.classList.add('show'); this.render(); }
  close(): void { this.visible = false; this.shown = ''; this.el.classList.remove('show'); }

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
    const next = recordRound(this.career, rows, info);
    this.step = 'report';
    this.set(next);
  }

  private nameOf(code: string): string {
    const c = this.career;
    if (code === 'YOU') return c?.player.name ?? 'You';
    return [...(c ? f1Entrants(c) : []), ...(c ? juniorEntrants(c) : [])].find((d) => d.code === code)?.name ?? inventedName(code);
  }

  private juniorTeam(c: Career, code: string): string {
    const d = code === 'YOU' ? careerPlayer(c) : juniorEntrants(c).find((e) => e.code === code);
    return d ? teamNameOf(d) : '';
  }

  private render(): void {
    const c = this.career;
    let body: string;
    const report = c ? storyOf(c).last : null;
    if (!c) body = this.renderNew();
    else if (this.step === 'report' && report) body = this.renderReport(c, report);
    else if (c.stage === 'f1' && (storyOf(c).ask || this.talk === 'reply') && report) body = this.renderInterview(c, report);
    else if (this.step === 'weekend' && (c.stage === 'junior' || c.stage === 'f1')) body = this.renderWeekend(c);
    else if (c.stage === 'academy') body = this.renderAcademy(c);
    else if (c.stage === 'offer') body = this.renderOffers(c);
    else body = renderHub(this.hubData(c), this.tab);
    if (document.body.classList.contains('mobile-drive')) body = body.replaceAll(' ⏎', ''); // no Enter key on a phone
    const hub = body.startsWith('<div class="hub">');
    const interview = body.startsWith('<div class="cr-iv">');
    this.el.classList.toggle('paged', !interview);
    this.el.classList.toggle('interview', interview);
    this.el.innerHTML = `
      <div class="mm-head"><button class="mm-back" data-act="back">← Menu</button><span class="rf-signature">RUSHFORM</span></div>
      ${interview ? '<div class="rf-section"><span>CAREER</span></div>' : hub ? '' : '<span class="cr-kicker">Career</span>'}
      ${this.note ? `<p class="career-note">${esc(this.note)}</p>` : ''}
      <div class="cr-col${interview ? '' : ' wide'}">${body}
      <div class="menu-foot">${c ? '<button data-act="export">Export save</button> <button data-act="delete">Delete career</button>' : ''}
        <label class="career-import">Import save <input type="file" accept=".json,application/json" hidden></label></div></div>`;
    this.bind();
    // A new screen or tab animates in; a changed number on the same screen does not.
    const key = `${this.visible}:${this.step}:${this.tab}:${c?.stage}:${c?.season}`;
    if (key !== this.shown) { this.shown = key; playEnter(this.el); }
    if (this.step !== 'home') this.el.querySelector<HTMLButtonElement>('.menu-foot .primary')?.focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------- story */

  private surname(code: string): string { return this.nameOf(code).split(' ').pop() as string; }

  private goal(target: TargetKind, rival: string): string {
    return target === 'mate' ? `Finish ahead of ${this.nameOf(rival)}` : target === 'top10' ? 'Finish in the top 10' : 'Finish in the top 5';
  }

  private trustCard(trust: number): string {
    return `<div class="cr-card"><div class="cr-licence"><span>Team trust</span><b>${trust} / 100</b></div>
      <div class="cr-trust"><i style="width:${TRUST_DROPPED}%"></i><i style="width:${TRUST_LEAD - TRUST_DROPPED}%"></i><i style="width:${100 - TRUST_LEAD}%"></i><em style="left:${trust}%"></em></div>
      <div class="cr-zones"><span>Below ${TRUST_DROPPED}<br>No new contract</span><span>${TRUST_DROPPED} to ${TRUST_LEAD - 1}<br>Contract renewed</span><span>${TRUST_LEAD} and up<br>Lead driver</span></div></div>`;
  }

  private rivalryCard(c: Career): string {
    const s = storyOf(c), rival = rivalCode(c), total = s.ahead + s.behind;
    return `<div class="cr-card"><div class="cr-versus"><span>You <b>${s.ahead}</b></span><span><b>${s.behind}</b> ${esc(this.nameOf(rival))}</span></div>
      <div class="cr-split"><i style="width:${total ? Math.round(s.ahead / total * 100) : 50}%"></i></div>
      <p>${c.stage === 'junior' ? 'Your rival in this series.' : 'Head-to-head with your teammate this season.'}</p></div>`;
  }

  private headline(r: RaceReport): string {
    const rival = this.surname(r.rival), me = this.career?.player.name ?? 'You';
    if (!r.place) return `${me} watches from the garage as ${rival} races on`;
    if (r.place === 1) return `${me} wins it`;
    if (r.place <= 3) return `${me} on the podium`;
    if (r.beatRival) return r.junior ? `${me} gets the better of ${rival}` : `${me} beats ${rival} in the sister car`;
    return r.met ? `${me} delivers despite ${rival} finishing ahead` : `${rival} gets the better of ${me}`;
  }

  private renderWeekend(c: Career): string {
    const rival = rivalCode(c), target = raceTarget(c), track = currentTrack(activeChampionship(c)!) as TrackId;
    const s = storyOf(c), junior = c.stage === 'junior';
    const stake = junior ? 1 : s.stake, step = TRUST_STEP * stake;
    const quote = stake === 2 ? '"You told the whole paddock. Now deliver."' : junior
      ? `"The teams only care where you finish the series: ${JUNIOR_PASS_PLACE}th or better. ${esc(this.surname(rival))} is the one they are comparing you with."`
      : target === 'mate' ? `"Same car, no excuses. Finish ahead of ${esc(this.surname(rival))}."` : `"We built this car to score. ${this.goal(target, rival)}."`;
    const stakes = junior ? '' : `${this.trustCard(s.trust)}
      ${stake === 1 ? '' : `<p class="career-goal">${stake === 2 ? 'Stakes raised: this race counts double.' : 'You played it down: this race does not move trust.'}</p>`}
      <div class="cr-two"><div class="cr-card"><b class="cr-good">Meet it: trust ${Math.min(100, s.trust + step)}</b></div>
      <div class="cr-card"><b class="cr-bad">Miss it: trust ${Math.max(0, s.trust - step)}</b></div></div>`;
    const goal = formatLap(practiceTarget(c, track));
    const session = (n: number, name: string, sub: string, extra = '', on = false) => `<div class="wk${on ? ' on' : ''}"><i>${n}</i><div><h3>${name}</h3><p>${sub}</p></div>${extra}</div>`;
    const sessions = `<div class="wk-row">
      ${session(1, 'Practice', practiceDone(c) ? `Goal met ✓` : `Lap under ${goal}${junior ? '' : ` · trust +${PRACTICE_BONUS}`}`, '<button data-act="practice">Drive</button>')}
      ${session(2, 'Qualifying', 'Sets your grid place', '', true)}
      ${session(3, 'Strategy', 'Choose your tyres')}
      ${session(4, 'Race', `${c.laps} laps`)}</div>`;
    const hero = `<div class="wk-hero">
      <div class="wk-map">${trackMapSvg(track)}</div>
      <span class="wk-kicker">Race weekend · ${trackLengthKm(track)} km · ${TRACK_META[track].turns} turns</span>
      <h2>${esc(trackName(track))}</h2>
      <p class="wk-who">${junior ? 'Your academy coach' : `Your team boss, ${esc(TEAMS[c.player.team].name)}`}</p><p class="cr-quote">${quote}</p>
      <div class="cr-chips">${this.chip('Target', esc(this.goal(target, rival)))}</div>
      <div class="wk-go"><button data-act="grid" class="primary">Start qualifying ⏎</button> <button data-act="home">Back</button></div></div>`;
    return `<div class="wk-page">${sessions}<div class="cr-board">${hero}<div class="wk-side">${this.rivalryCard(c)}${junior ? '' : stakes}</div></div></div>`;
  }

  private renderReport(c: Career, r: RaceReport): string {
    const s = storyOf(c);
    const change = r.trustTo - r.trustFrom;
    const d = this.hubData(c);
    const step = (x: HubDriver, i: number) => `<div class="pd pd${i + 1}" style="--team:${x.colours.accent}">${driverArt(x.colours, x.number)}<b>${esc(x.name)}</b><small>${esc(x.team)}</small><em>${['Winner', '2nd', '3rd'][i]}</em></div>`;
    const top = (title: string, rows: { name: string; points: number; me: boolean; colour: string }[]) => `<div class="st-list"><h3>${title}</h3>${rows.map((x, i) => ({ ...x, i })).filter((x) => x.i < 8 || x.me)
      .map((x) => `<div class="st-card${x.me ? ' me' : ''}" style="--team:${x.colour}"><i>${x.i + 1}</i><b>${esc(x.name)}</b><span>${x.points} pts</span></div>`).join('')}</div>`;
    const podium = d.podium.length === 3 ? `<div class="podium">${[1, 0, 2].map((i) => step(d.podium[i], i)).join('')}</div>` : '';
    const tables = `<div class="cr-two">${top('Drivers', d.standings.map((s) => ({ name: s.driver.name, points: s.points, me: s.driver.me, colour: s.driver.colours.accent })))}
      ${d.constructors.length ? top('Constructors', d.constructors.map((s) => ({ name: s.team.name, points: s.points, me: s.team === d.me.colours, colour: s.team.accent }))) : ''}</div>`;
    return `<h2>${esc(this.headline(r))}</h2><div class="cr-board"><div>${podium}
      <div class="cr-card on"><h3>${r.place ? `You finished P${r.place}` : 'You served a ban'}</h3>
        <p>Target: ${esc(this.goal(r.target, r.rival))}. <b class="${r.met ? 'cr-good' : 'cr-bad'}">${r.met ? 'Met' : 'Missed'}</b></p>
        <p>Against ${esc(this.nameOf(r.rival))}: ${s.ahead} – ${s.behind}${r.junior ? '' : ` · team trust ${change >= 0 ? '+' : ''}${change}`}</p></div>
      ${r.junior ? this.rivalryCard(c) : this.trustCard(s.trust)}</div><div>${tables}</div></div>
      <div class="menu-foot"><button data-act="home" class="primary">Continue ⏎</button></div>`;
  }


  /* ---------------------------------------------------------------- interview */

  /** What she asks depends on the last race, and so does what you can say. */
  private questions(r: RaceReport): { q: string; team: string; raise: string; down: string } {
    const mate = this.surname(r.rival);
    if (r.beatRival && r.met) return {
      q: `You beat ${mate} today. Is this your team now?`, team: 'The crew gave me a great car. This one is theirs.',
      raise: 'Get used to seeing me in front.', down: 'One good day. We keep working.',
    };
    if (r.met) return {
      q: `Target met, but ${mate} finished ahead. Are you happy?`, team: 'The team got what it needed. That comes first.',
      raise: `Not until I am ahead of ${mate}. Watch the next one.`, down: 'It is a long season.',
    };
    if (r.beatRival) return {
      q: `You finished ahead of ${mate} but missed the target. Is that enough?`, team: 'No. I will sit down with the engineers and find the rest.',
      raise: 'Next race we deliver. Write that down.', down: 'Some days that is all the car has.',
    };
    return {
      q: `${mate} finished ahead of you. What happened?`, team: 'The car was good. I will find the time with the team.',
      raise: 'Next race I will be ahead. Count on it.', down: 'One race. Let us not read too much into it.',
    };
  }

  private renderInterview(c: Career, r: RaceReport): string {
    const q = this.questions(r);
    const option = (key: number, answer: string, text: string, effect = '') =>
      `<button class="cr-answer" data-key="${key}" data-say="${answer}"><i>${key}</i><span>${esc(text)}${effect ? `<small>${effect}</small>` : ''}</span></button>`;
    let line = 'Got a minute for a quick post-race interview?';
    let options = option(1, 'yes', 'Sure, why not.') + option(2, 'skip', 'Sorry, in a hurry.') + option(3, 'angle', 'What\'s the angle?');
    if (this.talk === 'angle') {
      line = `Just you and ${this.surname(r.rival)}, and what comes next. Your team will be listening.`;
      options = option(1, 'yes', 'Sure, why not.') + option(2, 'skip', 'Sorry, in a hurry.');
    } else if (this.talk === 'question') {
      line = q.q;
      options = option(1, 'team', q.team, `Team first: trust +${INTERVIEW_TEAM_BONUS} now`)
        + option(2, 'raise', q.raise, `Raise the stakes: next race counts double, trust +${TRUST_STEP * 2} or -${TRUST_STEP * 2}`)
        + option(3, 'down', q.down, 'Play it down: next race does not move trust');
    } else if (this.talk === 'reply') {
      line = this.reply;
      options = option(1, 'done', 'Back to the garage.');
    }
    return `<div class="cr-iv">
      <img src="${import.meta.env.BASE_URL}assets/career-reporter.webp" alt="A TV reporter holding a microphone in the pit lane">
      <div class="cr-talk"><span class="cr-name">TV reporter</span><p class="cr-line">${esc(line)}</p>${options}
      <p class="cr-standing">Team trust ${storyOf(c).trust} / 100</p></div></div>`;
  }

  private say(what: string): void {
    const c = this.career;
    if (!c) return;
    if (what === 'yes') this.talk = 'question';
    else if (what === 'angle') this.talk = 'angle';
    else if (what === 'done') this.talk = 'invite';
    else {
      const next = answerInterview(c, what as InterviewAnswer);
      this.talk = what === 'skip' ? 'invite' : 'reply';
      this.reply = what === 'team' ? `Spoken like a team player. Trust is now ${storyOf(next).trust}.`
        : what === 'raise' ? 'A promise, on camera. The next race counts double.' : 'Keeping it calm. The next race will not move your trust.';
      this.set(next);
      return;
    }
    this.render();
  }

  /* ---------------------------------------------------------------- screens */

  private renderNew(): string {
    const d = this.draft;
    return `<h2>New career</h2>
      <div class="cr-board"><div class="mm-settings">
        <div class="menu-row"><div class="menu-label">Driver name</div><input data-f="name" maxlength="24" value="${esc(d.name)}"></div>
        <div class="menu-row"><div class="menu-label">AI difficulty</div><div class="seg" data-f="difficulty">${DIFFICULTIES.map((x) => `<button data-v="${x}" class="${x === d.difficulty ? 'on' : ''}">${DIFF_LABEL[x]}</button>`).join('')}</div></div>
        <div class="menu-row"><div class="menu-label">Laps per race<small>${LAPS_MIN} to ${LAPS_MAX}, changeable between rounds.</small></div>
          <input type="range" data-f="laps" min="${LAPS_MIN}" max="${LAPS_MAX}" value="${d.laps}"> <b data-laps>${d.laps}</b></div>
      </div>
      <div class="mm-settings"><div class="menu-row"><div class="menu-label">Season length<small>Races in each top-series season.</small></div>
        <div class="seg" data-f="rounds">${[5, 10, RACE_TRACKS.length].map((n) => `<button data-v="${n}" class="${n === d.rounds ? 'on' : ''}">${n === RACE_TRACKS.length ? `All ${n}` : n}</button>`).join('')}</div></div></div></div>
      <p>Choose a driver academy, then earn a Grand Prix seat in a three-race junior series. Finish ${JUNIOR_PASS_PLACE}th or better and teams will make you offers.</p>
      <div class="menu-foot"><button data-act="start" class="primary">Start career ⏎</button></div>`;
  }

  private renderAcademy(c: Career): string {
    const order = teamsByPace(c.teams);
    return `<h2>Choose your driver academy</h2>
      <p>The academy you pick decides which team always offers you a seat after the junior series.</p>
      <div class="mm-modes">${ACADEMIES.map((a) => `
        <button class="mm-mode-card cr-academy" data-academy="${a.id}" style="--team:${TEAMS[a.sisterTeam].accent}">${carPicture(a.sisterTeam)}<span class="mm-mode-tag">${TIER_LABEL[order.indexOf(a.sisterTeam) < 3 ? 'bottom' : 'lowmid'].toUpperCase()}</span>
          <strong>${esc(a.name)}</strong><small>Sister team: ${esc(TEAMS[a.sisterTeam].name)}</small></button>`).join('')}</div>`;
  }

  private renderOffers(c: Career): string {
    const first = c.season === 0;
    const cards = c.offers.map((o, i) => {
      const t = c.teams[o.team];
      const mates = f1Entrants(c).filter((d) => d.team === o.team).map((d) => `${esc(d.name)} (${pct(d.rating)})`);
      const accent = TEAMS[o.team].accent;
      return `<div class="cr-card cr-offer${o.sister || o.renewal ? ' on' : ''}">
        ${carPicture(o.team)}
        <h3><i style="background:${accent}"></i>${esc(TEAMS[o.team].name)}${o.sister ? ' · your academy\'s team' : ''}${o.renewal ? ' · renew' : ''}</h3>
        <span class="cr-tier">${TIER_LABEL[o.tier]}</span>
        <div class="cr-chips">${this.chip('Car', pct(t.carPace))}${this.chip('Reliability', pct(t.reliability))}${this.chip('Pit crew', pct(t.pitCrew))}</div>
        <p>Teammate: ${mates.join(' or ') || 'none'}</p>
        <button data-offer="${i}" class="cr-accept">Accept →</button></div>`;
    }).join('');
    return `<h2>${first ? 'Team offers' : `Contract renewal · season ${c.season}`}</h2>
      <p>${first ? 'Your junior results earned these seats.' : storyOf(c).trust < TRUST_DROPPED ? 'Your team lost faith and will not renew. Other teams have called.' : 'Your contract has ended. Renew or move.'} Teams with a slower car start further down the grid.</p><div class="cr-grid">${cards}</div>
      ${first ? '<p><button data-act="reject">Reject all offers and race the junior series again</button></p>' : ''}`;
  }

  private chip(label: string, value: string | number): string {
    return `<span class="cr-chip">${label} <b>${value}</b></span>`;
  }

  /** The highlighted card for the next race: title, circuit facts and outline, then the screen's own details. */
  private raceCard(title: string, track: TrackId | null, info: string): string {
    return `<div class="cr-card on">${track ? `<div class="cr-map">${trackMapSvg(track)}</div>` : ''}
      <h3>${esc(title)}</h3>${track ? `<p>${trackLengthKm(track)} km · ${TRACK_META[track].turns} turns</p>` : ''}${info}</div>`;
  }

  /* ---------------------------------------------------------------- hub */

  private hubData(c: Career): HubData {
    const junior = c.stage === 'junior';
    const ch = activeChampionship(c)!;
    const story = storyOf(c);
    const done = isComplete(ch);
    const entrants = junior ? juniorEntrants(c) : f1Entrants(c);
    const me: HubDriver = {
      name: c.player.name, team: junior ? this.juniorTeam(c, 'YOU') : TEAMS[c.player.team].name, colours: TEAMS[c.player.team],
      number: PLAYER_DRIVER.number, rating: pct((c.player.skill.pace + c.player.skill.consistency + c.player.skill.racecraft) / 3), me: true,
    };
    const others: HubDriver[] = entrants.map((d) => ({ name: d.name, team: teamNameOf(d), colours: TEAMS[d.team], number: d.number, rating: pct(d.rating), me: false }));
    const byCode = new Map<string, HubDriver>([['YOU', me], ...entrants.map((d, i): [string, HubDriver] => [d.code, others[i]])]);
    const rows = standings(ch);
    const mine = rows.findIndex((r) => r.code === 'YOU');
    const rivalId = rivalCode(c);
    const failed = junior && done && (juniorResult(c) ?? 0) > JUNIOR_PASS_PLACE;
    const banned = !junior && isBanned(c.player);
    const academy = ACADEMIES.find((a) => a.id === c.academy)?.name ?? 'Your academy';
    const why = `${academy} is paying for your junior races. Finish ${JUNIOR_PASS_PLACE}th or better overall and teams will offer you a seat.`;
    const notice = failed ? `No offers: you finished P${juniorResult(c)}, and teams wanted ${JUNIOR_PASS_PLACE}th or better.`
      : junior && done ? 'The teams have made their offers.' : junior && ch.round === 0 ? why : banned ? 'Banned: you miss this round.' : '';
    const action = failed ? { act: 'retry', label: 'Race the junior series again' } : junior && done ? { act: 'offers', label: 'See offers' }
      : done ? { act: 'season', label: 'Finish season' } : banned ? { act: 'serve', label: 'Serve the ban' } : { act: 'race', label: 'Go to race weekend' };
    const headline = story.last ? this.headline(story.last) : junior ? `A new name on the grid: ${c.player.name}` : `${c.player.name} joins ${me.team}`;
    const gap = mine < 0 ? 'No races yet'
      : mine === 0 ? `${rows[0].points} pts · ${rows[0].points - (rows[1]?.points ?? 0)} ahead` : `${rows[mine].points} pts · ${rows[0].points - rows[mine].points} behind`;
    const news = [
      { title: headline, lines: story.last ? [story.last.place ? `You finished P${story.last.place}.` : 'You served a ban.', `Target: ${this.goal(story.last.target, story.last.rival)}. ${story.last.met ? 'Met' : 'Missed'}.`] : [junior ? why : 'The season is about to start.'] },
      ...[...c.history].reverse().map((h) => ({
        title: `Season ${h.season}: ${this.nameOf(h.standings[0]?.code ?? 'YOU')} is champion`,
        lines: [`You finished P${h.playerPosition} with ${TEAMS[h.playerTeam].name}.`, ...h.moves.map((m) => this.moveText(m))],
      })),
    ];
    return {
      playerName: c.player.name, teamName: me.team,
      title: junior ? `Junior series${c.junior!.attempt > 1 ? ` · attempt ${c.junior!.attempt}` : ''}` : `Season ${c.season} · contract to season ${c.player.contract.endsSeason}`,
      junior, track: done ? null : (currentTrack(ch) as TrackId), round: ch.round,
      calendar: ch.calendar.map((track, i) => { const at = ch.results[i]?.order.indexOf('YOU') ?? -1; return { track, place: at < 0 ? null : at + 1 }; }),
      laps: c.laps, action, notice, me, rival: byCode.get(rivalId) ?? others[0], ahead: story.ahead, behind: story.behind,
      trust: junior ? null : story.trust,
      trustNote: junior ? `Top ${JUNIOR_PASS_PLACE}` : story.trust < TRUST_DROPPED ? 'No new contract at this level' : story.trust >= TRUST_LEAD ? 'You are lead driver' : `Lead driver from ${TRUST_LEAD}`,
      place: mine < 0 ? null : mine + 1, points: mine < 0 ? 0 : rows[mine].points, gapNote: gap, headline,
      podium: (ch.results[ch.round - 1]?.order.slice(0, 3) ?? []).map((code) => byCode.get(code) ?? me),
      standings: rows.map((r) => ({ driver: byCode.get(r.code) ?? me, points: r.points, wins: r.wins })),
      constructors: junior ? [] : careerConstructors(c).map((r) => ({ team: TEAMS[r.team], points: r.points })),
      drivers: [me, ...[...others].sort((a, b) => b.rating - a.rating)],
      news, licence: junior ? null : { points: licenceTotal(c.player), limit: LICENCE_BAN_AT },
    };
  }

  private moveText(move: string): string {
    return move.replace(/\b[A-Z][A-Z0-9]{2}\b/g, (code) => this.nameOf(code)).replace(/team (\d+)/, (_, i) => TEAMS[Number(i)]?.name ?? 'a team');
  }

  /* ---------------------------------------------------------------- events */

  private bind(): void {
    const $ = <T extends Element>(s: string) => this.el.querySelector<T>(s);
    const on = (s: string, fn: () => void) => $(s)?.addEventListener('click', fn);
    on('[data-act="back"]', () => { this.close(); this.onClose(); });
    this.el.querySelectorAll<HTMLButtonElement>('[data-say]').forEach((b) => b.addEventListener('click', () => this.say(b.dataset.say as string)));
    this.el.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => { this.tab = b.dataset.tab as HubTab; this.render(); }));
    this.el.querySelectorAll<HTMLButtonElement>('[data-laps-step]').forEach((b) => b.addEventListener('click', () => {
      if (this.career) this.set(setLaps(this.career, this.career.laps + Number(b.dataset.lapsStep)));
    }));
    on('[data-act="start"]', () => this.start());
    on('[data-act="race"]', () => { if (this.career && this.onWeekend(this.career)) { this.step = 'weekend'; this.render(); } });
    on('[data-act="practice"]', () => { if (this.career) this.onPractice(this.career); });
    on('[data-act="grid"]', () => { this.step = 'home'; if (this.career) this.onRace(this.career); });
    on('[data-act="home"]', () => { this.step = 'home'; this.render(); });
    on('[data-act="offers"]', () => this.apply((c) => finishJunior(c)));
    on('[data-act="retry"]', () => this.apply((c) => retryJunior(c, RACE_TRACKS)));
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
    this.el.querySelectorAll<HTMLButtonElement>('.seg[data-f="rounds"] button').forEach((b) => b.addEventListener('click', () => { this.draft.rounds = Number(b.dataset.v); this.render(); }));
    $<HTMLInputElement>('input[data-f="name"]')?.addEventListener('input', (e) => { this.draft.name = (e.target as HTMLInputElement).value; });
    $<HTMLInputElement>('input[data-f="laps"]')?.addEventListener('input', (e) => {
      this.draft.laps = Number((e.target as HTMLInputElement).value);
      const out = $('[data-laps]'); if (out) out.textContent = String(this.draft.laps);
    });
    $<HTMLInputElement>('.career-import input')?.addEventListener('change', (e) => void this.importFile(e.target as HTMLInputElement));
  }

  private apply(fn: (c: Career) => Career): void {
    if (!this.career) return;
    try { this.set(fn(this.career)); } catch (e) { this.note = e instanceof Error ? e.message : 'That action is not possible now.'; this.render(); }
  }

  private start(): void {
    const d = this.draft;
    this.set(newCareer({ seed: (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0, name: d.name, difficulty: d.difficulty, laps: d.laps, rounds: d.rounds, now: Date.now() }));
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
