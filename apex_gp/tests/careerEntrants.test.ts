import { describe, expect, it } from 'vitest';
import { RACE_TRACKS } from '../src/sim/factory';
import { acceptOffer, chooseAcademy, finishJunior, isBanned, newCareer, recordRound, skipBannedRound } from '../src/sim/career/career';
import { aiRoundRows, careerOpponents, careerPlayer, f1Entrants, inventedName, juniorEntrants } from '../src/sim/career/entrants';
import { isComplete } from '../src/sim/race/championship';
import { AI_DRIVERS } from '../src/sim/race/roster';

const junior = () => chooseAcademy(newCareer({ seed: 9, name: 'Ana' }), 'vortex', RACE_TRACKS);

describe('career entrants', () => {
  it('f1 entrants mirror the roster at the start and follow career teams after a move', () => {
    let c = junior();
    while (!isComplete(c.junior!.championship)) c = recordRound(c, [{ code: 'YOU', points: 25 }, ...juniorEntrants(c).map((d) => ({ code: d.code, points: 0 }))]);
    c = acceptOffer(finishJunior(c), 0, RACE_TRACKS);
    const f = f1Entrants(c);
    expect(f).toHaveLength(AI_DRIVERS.length);
    expect(new Set(f.map((d) => d.code)).size).toBe(f.length);
    for (const d of f) expect(d.team).toBe(c.drivers.find((x) => x.code === d.code)!.team);
    expect(careerPlayer(c)).toMatchObject({ name: 'Ana', code: 'YOU', team: c.player.team });
    expect(careerOpponents(c, 9)).toHaveLength(9);
  });
  it('junior entrants are invented drivers with unique numbers and valid teams', () => {
    const j = juniorEntrants(junior());
    expect(j).toHaveLength(9);
    expect(new Set(j.map((d) => d.number)).size).toBe(9);
    expect(j.every((d) => d.team >= 1 && d.team <= 9)).toBe(true);
  });
  it('invented names are stable', () => {
    expect(inventedName('N07')).toBe(inventedName('N07'));
    expect(inventedName('N07')).not.toBe('');
  });
  it('a banned player skips a round on a stand-in result that is deterministic', () => {
    let c = junior();
    c = recordRound(c, [{ code: 'YOU', points: 1 }, ...juniorEntrants(c).map((d) => ({ code: d.code, points: 0 }))], {
      penalties: Array.from({ length: 4 }, () => ({ kind: 'stopgo' as const, seconds: 10 })),
    });
    expect(isBanned(c.player)).toBe(true);
    const rows = aiRoundRows(c);
    expect(rows).toHaveLength(9);
    expect(rows).toEqual(aiRoundRows(c));
    expect(rows[0].points).toBe(25);
    const after = skipBannedRound(c, rows);
    expect(after.junior!.championship.round).toBe(2);
    expect(isBanned(after.player)).toBe(false);
  });
});
