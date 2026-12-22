import { Rng } from '../math/rng';
import type { TrackId } from '../factory';
import {
  isComplete, newChampionship, recordRound as recordChampionshipRound, sanitizeChampionship, standings,
  type Championship,
} from '../race/championship';
import { AI_DRIVERS, WINK_NAMES, TEAMS, type Difficulty } from '../race/roster';
import { PENALTY_MODES, type PenaltyKind, type PenaltyMode } from '../race/stewards';
import { defaultWeekend, type WeekendSettings } from '../race/weekend';

/**
 * Career mode: pure data and rules (no DOM, no storage, no frame-loop work). See docs/design/CAREER.md.
 *
 * Flow: academy choice -> junior series (3 races, all count) -> up to 3 team offers (accept one, or reject
 * all and race the junior series again) -> F1 seasons for as long as the player wants. Every random draw
 * comes from `seed` plus the season / attempt, so a reload cannot re-roll anything.
 *
 * Every function returns a new Career and leaves its input untouched; bad input throws before anything changes.
 */
export const CAREER_VERSION = 1;
export const LAPS_MIN = 5;
export const LAPS_MAX = 20;
/** The longest top-series season: once round every circuit. */
export const ROUNDS_MAX = 18;
export const JUNIOR_RACES = 3;
export const JUNIOR_OPPONENTS = 9;
/** Overall place in the junior series needed for any team to make an offer. */
export const JUNIOR_PASS_PLACE = 6;
export const MAX_OFFERS = 3;
/** Licence (penalty) points: 12 within the last 12 recorded rounds is a one-round ban. */
export const LICENCE_WINDOW = 12;
export const LICENCE_BAN_AT = 12;
/** Points the player is left with after serving a ban. */
export const LICENCE_AFTER_BAN = 6;
const PLAYER = 'YOU';

export type Stage = 'academy' | 'junior' | 'offer' | 'f1';
export const STAGES: readonly Stage[] = ['academy', 'junior', 'offer', 'f1'];
export type Tier = 'bottom' | 'lowmid' | 'mid' | 'top';

/** An academy leads to its sister team, as in real F1. Names are invented; the mapping is data. */
export interface Academy { id: string; name: string; sisterTeam: number }
import { INTERVIEW_EVERY, TRUST_DROPPED, TRUST_LEAD, afterRace, answerStory, passPracticeStory, newStory, sanitizeStory, targetFor, type InterviewAnswer, type Story, type TargetKind } from './story';

export const ACADEMIES: readonly Academy[] = [
  { id: 'vortex', name: 'Vortex Young Drivers', sisterTeam: 9 },
  { id: 'solaris', name: 'Solaris Junior Programme', sisterTeam: 8 },
  { id: 'nordwind', name: 'Nordwind Talent Squad', sisterTeam: 6 },
  { id: 'halcyon', name: 'Halcyon Futures', sisterTeam: 4 },
  { id: 'rushform', name: 'RUSHFORM Academy', sisterTeam: 7 },
].map((a) => WINK_NAMES ? { ...a, name: `${TEAMS[a.sisterTeam].name} Academy` } : a);

export { PRACTICE_BONUS } from './story';
export { INTERVIEW_EVERY, INTERVIEW_TEAM_BONUS, TRUST_DROPPED, TRUST_LEAD, TRUST_STEP, type InterviewAnswer, type Stake, type RaceReport, type Story, type TargetKind } from './story';

export interface PlayerSkill { pace: number; consistency: number; racecraft: number }
export interface Contract { team: number; endsSeason: number; role: 'first' | 'second' }
export interface PlayerState {
  name: string;
  skill: PlayerSkill;
  /** Team index in TEAMS. Before the first offer the player holds the RUSHFORM seat (0), which is vacated on accepting. */
  team: number;
  contract: Contract;
  /** 0..100. */
  reputation: number;
  /** Licence points earned in each of the last LICENCE_WINDOW recorded rounds (oldest first). */
  licenceLog: number[];
}
export interface TeamState { id: string; index: number; carPace: number; reliability: number; pitCrew: number; budget: number }
export interface DriverState { code: string; rating: number; team: number; age: number; contractEnds: number }
export interface JuniorDriver { code: string; rating: number }
export interface JuniorState { attempt: number; field: JuniorDriver[]; championship: Championship }
export interface Offer { team: number; tier: Tier; sister: boolean; renewal: boolean }
export interface SeasonSummary {
  season: number;
  standings: { code: string; points: number }[];
  playerPosition: number;
  playerTeam: number;
  constructors: { team: number; points: number }[];
  moves: string[];
}

