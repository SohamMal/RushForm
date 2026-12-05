import { describe, expect, it } from 'vitest';
import { RACE_TRACKS, isTrackId, loadTrack, trackName } from '../src/sim/factory';
import { currentTrack, isComplete, newChampionship, recordRound, sanitizeChampionship, standings } from '../src/sim/race/championship';
import { AI_LAP_TABLE, defaultWeekend } from '../src/sim/race/weekend';

describe('race calendar', () => {
  it('every race track loads, is a closed loop of plausible length, and has an AI lap table', () => {
    for (const id of RACE_TRACKS) {
      const t = loadTrack(id);
      expect(t.length, id).toBeGreaterThan(3000);
      expect(t.length, id).toBeLessThan(7500);
      expect(trackName(id).length, id).toBeGreaterThan(3);
      expect(AI_LAP_TABLE[id], id).toBeDefined();
    }
  });
});

describe('championship', () => {
  const cal = ['monza', 'mexico'] as const;
  const row = (code: string, points: number) => ({ code, points });

  it('advances round by round and adds up points', () => {
    let c = newChampionship(defaultWeekend(), cal);
    expect(currentTrack(c)).toBe('monza');
    c = recordRound(c, [row('VAN', 25), row('YOU', 18), row('KAD', 15)]);
    expect(currentTrack(c)).toBe('mexico');
    c = recordRound(c, [row('YOU', 25), row('KAD', 18), row('VAN', 15)]);
    expect(isComplete(c)).toBe(true);
    expect(currentTrack(c)).toBeNull();
    const s = standings(c);
    expect(s.map((x) => x.code)).toEqual(['YOU', 'VAN', 'KAD']);
    expect(s[0]).toMatchObject({ points: 43, wins: 1, best: 1 });
    expect(() => recordRound(c, [])).toThrow();
  });

  it('breaks a points tie on wins, then best finish', () => {
    let c = newChampionship(defaultWeekend(), cal);
    c = recordRound(c, [row('AAA', 25), row('BBB', 18), row('CCC', 0)]);
    c = recordRound(c, [row('CCC', 25), row('BBB', 25), row('AAA', 18)]);
    // AAA 43 (1 win), BBB 43 (0 wins), CCC 25.
    expect(standings(c).map((x) => x.code)).toEqual(['AAA', 'BBB', 'CCC']);
  });

  it('survives a storage round trip and rejects damaged data', () => {
    const c = recordRound(newChampionship(defaultWeekend(), cal), [row('YOU', 25)]);
    expect(sanitizeChampionship(JSON.parse(JSON.stringify(c)), isTrackId)).toEqual(c);
    expect(sanitizeChampionship({ ...c, calendar: ['nowhere'] }, isTrackId)).toBeNull();
    expect(sanitizeChampionship({ ...c, round: 2 }, isTrackId)).toBeNull(); // results do not match
    expect(sanitizeChampionship('x', isTrackId)).toBeNull();
  });
});
