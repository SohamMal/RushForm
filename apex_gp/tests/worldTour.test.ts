import { existsSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CITY_TRACKS } from '../src/sim/factory';
import { DOORWAYS } from '../src/ui/worldTourArt';
import { TOUR, TOUR_CITIES, isTourCity } from '../src/ui/worldTour';
import { switchTrack, takePendingStart } from '../src/ui/trackChoice';

describe('World Tour', () => {
  it('only visits circuits the game can load', () => {
    for (const id of TOUR_CITIES) expect(CITY_TRACKS).toContain(id);
    expect(isTourCity('monza')).toBe(false);
    expect(isTourCity('toString')).toBe(false);
  });
  it('has both picture layers of every view, and a doorway picture for every city', () => {
    for (const id of TOUR_CITIES) {
      expect(existsSync(`public/assets/worldtour/door-${id}.webp`)).toBe(true);
      expect(TOUR[id].views.length).toBeGreaterThan(1);
      for (const v of TOUR[id].views) for (const part of ['sky', 'front']) expect(existsSync(`public/assets/worldtour/${v.file}-${part}.webp`), `${v.file}-${part}`).toBe(true);
    }
  });
  it('draws every doorway with the same number of points, so it can grow into the screen', () => {
    for (const id of TOUR_CITIES) expect(DOORWAYS[id]).toHaveLength(160);
  });
  it('says IIT Delhi, not Delhi', () => { expect(TOUR.delhi.name).toBe('IIT Delhi'); });

  afterEach(() => vi.unstubAllGlobals());
  it('starts the race after the reload on another city, once', () => {
    const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
    const local = store(), replace = vi.fn();
    vi.stubGlobal('localStorage', local); vi.stubGlobal('sessionStorage', store());
    vi.stubGlobal('location', { href: 'http://localhost/?track=monza', replace });
    switchTrack('jaipur', 'quick');
    expect(replace).toHaveBeenCalledWith('http://localhost/');
    expect(local.getItem('apexgp.track')).toBe('jaipur');
    expect(takePendingStart()).toBe('quick');
    expect(takePendingStart()).toBeNull();
  });
});