export interface Career {
  version: 1;
  id: string;
  /** Display only (never used by the simulation). */
  createdAt: number;
  seed: number;
  difficulty: Difficulty;
  penalties: PenaltyMode;
  /** Laps per round, LAPS_MIN..LAPS_MAX (the player's choice; WeekendSettings only allows fixed lap counts). */
  laps: number;
  /** Rounds per F1 season. */
  rounds: number;
  stage: Stage;
  academy: string | null;
  junior: JuniorState | null;
  offers: Offer[];
  /** 0 until the first offer is accepted, then 1-based. */
  season: number;
  player: PlayerState;
  teams: TeamState[];
  drivers: DriverState[];
  championship: Championship | null;
  history: SeasonSummary[];
  /** Counter for generated rookie codes. */
  rookies: number;
  /** Rival, targets and team trust. Missing in careers saved before the story existed. */
  story?: Story;
}

const DIFFICULTY_LIST: readonly Difficulty[] = ['easy', 'medium', 'hard', 'expert'];
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, c: number): number =>
  ((Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x85ebca6b, 0xc2b2ae35) ^ Math.imul((c | 0) + 1, 0x27d4eb2f)) >>> 0);
const rngFor = (c: Career, salt: number, extra = 0): Rng => new Rng(mix(c.seed, salt, extra));

export interface NewCareerOptions {
  seed: number;
  name?: string;
  difficulty?: Difficulty;
  penalties?: PenaltyMode;
  laps?: number;
  rounds?: number;
  /** Date.now() for display; passed in so this stays pure. */
  now?: number;
}

export function newCareer(o: NewCareerOptions): Career {
  const seed = Math.trunc(o.seed) >>> 0;
  const teams: TeamState[] = TEAMS.map((t, index) => {
    const mates = AI_DRIVERS.filter((d) => d.team === index);
    const carPace = mates.length ? mates.reduce((s, d) => s + d.rating, 0) / mates.length : 0.7;
    const r = new Rng(mix(seed, 11, index));
    return { id: t.id, index, carPace, reliability: 0.9 + 0.08 * r.next(), pitCrew: 0.5 + 0.4 * r.next(), budget: carPace };
  });
  const drivers: DriverState[] = AI_DRIVERS.map((d) => {
    const r = new Rng(mix(seed, 23, d.number));
    return { code: d.code, rating: d.rating, team: d.team, age: 20 + Math.floor(r.next() * 17), contractEnds: 1 + Math.floor(r.next() * 3) };
  });
  return {
    version: CAREER_VERSION,
    id: 'career-' + seed.toString(36),
    createdAt: o.now ?? 0,
    seed,
    difficulty: o.difficulty ?? 'medium',
    penalties: o.penalties ?? 'standard',
    laps: clampLaps(o.laps ?? 5),
    rounds: clamp(Math.trunc(o.rounds ?? 5), 3, ROUNDS_MAX),
    stage: 'academy',
    academy: null,
    junior: null,
    offers: [],
    season: 0,
    player: {
      name: (o.name ?? 'You').trim().slice(0, 24) || 'You',
      skill: { pace: 0.5, consistency: 0.5, racecraft: 0.5 },
      team: 0,
      contract: { team: 0, endsSeason: 0, role: 'second' },
      reputation: 20,
      licenceLog: [],
    },
    teams,
    drivers,
    championship: null,
    history: [],
    story: newStory(),
    rookies: 0,
  };
}

export function clampLaps(laps: number): number {
  return Number.isFinite(laps) ? clamp(Math.round(laps), LAPS_MIN, LAPS_MAX) : LAPS_MIN;
}

/** Laps can be changed any time between rounds. */
export function setLaps(c: Career, laps: number): Career { return { ...c, laps: clampLaps(laps) }; }

/* ------------------------------------------------------------------ helpers */

/** Team indices from the slowest car to the fastest (ties by index). */
export function teamsByPace(teams: readonly TeamState[]): number[] {
  return [...teams].sort((a, b) => a.carPace - b.carPace || a.index - b.index).map((t) => t.index);
}

