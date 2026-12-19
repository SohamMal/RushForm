import { describe, expect, it } from 'vitest';
import { RACE_TRACKS, isTrackId } from '../src/sim/factory';
import {
  ACADEMIES, JUNIOR_RACES, LICENCE_AFTER_BAN, LICENCE_BAN_AT, acceptOffer, activeChampionship, careerConstructors, chooseAcademy,
  clampLaps, expectedPlace, finishJunior, juniorResult, retryJunior, finishSeason, isBanned, juniorOffers, licencePointsFor, licenceTotal, newCareer,
  progressPlayer, recordRound, rejectAllOffers, roundSettings, sanitizeCareer, seasonOffers, setLaps, skipBannedRound, teamsByPace,
  rivalCode, storyOf, passPractice, practiceDone, PRACTICE_BONUS, answerInterview, INTERVIEW_TEAM_BONUS, TRUST_STEP,
  type Career,
} from '../src/sim/career/career';
import { isComplete } from '../src/sim/race/championship';
import { AI_DRIVERS } from '../src/sim/race/roster';

const TRACKS = RACE_TRACKS;
const row = (code: string, points: number) => ({ code, points });
/** A whole round where the player finishes at `place` (1-based) among codes. */
function round(codes: string[], place: number): { code: string; points: number }[] {
  const order = codes.filter((c) => c !== 'YOU');
  order.splice(place - 1, 0, 'YOU');
  const pts = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  return order.map((code, i) => row(code, pts[i] ?? 0));
}
const juniorCodes = (c: Career) => c.junior!.field.map((d) => d.code);
const f1Codes = (c: Career) => c.drivers.map((d) => d.code);

function raceJunior(c: Career, place: number): Career {
  let k = c;
  while (!isComplete(k.junior!.championship)) k = recordRound(k, round(juniorCodes(k), place));
  return finishJunior(k);
}
function raceSeason(c: Career, place: number): Career {
  let k = c;
  while (!isComplete(k.championship!)) k = recordRound(k, round(f1Codes(k), place));
  return k;
}
const started = (seed = 1) => chooseAcademy(newCareer({ seed, name: 'Test' }), 'vortex', TRACKS);
const inF1 = (seed = 1, place = 2) => acceptOffer(raceJunior(started(seed), place), 0, TRACKS);

describe('new career', () => {
  it('is deterministic for a seed and different for another', () => {
    expect(newCareer({ seed: 5, now: 1 })).toEqual(newCareer({ seed: 5, now: 1 }));
    expect(newCareer({ seed: 5 }).drivers).not.toEqual(newCareer({ seed: 6 }).drivers);
  });
  it('round-trips through JSON and sanitizes to an equal career', () => {
    const c = newCareer({ seed: 3, name: 'Ava', laps: 7 });
    expect(sanitizeCareer(JSON.parse(JSON.stringify(c)), isTrackId)).toEqual(c);
  });
  it('rejects damaged data', () => {
    const c = JSON.parse(JSON.stringify(newCareer({ seed: 3 })));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bad = (f: (x: any) => void) => { const x = structuredClone(c); f(x); return sanitizeCareer(x, isTrackId); };
    expect(sanitizeCareer(null, isTrackId)).toBeNull();
    expect(bad((x) => { x.version = 2; })).toBeNull();
    expect(bad((x) => { x.laps = 4; })).toBeNull();
    expect(bad((x) => { x.laps = 21; })).toBeNull();
    expect(bad((x) => { x.stage = 'nope'; })).toBeNull();
    expect(bad((x) => { x.drivers.pop(); })).toBeNull();
    expect(bad((x) => { x.drivers[1].code = x.drivers[0].code; })).toBeNull();
    expect(bad((x) => { x.drivers[0].team = 9; })).toBeNull(); // team 9 would have three
    expect(bad((x) => { x.player.reputation = 101; })).toBeNull();
    expect(bad((x) => { x.teams[0].carPace = NaN; })).toBeNull();
    expect(bad((x) => { x.stage = 'f1'; })).toBeNull(); // no championship
    expect(bad((x) => { x.seed = -1; })).toBeNull();
  });
  it('clamps laps to 5..20', () => {
    expect([clampLaps(1), clampLaps(5), clampLaps(12.4), clampLaps(99), clampLaps(NaN)]).toEqual([5, 5, 12, 20, 5]);
    expect(setLaps(newCareer({ seed: 1 }), 15).laps).toBe(15);
  });
});

