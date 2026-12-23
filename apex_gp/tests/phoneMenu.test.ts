import { describe, expect, it } from 'vitest';
import { TOUR_CITIES } from '../src/ui/worldTour';
import { nextCity, phoneResultHtml, raceMinutes, stepLaps, type PhoneResult } from '../src/mobile/phoneMenu';
import type { ClassifiedResult } from '../src/sim/race/race';

const row = (position: number, me = false, more: Partial<ClassifiedResult> = {}, car = {}): ClassifiedResult => ({
  position, finished: true, gap: position - 1, laps: 3, bestLap: 84.318, time: 260 + position,
  car: { isPlayer: me, driver: { name: `<D${position}>`, team: 1 }, retired: false, timePenalty: 0, ...car }, ...more,
}) as unknown as ClassifiedResult;
const result = (rows: ClassifiedResult[], more: Partial<PhoneResult> = {}) =>
  phoneResultHtml({ rows, laps: 3, track: 'mumbai', startedAt: 8, provisional: false, newBest: false, retired: false, ...more });

describe('phone menus', () => {
  it('steps through the lap choices and stops at both ends', () => {
    expect([stepLaps(3, 1), stepLaps(5, 1), stepLaps(20, 1)]).toEqual([5, 10, 20]);
    expect([stepLaps(20, -1), stepLaps(5, -1), stepLaps(3, -1)]).toEqual([10, 3, 3]);
  });
  it('estimates the race length and visits every city in turn', () => {
    for (const id of TOUR_CITIES) expect(raceMinutes(id, 10)).toBeGreaterThan(raceMinutes(id, 3));
    let at = TOUR_CITIES[0]!;
    const seen = TOUR_CITIES.map(() => (at = nextCity(at)));
    expect(new Set(seen).size).toBe(TOUR_CITIES.length);
    expect(at).toBe(TOUR_CITIES[0]);
  });
  it('says where you finished, in plain words', () => {
    const rows = [row(1), row(2), row(3, true), row(4, false, { laps: 2 }), row(5, false, {}, { retired: true })];
    const html = result(rows);
    for (const text of ['>P3<', 'Up 5 places', 'Best lap 1:24.318', 'Winner', '+1 lap<', 'Out', '&lt;D1&gt;']) expect(html).toContain(text);
    expect(html).not.toContain('<D1>');
    expect(result(rows, { startedAt: 3 })).toContain('Same place as you started');
    expect(result(rows, { startedAt: 2 })).toContain('Down 1 place<');
    expect(result(rows, { retired: true })).toContain('Did not finish');
    expect(result([row(1, true, {}, { timePenalty: 5 })], { newBest: true })).toMatch(/new record.*5 s penalty/s);
  });
});