export function tierOf(rank: number): Tier { return rank < 3 ? 'bottom' : rank < 6 ? 'lowmid' : rank < 8 ? 'mid' : 'top'; }

function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function pickTracks(tracks: readonly TrackId[], n: number, rng: Rng): TrackId[] {
  if (!tracks.length) throw new Error('career needs at least one circuit');
  const out: TrackId[] = [];
  while (out.length < n) out.push(...shuffled(tracks, rng));
  return out.slice(0, n);
}

function settingsFor(c: Career, opponents: number): WeekendSettings {
  return { ...defaultWeekend(), opponents, difficulty: c.difficulty, penalties: c.penalties };
}

/** Weekend settings for the round about to be raced (with the player's lap choice applied). */
export function roundSettings(c: Career): WeekendSettings {
  const ch = activeChampionship(c);
  if (!ch) throw new Error('no round to race in this stage');
  return { ...ch.settings, laps: c.laps };
}

export function activeChampionship(c: Career): Championship | null {
  return c.stage === 'junior' ? c.junior?.championship ?? null : c.stage === 'f1' ? c.championship : null;
}

/* ------------------------------------------------------------------ licence points */

/** Licence points for a steward penalty: small time penalties 1, bigger ones and drive-throughs 2, stop-go 3. */
export function licencePointsFor(p: { kind: PenaltyKind; seconds: number }): number {
  if (p.kind === 'stopgo') return 3;
  if (p.kind === 'drivethrough') return 2;
  return p.seconds <= 5 ? 1 : 2;
}

export const licenceTotal = (p: PlayerState): number => p.licenceLog.slice(-LICENCE_WINDOW).reduce((s, v) => s + v, 0);
export const isBanned = (p: PlayerState): boolean => licenceTotal(p) >= LICENCE_BAN_AT;

/* ------------------------------------------------------------------ academy and junior series */

export function chooseAcademy(c: Career, academyId: string, tracks: readonly TrackId[]): Career {
  if (c.stage !== 'academy') throw new Error('academy already chosen');
  if (!ACADEMIES.some((a) => a.id === academyId)) throw new Error('unknown academy ' + academyId);
  return { ...c, academy: academyId, stage: 'junior', junior: newJunior(c, 1, tracks) };
}

function newJunior(c: Career, attempt: number, tracks: readonly TrackId[]): JuniorState {
  const r = new Rng(mix(c.seed, 101, attempt));
  const field: JuniorDriver[] = Array.from({ length: JUNIOR_OPPONENTS }, (_, i) => ({
    code: 'J' + String(i + 1).padStart(2, '0'),
    rating: 0.35 + 0.55 * r.next(),
  }));
  const calendar = pickTracks(tracks, JUNIOR_RACES, new Rng(mix(c.seed, 103, attempt)));
  return { attempt, field, championship: newChampionship(settingsFor(c, JUNIOR_OPPONENTS), calendar) };
}

/** Player's place (1-based) in a championship; last if the player has no result. */
function playerPlace(ch: Championship): number {
  const s = standings(ch);
  const i = s.findIndex((r) => r.code === PLAYER);
  return i < 0 ? s.length + 1 : i + 1;
}

/** The player's overall place once all junior races are run, otherwise null. */
export function juniorResult(c: Career): number | null {
  return c.stage === 'junior' && c.junior && isComplete(c.junior.championship) ? playerPlace(c.junior.championship) : null;
}

/** No team made an offer: run the junior series again, with a new field and calendar. */
export function retryJunior(c: Career, tracks: readonly TrackId[]): Career {
  const place = juniorResult(c);
  if (place === null || place <= JUNIOR_PASS_PLACE) throw new Error('the junior series is not there to be repeated');
  return { ...c, junior: newJunior(c, c.junior!.attempt + 1, tracks), story: newStory() };
}

/** After the third junior race: work out the offers and move to the offer stage. */
export function finishJunior(c: Career): Career {
  if (c.stage !== 'junior' || !c.junior) throw new Error('not in the junior series');
  if (!isComplete(c.junior.championship)) throw new Error('junior series not finished');
  const academy = ACADEMIES.find((a) => a.id === c.academy);
  if (!academy) throw new Error('no academy');
  const place = playerPlace(c.junior.championship);
  if (place > JUNIOR_PASS_PLACE) throw new Error('no team makes an offer below the pass place');
  return { ...c, stage: 'offer', offers: juniorOffers(c, place, academy.sisterTeam) };
}

