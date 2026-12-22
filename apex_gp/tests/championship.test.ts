import { describe, expect, it } from 'vitest';
import { RACE_TRACKS, SELECTABLE_TRACKS, isTrackId, loadTrack, trackName } from '../src/sim/factory';
import { currentTrack, isComplete, newChampionship, recordRound, sanitizeChampionship, standings } from '../src/sim/race/championship';
import { AI_LAP_TABLE, defaultWeekend } from '../src/sim/race/weekend';

describe('race calendar', () => {
  it('every circuit on the circuit screen has an AI lap table (medals and qualifying times use it)', () => {
    for (const id of SELECTABLE_TRACKS) expect(AI_LAP_TABLE[id], id).toBeDefined();
  });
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

describe('circuit list', () => {
  it('has 18 race circuits with unique original names, and the classic tour is the first four', async () => {
    const { CLASSIC_TRACKS } = await import('../src/sim/factory');
    expect(RACE_TRACKS.length).toBe(18);
    expect(new Set(RACE_TRACKS).size).toBe(18);
    expect(new Set(RACE_TRACKS.map((id) => trackName(id))).size).toBe(18);
    expect(CLASSIC_TRACKS).toEqual(RACE_TRACKS.slice(0, 4));
  });
  it('every race circuit has info for the menu and a sensible AI lap table (faster at higher pace up to ~0.94)', async () => {
    const { TRACK_META } = await import('../src/ui/trackMeta');
    for (const id of RACE_TRACKS) {
      const m = TRACK_META[id];
      expect(m.country.length, id).toBeGreaterThan(2);
      expect(m.summary.length, id).toBeGreaterThan(10);
      const { pace, lap } = AI_LAP_TABLE[id];
      expect(pace).toHaveLength(lap.length);
      for (let i = 1; i < 5; i++) expect(lap[i], `${id} pace ${pace[i]}`).toBeLessThan(lap[i - 1]);
      expect(lap.every((t) => t > 60 && t < 150), id).toBe(true);
    }
  });
});