describe('academy and junior series', () => {
  it('every academy leads to a team in the bottom six cars', () => {
    const order = teamsByPace(newCareer({ seed: 1 }).teams);
    for (const a of ACADEMIES) expect(order.indexOf(a.sisterTeam), a.id).toBeLessThan(6);
    expect(new Set(ACADEMIES.map((a) => a.sisterTeam)).size).toBe(ACADEMIES.length);
  });
  it('needs a known academy, once', () => {
    const c = newCareer({ seed: 1 });
    expect(() => chooseAcademy(c, 'nope', TRACKS)).toThrow();
    expect(() => chooseAcademy(started(), 'vortex', TRACKS)).toThrow();
    expect(started().stage).toBe('junior');
  });
  it('runs 3 races that all count', () => {
    let c = started();
    expect(c.junior!.championship.calendar).toHaveLength(JUNIOR_RACES);
    expect(() => finishJunior(c)).toThrow();
    c = recordRound(c, round(juniorCodes(c), 1));
    c = recordRound(c, round(juniorCodes(c), 5));
    expect(() => finishJunior(c)).toThrow();
    c = recordRound(c, round(juniorCodes(c), 2));
    expect(isComplete(c.junior!.championship)).toBe(true);
    expect(() => recordRound(c, round(juniorCodes(c), 1))).toThrow();
    expect(finishJunior(c).stage).toBe('offer');
  });
  it('gives up to three offers, always including the academy sister team, better results better teams', () => {
    const order = teamsByPace(started().teams);
    const rank = (t: number) => order.indexOf(t);
    for (const place of [1, 5, 6]) {
      const c = raceJunior(started(), place);
      expect(c.offers.length).toBeGreaterThan(0);
      expect(c.offers.length).toBeLessThanOrEqual(3);
      expect(new Set(c.offers.map((o) => o.team)).size).toBe(c.offers.length);
      expect(c.offers.some((o) => o.sister)).toBe(true);
      for (const o of c.offers) expect(rank(o.team)).toBeLessThan(6);
    }
    const avg = (p: number) => { const o = raceJunior(started(), p).offers; return o.reduce((s, x) => s + rank(x.team), 0) / o.length; };
    expect(avg(1)).toBeGreaterThan(avg(6));
  });
  it('gives no offers below sixth: the junior series is raced again', () => {
    let c = started();
    while (!isComplete(c.junior!.championship)) c = recordRound(c, round(juniorCodes(c), 7));
    expect(juniorResult(c)).toBe(7);
    expect(() => finishJunior(c)).toThrow();
    const again = retryJunior(c, TRACKS);
    expect(again.junior!.attempt).toBe(2);
    expect(again.junior!.championship.results).toHaveLength(0);
    expect(() => retryJunior(again, TRACKS)).toThrow();
  });
  it('offers are deterministic from the seed', () => {
    expect(raceJunior(started(4), 3).offers).toEqual(raceJunior(started(4), 3).offers);
  });
  it('rejecting all offers means racing the junior series again, with a new field and nothing else changed', () => {
    const c = raceJunior(started(), 4);
    const again = rejectAllOffers(c, TRACKS);
    expect(again.stage).toBe('junior');
    expect(again.junior!.attempt).toBe(2);
    expect(again.junior!.championship.results).toHaveLength(0);
    expect(again.offers).toEqual([]);
    expect(again.season).toBe(0);
    expect(again.player.team).toBe(0);
    expect(() => rejectAllOffers(again, TRACKS)).toThrow();
  });
});

describe('joining a team', () => {
  it('keeps two drivers per team and moves the weaker driver into the vacated seat', () => {
    const c0 = raceJunior(started(), 1);
    const sister = c0.offers.findIndex((o) => o.sister);
    const team = c0.offers[sister].team;
    const mates = c0.drivers.filter((d) => d.team === team);
    const weaker = [...mates].sort((a, b) => a.rating - b.rating)[0];
    const c = acceptOffer(c0, sister, TRACKS);
    expect(c.stage).toBe('f1');
    expect(c.season).toBe(1);
    expect(c.player.team).toBe(team);
    expect(c.player.contract).toMatchObject({ team, endsSeason: 2 });
    expect(c.drivers.find((d) => d.code === weaker.code)!.team).toBe(0);
    const per = new Array(10).fill(0);
    per[c.player.team]++;
    for (const d of c.drivers) per[d.team]++;
    expect(per.every((n) => n === 2)).toBe(true);
    expect(sanitizeCareer(JSON.parse(JSON.stringify(c)), isTrackId)).toEqual(c);
  });
  it('rejects bad indices and the wrong stage', () => {
    const c = raceJunior(started(), 1);
    expect(() => acceptOffer(c, 9, TRACKS)).toThrow();
    expect(() => acceptOffer(started(), 0, TRACKS)).toThrow();
  });
});