/**
 * Up to three offers from the bottom and low-midfield teams. A good junior result (top 3) draws low-midfield
 * teams, an average one (4-6) two of those and a bottom team, and below that nobody calls. When there are offers,
 * the academy's sister team is always among them.
 */
export function juniorOffers(c: Career, place: number, sisterTeam: number): Offer[] {
  if (place > JUNIOR_PASS_PLACE) return [];
  const order = teamsByPace(c.teams);
  const rng = new Rng(mix(c.seed, 107, c.junior?.attempt ?? 1));
  const bottom = shuffled(order.slice(0, 3), rng);
  const lowmid = shuffled(order.slice(3, 6), rng);
  let picks: number[];
  if (place <= 3) {
    picks = lowmid.slice(0, 3);
    if (!picks.includes(sisterTeam)) picks[MAX_OFFERS - 1] = sisterTeam;
  } else {
    // 4th to 6th: always worse than a top-3 result, whichever kind of team the academy's sister is.
    const other = (teams: number[]) => teams.find((t) => t !== sisterTeam) as number;
    picks = bottom.includes(sisterTeam) ? [lowmid[0], sisterTeam, other(bottom)] : [sisterTeam, other(lowmid), bottom[0]];
  }
  return picks.map((team) => ({ team, tier: tierOf(order.indexOf(team)), sister: team === sisterTeam, renewal: false }));
}

/** Reject every junior offer: the player races the junior series again (a new field, a new calendar). */
export function rejectAllOffers(c: Career, tracks: readonly TrackId[]): Career {
  if (c.stage !== 'offer' || c.season !== 0 || !c.junior) throw new Error('only the first offers can be rejected as a set');
  return { ...c, stage: 'junior', offers: [], junior: newJunior(c, c.junior.attempt + 1, tracks), story: newStory() };
}

/* ------------------------------------------------------------------ rival, targets */

export const storyOf = (c: Career): Story => c.story ?? newStory();

/** The driver to beat: your teammate, or in the juniors the rival of this series. */
export function rivalCode(c: Career): string {
  if (c.stage === 'junior' && c.junior) {
    const byRating = [...c.junior.field].sort((a, b) => b.rating - a.rating || a.code.localeCompare(b.code));
    return byRating[2].code; // a front runner, but not the favourite
  }
  return c.drivers.find((d) => d.team === c.player.team)?.code ?? c.drivers[0].code;
}

/** What is asked of the player in the next race. */
export function raceTarget(c: Career): TargetKind {
  return c.stage === 'junior' ? 'mate' : targetFor(teamsByPace(c.teams).indexOf(c.player.team));
}

function withStory(before: Career, after: Career, rows: readonly { code: string }[], sat: boolean): Career {
  const rival = rivalCode(before);
  const mine = sat ? -1 : rows.findIndex((r) => r.code === PLAYER);
  const theirs = rows.findIndex((r) => r.code === rival);
  const story = afterRace(storyOf(before), {
    junior: before.stage === 'junior', place: mine + 1, rival,
    beatRival: mine >= 0 && (theirs < 0 || mine < theirs), target: raceTarget(before),
  });
  const role = before.stage === 'f1' && story.trust >= TRUST_LEAD ? 'first' : 'second';
  // The reporter turns up mid-season only: after the last round there is no next race to talk about.
  const ch = before.stage === 'f1' && !sat ? after.championship : null;
  const ask = !!ch && ch.round % INTERVIEW_EVERY === 0 && !isComplete(ch);
  return { ...after, story: { ...story, ask }, player: { ...after.player, contract: { ...after.player.contract, role } } };
}

const roundKey = (c: Career): string => `${c.season}:${activeChampionship(c)?.round ?? 0}`;
export const practiceDone = (c: Career): boolean => storyOf(c).practice === roundKey(c);
/** The practice goal of the coming round has been met. */
export function passPractice(c: Career): Career {
  const story = passPracticeStory(storyOf(c), roundKey(c), c.stage === 'junior');
  const role = c.stage === 'f1' && story.trust >= TRUST_LEAD ? 'first' : c.player.contract.role;
  return { ...c, story, player: { ...c.player, contract: { ...c.player.contract, role } } };
}

