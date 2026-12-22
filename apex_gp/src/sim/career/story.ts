/**
 * The career's story state: the rival (your teammate, or one junior), the target set before each race, team trust
 * and what the last race changed. Pure rules; the words shown to the player live in ui/careerUi.
 */
export const TRUST_START = 50;
export const TRUST_STEP = 6;
/** Below this the team does not renew your contract. */
export const TRUST_DROPPED = 35;
/** From this you are the lead driver. */
export const TRUST_LEAD = 70;

/** 'mate': finish ahead of your rival. 'top10' / 'top5': finish in that range. */
export type TargetKind = 'mate' | 'top10' | 'top5';

/** What meeting the practice goal adds to trust, once a round. */
export const PRACTICE_BONUS = 2;
/** The reporter talks to you after every this-many races of a top-series season. */
export const INTERVIEW_EVERY = 2;
/** What answering for the team adds to trust at once. */
export const INTERVIEW_TEAM_BONUS = 3;
/** 'team': trust now. 'raise': the next race counts double. 'down': the next race does not move trust. */
export type InterviewAnswer = 'team' | 'raise' | 'down' | 'skip';
/** How much the next race moves trust: 2 after raising the stakes, 0 after playing it down. */
export type Stake = 0 | 1 | 2;

export interface RaceReport {
  junior: boolean;
  /** Finishing place, or 0 when the player sat the race out on a ban. */
  place: number;
  rival: string;
  beatRival: boolean;
  target: TargetKind;
  met: boolean;
  trustFrom: number;
  trustTo: number;
}

export interface Story {
  trust: number;
  /** Races finished ahead of / behind the current rival. */
  ahead: number;
  behind: number;
  last: RaceReport | null;
  /** A reporter is waiting for an answer. */
  ask: boolean;
  stake: Stake;
  /** The round ("season:round") whose practice goal has been met. */
  practice: string;
}

export const newStory = (): Story => ({ trust: TRUST_START, ahead: 0, behind: 0, last: null, ask: false, stake: 1, practice: '' });

const clampTrust = (v: number) => Math.min(100, Math.max(0, v));

/** Meeting the practice goal: once a round, and juniors have no trust to move. */
export function passPracticeStory(s: Story, round: string, junior: boolean): Story {
  if (s.practice === round) return s;
  return { ...s, practice: round, trust: junior ? s.trust : clampTrust(s.trust + PRACTICE_BONUS) };
}

/** The story after the player answers, or declines, the waiting interview. */
export function answerStory(s: Story, a: InterviewAnswer): Story {
  if (!s.ask) throw new Error('no interview waiting');
  return {
    ...s, ask: false,
    trust: a === 'team' ? clampTrust(s.trust + INTERVIEW_TEAM_BONUS) : s.trust,
    stake: a === 'raise' ? 2 : a === 'down' ? 0 : 1,
  };
}

/** What the team asks for: a slow car has to beat its teammate, a quick one has to score well. `rank` 0 is the slowest team. */
export function targetFor(rank: number): TargetKind { return rank < 6 ? 'mate' : rank < 8 ? 'top10' : 'top5'; }

export function targetMet(target: TargetKind, place: number, beatRival: boolean): boolean {
  if (place < 1) return false;
  return target === 'mate' ? beatRival : place <= (target === 'top10' ? 10 : 5);
}

/** The story after one race. Juniors have no team yet, so their trust does not move. */
export function afterRace(s: Story, i: { junior: boolean; place: number; rival: string; beatRival: boolean; target: TargetKind }): Story {
  const met = targetMet(i.target, i.place, i.beatRival);
  const trustTo = i.junior ? s.trust : clampTrust(s.trust + (met ? TRUST_STEP : -TRUST_STEP) * s.stake);
  return {
    trust: trustTo,
    ahead: s.ahead + (i.beatRival ? 1 : 0),
    behind: s.behind + (i.beatRival ? 0 : 1),
    last: { ...i, met, trustFrom: s.trust, trustTo },
    ask: false,
    stake: 1,
    practice: s.practice,
  };
}

/** A stored story, or a fresh one when it is missing (older saves) or unusable. */
export function sanitizeStory(raw: unknown): Story {
  const s = raw as Partial<Story> | null | undefined;
  const count = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 100000;
  if (!s || !count(s.trust) || s.trust > 100 || !count(s.ahead) || !count(s.behind)) return newStory();
  const l = s.last;
  const ok = !!l && typeof l.junior === 'boolean' && count(l.place) && typeof l.rival === 'string' && /^[A-Z0-9]{3}$/.test(l.rival)
    && typeof l.beatRival === 'boolean' && typeof l.met === 'boolean' && ['mate', 'top10', 'top5'].includes(l.target)
    && count(l.trustFrom) && count(l.trustTo);
  return {
    trust: s.trust, ahead: s.ahead, behind: s.behind,
    ask: s.ask === true, stake: s.stake === 0 || s.stake === 2 ? s.stake : 1,
    practice: typeof s.practice === 'string' && s.practice.length < 20 ? s.practice : '',
    last: ok ? { junior: l.junior, place: l.place, rival: l.rival, beatRival: l.beatRival, target: l.target, met: l.met, trustFrom: l.trustFrom, trustTo: l.trustTo } : null,
  };
}