describe('season loop', () => {
  it('has a seeded calendar of the chosen length with the player lap choice applied', () => {
    const c = setLaps(inF1(), 12);
    expect(c.championship!.calendar).toHaveLength(5);
    expect(roundSettings(c).laps).toBe(12);
    expect(roundSettings(c).opponents).toBe(19);
    expect(inF1(1).championship!.calendar).toEqual(inF1(1).championship!.calendar);
  });
  it('plays a season, records a summary, and starts the next one', () => {
    let c = inF1();
    c = raceSeason(c, 2);
    expect(isComplete(c.championship!)).toBe(true);
    const before = c;
    const next = finishSeason(c, TRACKS);
    expect(before.season).toBe(1); // input untouched
    expect(next.history).toHaveLength(1);
    expect(next.history[0]).toMatchObject({ season: 1, playerPosition: 2 });
    expect(next.season).toBe(2);
    expect(next.stage).toBe('f1');
    expect(next.championship!.round).toBe(0);
    expect(next.drivers.every((d) => d.age >= 17)).toBe(true);
  });
  it('rejects a season that is not finished and bad results', () => {
    const c = inF1();
    expect(() => finishSeason(c, TRACKS)).toThrow();
    expect(() => recordRound(newCareer({ seed: 1 }), [row('YOU', 25)])).toThrow();
  });
  it('keeps every invariant over ten seasons, deterministically', () => {
    const run = () => {
      let c = inF1(7, 3);
      for (let s = 0; s < 10; s++) {
        c = raceSeason(c, 3);
        c = finishSeason(c, TRACKS);
        if (c.stage === 'offer') c = acceptOffer(c, 0, TRACKS);
        expect(sanitizeCareer(JSON.parse(JSON.stringify(c)), isTrackId), 'season ' + c.season).not.toBeNull();
        for (const t of c.teams) { expect(t.carPace).toBeGreaterThanOrEqual(0.3); expect(t.carPace).toBeLessThanOrEqual(1); }
      }
      return c;
    };
    const a = run();
    expect(a.season).toBe(11);
    expect(a.history).toHaveLength(10);
    expect(run()).toEqual(a);
    // retirements happened and were replaced: still 19 unique AI codes
    expect(new Set(a.drivers.map((d) => d.code)).size).toBe(AI_DRIVERS.length);
  });
  it('offers a renewal plus nearby teams when the contract ends, and the player can switch teams', () => {
    let c = inF1();
    c = finishSeason(raceSeason(c, 1), TRACKS);
    expect(c.stage).toBe('f1'); // contract runs two seasons
    c = finishSeason(raceSeason(c, 1), TRACKS);
    expect(c.stage).toBe('offer');
    expect(c.offers.length).toBeLessThanOrEqual(3);
    expect(c.offers[0].renewal).toBe(true);
    expect(new Set(c.offers.map((o) => o.team)).size).toBe(c.offers.length);
    expect(seasonOffers(c)).toEqual(c.offers);
    const other = c.offers.findIndex((o) => !o.renewal);
    const moved = acceptOffer(c, other, TRACKS);
    expect(moved.player.team).toBe(c.offers[other].team);
    expect(moved.player.contract.endsSeason).toBe(moved.season + 1);
    const per = new Array(10).fill(0);
    per[moved.player.team]++;
    for (const d of moved.drivers) per[d.team]++;
    expect(per.every((n) => n === 2)).toBe(true);
  });
  it('builds constructors standings from the career, not the fixed roster', () => {
    const c = raceSeason(inF1(), 1);
    const cons = careerConstructors(c);
    expect(cons).toHaveLength(10);
    expect(cons.reduce((s, r) => s + r.points, 0)).toBe(c.championship!.results.reduce((s, r) => s + Object.values(r.points).reduce((a, b) => a + b, 0), 0));
    const mine = cons.find((r) => r.team === c.player.team)!;
    expect(mine.points).toBeGreaterThanOrEqual(25 * 5); // the player won every round
  });
  it('expected place follows the car', () => {
    const c = inF1();
    const e = expectedPlace(c);
    expect(e).toBeGreaterThan(0);
    expect(e).toBeLessThan(20);
  });
});