/** Answer, or decline, the reporter. */
export function answerInterview(c: Career, answer: InterviewAnswer): Career {
  const story = answerStory(storyOf(c), answer);
  const role = story.trust >= TRUST_LEAD ? 'first' : 'second';
  return { ...c, story, player: { ...c.player, contract: { ...c.player.contract, role } } };
}

/* ------------------------------------------------------------------ offers, joining a team */

/**
 * Accept an offer. The new team's weaker driver moves to the seat the player leaves, so every team keeps
 * two drivers. Starts the season (the first F1 season after the junior series).
 */
export function acceptOffer(c: Career, index: number, tracks: readonly TrackId[]): Career {
  if (c.stage !== 'offer') throw new Error('no offers to accept');
  const offer = c.offers[index];
  if (!offer) throw new Error('no such offer');
  const season = c.season === 0 ? 1 : c.season;
  let drivers = c.drivers;
  const from = c.player.team;
  if (offer.team !== from) {
    const mates = c.drivers.filter((d) => d.team === offer.team);
    const weaker = [...mates].sort((a, b) => a.rating - b.rating || a.code.localeCompare(b.code))[0];
    if (!weaker) throw new Error('team has no drivers');
    drivers = c.drivers.map((d) => (d.code === weaker.code ? { ...d, team: from } : d));
  }
  const next: Career = {
    ...c, drivers, offers: [], season,
    player: { ...c.player, team: offer.team, contract: { team: offer.team, endsSeason: season + 1, role: 'second' } },
  };
  // A new team judges you afresh; a renewal keeps what you have built.
  const story = c.season === 0 || offer.team !== from ? newStory() : storyOf(c);
  return startSeason({ ...next, story }, tracks);
}

/** Offers at the end of a contract: a renewal, plus teams around the level the player's reputation earns. */
export function seasonOffers(c: Career): Offer[] {
  const order = teamsByPace(c.teams);
  const trust = storyOf(c).trust;
  // A lead driver is noticed further up the grid; a driver the team has lost faith in gets no renewal.
  const standing = c.player.reputation + (trust >= TRUST_LEAD ? 10 : 0);
  const target = Math.round(clamp(standing, 0, 100) / 100 * (order.length - 1));
  const dropped = trust < TRUST_DROPPED;
  const picks: number[] = dropped ? [] : [c.player.team];
  for (let d = 0; picks.length < MAX_OFFERS && d < order.length; d++) {
    for (const rank of d === 0 ? [target] : [target + d, target - d]) {
      const team = order[rank];
      if (team !== undefined && !picks.includes(team) && !(dropped && team === c.player.team) && picks.length < MAX_OFFERS) picks.push(team);
    }
  }
  return picks.map((team) => ({ team, tier: tierOf(order.indexOf(team)), sister: false, renewal: team === c.player.team }));
}

/* ------------------------------------------------------------------ season loop */

/** Begin the F1 season `c.season` with a seeded calendar of `c.rounds` circuits. */
export function startSeason(c: Career, tracks: readonly TrackId[]): Career {
  if (c.season < 1) throw new Error('no season to start');
  const calendar = pickTracks(tracks, c.rounds, new Rng(mix(c.seed, 109, c.season)));
  return { ...c, stage: 'f1', offers: [], championship: newChampionship(settingsFor(c, 19), calendar), story: { ...storyOf(c), ahead: 0, behind: 0, last: null, ask: false, stake: 1 } };
}

export interface RoundInfo {
  /** Steward penalties the player received this round. */
  penalties?: readonly { kind: PenaltyKind; seconds: number }[];
  /** Player's best lap divided by the AI reference lap (below 1 = faster). Optional. */
  bestLapRatio?: number;
}

/** Record the result of the round just raced (rows in finishing order, with points). */
export function recordRound(c: Career, rows: readonly { code: string; points: number }[], info: RoundInfo = {}): Career {
  const ch = activeChampionship(c);
  if (!ch) throw new Error('no round in progress');
  if (isBanned(c.player)) throw new Error('banned: use skipBannedRound');
  const next = recordChampionshipRound(ch, rows);
  const points = (info.penalties ?? []).reduce((s, p) => s + licencePointsFor(p), 0);
  const idx = rows.findIndex((r) => r.code === PLAYER);
  const actual = idx < 0 ? rows.length + 1 : idx + 1;
  const expected = c.stage === 'f1' ? expectedPlace(c) : (rows.length + 1) / 2;
  return withStory(c, withProgress({ ...c, ...putChampionship(c, next) }, { expected, actual, points, bestLapRatio: info.bestLapRatio }), rows, false);
}

/** A banned player misses the round: the AI result stands in (rows must not list the player). Points drop to LICENCE_AFTER_BAN. */
export function skipBannedRound(c: Career, rows: readonly { code: string; points: number }[]): Career {
  const ch = activeChampionship(c);
  if (!ch) throw new Error('no round in progress');
  if (!isBanned(c.player)) throw new Error('player is not banned');
  if (rows.some((r) => r.code === PLAYER)) throw new Error('banned player cannot be in the result');
  const next = recordChampionshipRound(ch, rows);
  return withStory(c, { ...c, ...putChampionship(c, next), player: { ...c.player, licenceLog: [LICENCE_AFTER_BAN] } }, rows, true);
}

function putChampionship(c: Career, ch: Championship): Partial<Career> {
  return c.stage === 'junior' && c.junior ? { junior: { ...c.junior, championship: ch } } : { championship: ch };
}

/** Where the player is expected to finish (1-based) from the car: two cars per team, the slowest team last. */
export function expectedPlace(c: Career): number {
  const order = teamsByPace(c.teams);
  const rank = order.length - 1 - order.indexOf(c.player.team);
  return rank * 2 + 1.5;
}

export interface ProgressInput { expected: number; actual: number; points: number; bestLapRatio?: number }
const STEP = 0.02;

/** Pure: new skill and reputation after a round. Each skill moves at most +-0.02 a round. */
export function progressPlayer(p: PlayerState, i: ProgressInput): PlayerState {
  const racecraft = clamp(p.skill.racecraft + clamp((i.expected - i.actual) / 20 * STEP * 2, -STEP, STEP), 0, 1);
  const consistency = clamp(p.skill.consistency + clamp(i.points === 0 ? 0.005 : -0.005 * i.points, -STEP, STEP), 0, 1);
  const pace = i.bestLapRatio === undefined ? p.skill.pace : clamp(p.skill.pace + clamp((1 - i.bestLapRatio) * 0.5, -STEP, STEP), 0, 1);
  const reputation = clamp(p.reputation + clamp((i.expected - i.actual) * 0.5, -3, 3) - i.points, 0, 100);
  return { ...p, skill: { pace, consistency, racecraft }, reputation, licenceLog: [...p.licenceLog, i.points].slice(-LICENCE_WINDOW) };
}

function withProgress(c: Career, i: ProgressInput): Career { return { ...c, player: progressPlayer(c.player, i) }; }

/** Constructors' standings from the career's own driver-to-team map (the fixed roster map would misplace the player). */
export function careerConstructors(c: Career, ch: Championship | null = c.championship): { team: number; points: number }[] {
  const teamOf = new Map<string, number>(c.drivers.map((d) => [d.code, d.team]));
  teamOf.set(PLAYER, c.player.team);
  const pts = new Map<number, number>(c.teams.map((t) => [t.index, 0]));
  for (const round of ch?.results ?? []) {
    for (const [code, p] of Object.entries(round.points)) {
      const t = teamOf.get(code);
      if (t !== undefined) pts.set(t, (pts.get(t) ?? 0) + p);
    }
  }
  return [...pts.entries()].map(([team, points]) => ({ team, points })).sort((a, b) => b.points - a.points || a.team - b.team);
}

/**
 * End of the season: record the summary, move the cars (budget from the constructors' place plus a seeded term),
 * age the drivers (retirements are replaced by rookies in the same seat), renew AI contracts, and either start the
 * next season or, when the player's contract has run out, go to the offer stage.
 */