describe('progression', () => {
  const base = newCareer({ seed: 1 }).player;
  it('moves each skill at most 0.02 per round and stays in bounds', () => {
    for (const [expected, actual, points, ratio] of [[10, 1, 0, 0.5], [1, 20, 5, 2], [10, 10, 0, 1]] as const) {
      const p = progressPlayer(base, { expected, actual, points, bestLapRatio: ratio });
      for (const k of ['pace', 'consistency', 'racecraft'] as const) {
        expect(Math.abs(p.skill[k] - base.skill[k])).toBeLessThanOrEqual(0.02 + 1e-12);
        expect(p.skill[k]).toBeGreaterThanOrEqual(0);
        expect(p.skill[k]).toBeLessThanOrEqual(1);
      }
      expect(p.reputation).toBeGreaterThanOrEqual(0);
      expect(p.reputation).toBeLessThanOrEqual(100);
    }
  });
  it('is monotone in results: better than expected never gives less than worse than expected', () => {
    const good = progressPlayer(base, { expected: 10, actual: 3, points: 0 });
    const bad = progressPlayer(base, { expected: 10, actual: 18, points: 0 });
    expect(good.skill.racecraft).toBeGreaterThan(bad.skill.racecraft);
    expect(good.reputation).toBeGreaterThan(bad.reputation);
  });
  it('clean laps raise consistency and penalties lower it', () => {
    expect(progressPlayer(base, { expected: 5, actual: 5, points: 0 }).skill.consistency).toBeGreaterThan(base.skill.consistency);
    expect(progressPlayer(base, { expected: 5, actual: 5, points: 2 }).skill.consistency).toBeLessThan(base.skill.consistency);
  });
});

describe('licence points', () => {
  it('maps penalties to points', () => {
    expect(licencePointsFor({ kind: 'time', seconds: 5 })).toBe(1);
    expect(licencePointsFor({ kind: 'time', seconds: 10 })).toBe(2);
    expect(licencePointsFor({ kind: 'drivethrough', seconds: 0 })).toBe(2);
    expect(licencePointsFor({ kind: 'stopgo', seconds: 10 })).toBe(3);
  });
  it('accumulate, expire after 12 rounds, and twelve points ban the next round', () => {
    let c = inF1();
    expect(licenceTotal(c.player)).toBe(0);
    c = recordRound(c, round(f1Codes(c), 5), { penalties: [{ kind: 'stopgo', seconds: 10 }] });
    expect(licenceTotal(c.player)).toBe(3);
    // eleven clean rounds later the window still holds it, the twelfth pushes it out
    let p = c.player;
    for (let i = 0; i < 11; i++) p = progressPlayer(p, { expected: 5, actual: 5, points: 0 });
    expect(licenceTotal(p)).toBe(3);
    p = progressPlayer(p, { expected: 5, actual: 5, points: 0 });
    expect(licenceTotal(p)).toBe(0);
    // ban
    const heavy = Array.from({ length: 4 }, () => ({ kind: 'stopgo' as const, seconds: 10 }));
    let k = recordRound(inF1(), round(f1Codes(inF1()), 5), { penalties: heavy });
    expect(licenceTotal(k.player)).toBe(LICENCE_BAN_AT);
    expect(isBanned(k.player)).toBe(true);
    expect(k.player.reputation).toBeLessThan(inF1().player.reputation);
    expect(() => recordRound(k, round(f1Codes(k), 5))).toThrow();
    expect(() => skipBannedRound(k, round(f1Codes(k), 5))).toThrow(); // player listed
    const ai = round(f1Codes(k), 5).filter((r) => r.code !== 'YOU');
    const before = k.championship!.round;
    k = skipBannedRound(k, ai);
    expect(k.championship!.round).toBe(before + 1);
    expect(licenceTotal(k.player)).toBe(LICENCE_AFTER_BAN);
    expect(isBanned(k.player)).toBe(false);
    expect(() => skipBannedRound(k, ai)).toThrow();
  });
});