export function finishSeason(c: Career, tracks: readonly TrackId[]): Career {
  const ch = c.championship;
  if (c.stage !== 'f1' || !ch) throw new Error('no season in progress');
  if (!isComplete(ch)) throw new Error('season not finished');
  const constructors = careerConstructors(c);
  const rng = rngFor(c, 211, c.season);
  const moves: string[] = [];

  const teams = c.teams.map((t) => {
    const pos = constructors.findIndex((r) => r.team === t.index);
    const budget = 1 - pos / (c.teams.length - 1);
    const carPace = clamp(t.carPace + (budget - 0.5) * 0.04 + (0.7 - t.carPace) * 0.1 + rng.range(-0.03, 0.03), 0.3, 1);
    return { ...t, budget, carPace, reliability: clamp(t.reliability + rng.range(-0.01, 0.01), 0.8, 0.99) };
  });

  let rookies = c.rookies;
  const drivers = c.drivers.map((d) => {
    const age = d.age + 1;
    const drift = (age < 28 ? 0.02 : age > 32 ? -0.02 : 0) + rng.range(-0.02, 0.02);
    const retire = age >= 41 || (age >= 36 && rng.next() < (age - 35) * 0.2);
    if (retire) {
      const code = 'NPQRSTUVWXYZ'[Math.floor(rookies / 100) % 12] + String(rookies % 100).padStart(2, '0');
      rookies++;
      moves.push(`${d.code} retires; ${code} joins team ${d.team}`);
      return { code, rating: 0.45 + 0.25 * rng.next(), team: d.team, age: 19 + Math.floor(rng.next() * 3), contractEnds: c.season + 1 + Math.floor(rng.next() * 3) };
    }
    const renew = d.contractEnds <= c.season;
    return { ...d, age, rating: clamp(d.rating + drift, 0.3, 1), contractEnds: renew ? c.season + 1 + Math.floor(rng.next() * 3) : d.contractEnds };
  });

  const s = standings(ch);
  const summary: SeasonSummary = {
    season: c.season,
    standings: s.slice(0, 10).map((r) => ({ code: r.code, points: r.points })),
    playerPosition: playerPlace(ch),
    playerTeam: c.player.team,
    constructors: constructors.slice(0, 3),
    moves,
  };
  const next: Career = { ...c, teams, drivers, rookies, history: [...c.history, summary], season: c.season + 1, championship: null };
  if (next.player.contract.endsSeason < next.season) return { ...next, stage: 'offer', offers: seasonOffers(next) };
  return startSeason(next, tracks);
}

/* ------------------------------------------------------------------ validation */

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const int = (v: unknown, lo: number, hi: number): v is number => finite(v) && Number.isInteger(v) && v >= lo && v <= hi;
const unit = (v: unknown): v is number => finite(v) && v >= 0 && v <= 1;

/**
 * Validate a stored career: structure, ranges, and the invariants the rules rely on (10 teams, 19 AI drivers with
 * unique codes, exactly two drivers per team counting the player). Returns null if unusable.
 */