describe('junior offers (unit)', () => {
  it('juniorOffers never exceeds three and stays unique', () => {
    const c = started();
    for (let place = 1; place <= 10; place++) {
      const o = juniorOffers(c, place, 9);
      expect(o.length).toBeLessThanOrEqual(3);
      expect(new Set(o.map((x) => x.team)).size).toBe(o.length);
    }
  });
  it('activeChampionship follows the stage', () => {
    expect(activeChampionship(newCareer({ seed: 1 }))).toBeNull();
    const c = started();
    expect(activeChampionship(c)).toBe(c.junior!.championship);
  });
});

describe('story: rival, target and team trust', () => {
  const signed = () => acceptOffer(raceJunior(started(), 1), 0, TRACKS);
  const result = (c: Career, beatMate: boolean) => {
    const mate = rivalCode(c);
    const others = c.drivers.map((d) => d.code).filter((x) => x !== mate);
    const order = beatMate ? ['YOU', mate, ...others] : [mate, ...others, 'YOU'];
    return order.map((code) => ({ code, points: 0 }));
  };

  it('moves trust with the target and counts the head-to-head', () => {
    let c = signed();
    expect(c.drivers.find((d) => d.code === rivalCode(c))!.team).toBe(c.player.team);
    c = recordRound(c, result(c, true));
    expect(storyOf(c).trust).toBe(56);
    expect([storyOf(c).ahead, storyOf(c).behind]).toEqual([1, 0]);
    c = recordRound(c, result(c, false));
    expect(storyOf(c).trust).toBe(50);
    expect(storyOf(c).last!.met).toBe(false);
  });
  it('makes a trusted driver lead and will not renew a distrusted one', () => {
    let c = signed();
    c = { ...c, story: { ...storyOf(c), trust: 66 } };
    expect(recordRound(c, result(c, true)).player.contract.role).toBe('first');
    const out = seasonOffers({ ...c, story: { ...storyOf(c), trust: 20 } });
    expect(out).toHaveLength(3);
    expect(out.some((o) => o.team === c.player.team)).toBe(false);
    expect(seasonOffers(c).some((o) => o.renewal)).toBe(true);
  });
  it('gives a career saved before the story a fresh one', () => {
    const { story: _old, ...saved } = signed();
    expect(sanitizeCareer(JSON.parse(JSON.stringify(saved)), isTrackId)!.story!.trust).toBe(50);
  });
});

describe('post-race interview', () => {
  const race = (c: Career, place: number) => recordRound(c, round(f1Codes(c), place));
  it('comes after every second top-series race, and never in the juniors', () => {
    expect(storyOf(recordRound(recordRound(started(), round(juniorCodes(started()), 2)), round(juniorCodes(started()), 2))).ask).toBe(false);
    const first = race(inF1(), 1);
    expect(storyOf(first).ask).toBe(false);
    expect(storyOf(race(first, 1)).ask).toBe(true);
  });
  it('is answered once: team trust now, or the next race counts double or not at all', () => {
    const c = race(race(inF1(), 1), 1), trust = storyOf(c).trust;
    expect(storyOf(answerInterview(c, 'team')).trust).toBe(trust + INTERVIEW_TEAM_BONUS);
    expect(storyOf(race(answerInterview(c, 'raise'), 1)).trust).toBe(trust + TRUST_STEP * 2);
    expect(storyOf(race(answerInterview(c, 'down'), 1)).trust).toBe(trust);
    const skipped = answerInterview(c, 'skip');
    expect(storyOf(race(skipped, 1)).trust).toBe(trust + TRUST_STEP);
    expect(() => answerInterview(skipped, 'team')).toThrow();
  });
  it('survives saving', () => {
    const c = answerInterview(race(race(inF1(), 1), 1), 'raise');
    expect(storyOf(sanitizeCareer(JSON.parse(JSON.stringify(c)), isTrackId)!).stake).toBe(2);
  });
});

describe('practice goal', () => {
  it('adds trust once a round, and nothing in the juniors', () => {
    const c = inF1();
    expect(practiceDone(c)).toBe(false);
    const met = passPractice(c);
    expect(practiceDone(met)).toBe(true);
    expect(storyOf(met).trust).toBe(storyOf(c).trust + PRACTICE_BONUS);
    expect(storyOf(passPractice(met)).trust).toBe(storyOf(met).trust);
    expect(practiceDone(recordRound(met, round(f1Codes(met), 1)))).toBe(false);
    expect(storyOf(passPractice(started())).trust).toBe(storyOf(started()).trust);
  });
});