export function sanitizeCareer(raw: unknown, isTrack: (v: unknown) => v is TrackId): Career | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Career>;
  if (r.version !== CAREER_VERSION || typeof r.id !== 'string' || !r.id || r.id.length > 64) return null;
  if (!finite(r.createdAt) || !int(r.seed, 0, 0xffffffff)) return null;
  if (!DIFFICULTY_LIST.includes(r.difficulty as Difficulty) || !PENALTY_MODES.includes(r.penalties as PenaltyMode)) return null;
  if (!int(r.laps, LAPS_MIN, LAPS_MAX) || !int(r.rounds, 3, ROUNDS_MAX) || !STAGES.includes(r.stage as Stage)) return null;
  if (!int(r.season, 0, 10000) || !int(r.rookies, 0, 1199)) return null;
  if (r.academy !== null && !ACADEMIES.some((a) => a.id === r.academy)) return null;

  const p = r.player;
  if (!p || typeof p.name !== 'string' || p.name.length > 24 || !p.skill || !unit(p.skill.pace) || !unit(p.skill.consistency) || !unit(p.skill.racecraft)) return null;
  if (!int(p.team, 0, TEAMS.length - 1) || !finite(p.reputation) || p.reputation < 0 || p.reputation > 100) return null;
  if (!Array.isArray(p.licenceLog) || p.licenceLog.length > LICENCE_WINDOW || !p.licenceLog.every((v) => int(v, 0, 100))) return null;
  const k = p.contract;
  if (!k || !int(k.team, 0, TEAMS.length - 1) || !int(k.endsSeason, 0, 10000) || (k.role !== 'first' && k.role !== 'second')) return null;

  if (!Array.isArray(r.teams) || r.teams.length !== TEAMS.length) return null;
  for (let i = 0; i < r.teams.length; i++) {
    const t = r.teams[i];
    if (!t || t.index !== i || t.id !== TEAMS[i].id || !unit(t.carPace) || !unit(t.reliability) || !unit(t.pitCrew) || !unit(t.budget)) return null;
  }
  if (!Array.isArray(r.drivers) || r.drivers.length !== AI_DRIVERS.length) return null;
  const codes = new Set<string>([PLAYER]);
  const perTeam = new Array<number>(TEAMS.length).fill(0);
  perTeam[p.team]++;
  for (const d of r.drivers) {
    if (!d || typeof d.code !== 'string' || !/^[A-Z0-9]{3}$/.test(d.code) || codes.has(d.code)) return null;
    if (!unit(d.rating) || !int(d.age, 16, 60) || !int(d.team, 0, TEAMS.length - 1) || !int(d.contractEnds, 0, 10000)) return null;
    codes.add(d.code);
    perTeam[d.team]++;
  }
  if (perTeam.some((n) => n !== 2)) return null;

  const sanitized = (v: unknown): Championship | null => sanitizeChampionship(v, isTrack);
  let junior: JuniorState | null = null;
  if (r.junior !== null) {
    const j = r.junior;
    if (!j || !int(j.attempt, 1, 1000) || !Array.isArray(j.field) || j.field.length !== JUNIOR_OPPONENTS) return null;
    if (!j.field.every((d) => d && typeof d.code === 'string' && /^J\d\d$/.test(d.code) && unit(d.rating))) return null;
    const ch = sanitized(j.championship);
    if (!ch || ch.calendar.length !== JUNIOR_RACES) return null;
    junior = { attempt: j.attempt, field: j.field.map((d) => ({ code: d.code, rating: d.rating })), championship: ch };
  }
  let championship: Championship | null = null;
  if (r.championship !== null) {
    championship = sanitized(r.championship);
    if (!championship) return null;
  }
  if (!Array.isArray(r.offers) || r.offers.length > MAX_OFFERS) return null;
  for (const o of r.offers) {
    if (!o || !int(o.team, 0, TEAMS.length - 1) || typeof o.sister !== 'boolean' || typeof o.renewal !== 'boolean' || !['bottom', 'lowmid', 'mid', 'top'].includes(o.tier)) return null;
  }
  if (!Array.isArray(r.history) || r.history.length > 1000) return null;

  // Stage consistency: what each stage needs to be present.
  if (r.stage === 'junior' && !junior) return null;
  if (r.stage === 'f1' && (!championship || r.season < 1)) return null;
  if (r.stage === 'offer' && !r.offers.length) return null;
  if (r.stage === 'academy' && (r.academy !== null || junior)) return null;

  return {
    story: sanitizeStory(r.story),
    version: CAREER_VERSION, id: r.id, createdAt: r.createdAt, seed: r.seed, difficulty: r.difficulty as Difficulty,
    penalties: r.penalties as PenaltyMode, laps: r.laps, rounds: r.rounds, stage: r.stage as Stage, academy: r.academy ?? null,
    junior, offers: r.offers.map((o) => ({ team: o.team, tier: o.tier, sister: o.sister, renewal: o.renewal })), season: r.season,
    player: {
      name: p.name, skill: { pace: p.skill.pace, consistency: p.skill.consistency, racecraft: p.skill.racecraft },
      team: p.team, contract: { team: k.team, endsSeason: k.endsSeason, role: k.role }, reputation: p.reputation, licenceLog: [...p.licenceLog],
    },
    teams: r.teams.map((t) => ({ id: t.id, index: t.index, carPace: t.carPace, reliability: t.reliability, pitCrew: t.pitCrew, budget: t.budget })),
    drivers: r.drivers.map((d) => ({ code: d.code, rating: d.rating, team: d.team, age: d.age, contractEnds: d.contractEnds })),
    championship,
    history: r.history as SeasonSummary[],
    rookies: r.rookies,
  };
}
