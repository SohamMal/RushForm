import { describe, expect, it } from 'vitest';
import { isTrackId } from '../src/sim/factory';
import { newCareer } from '../src/sim/career/career';
import {
  MAX_SAVE_BYTES, SLOT_KEYS, checksum, deleteCareer, exportCareer, exportFileName, importCareer, loadCareer, saveCareer,
  type KeyValueStorage,
} from '../src/sim/career/store';

class FakeStorage implements KeyValueStorage {
  data = new Map<string, string>();
  failWrites: Error | null = null;
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { if (this.failWrites) throw this.failWrites; this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
}

const career = (seed = 1, laps = 5) => newCareer({ seed, name: 'Test', laps, now: 1000 });

describe('career store', () => {
  it('returns null when nothing is saved', () => {
    expect(loadCareer(new FakeStorage(), isTrackId)).toBeNull();
  });
  it('saves and loads the same career', () => {
    const s = new FakeStorage();
    expect(saveCareer(s, career(), isTrackId, 5)).toEqual({ ok: true, seq: 1 });
    const l = loadCareer(s, isTrackId)!;
    expect(l.career).toEqual(career());
    expect(l.savedAt).toBe(5);
  });
  it('alternates slots and always loads the newest', () => {
    const s = new FakeStorage();
    saveCareer(s, career(1, 5), isTrackId, 1);
    saveCareer(s, career(1, 6), isTrackId, 2);
    saveCareer(s, career(1, 7), isTrackId, 3);
    expect(s.data.size).toBe(2);
    const l = loadCareer(s, isTrackId)!;
    expect(l.seq).toBe(3);
    expect(l.career.laps).toBe(7);
  });
  it('a damaged newest slot falls back to the older one', () => {
    const s = new FakeStorage();
    saveCareer(s, career(1, 5), isTrackId, 1);
    saveCareer(s, career(1, 6), isTrackId, 2);
    const newest = loadCareer(s, isTrackId)!;
    const key = SLOT_KEYS[newest.slot];
    s.data.set(key, s.data.get(key)!.slice(0, 40)); // torn write
    const l = loadCareer(s, isTrackId)!;
    expect(l.career.laps).toBe(5);
    // the next save overwrites the damaged slot, not the good one
    expect(saveCareer(s, career(1, 8), isTrackId, 3).ok).toBe(true);
    expect(loadCareer(s, isTrackId)!.career.laps).toBe(8);
  });
  it('a flipped character fails the checksum', () => {
    const s = new FakeStorage();
    saveCareer(s, career(), isTrackId, 1);
    const key = SLOT_KEYS[0];
    s.data.set(key, s.data.get(key)!.replace('Test', 'Tesz'));
    expect(loadCareer(s, isTrackId)).toBeNull();
  });
  it('a full disk reports quota and leaves the previous save intact', () => {
    const s = new FakeStorage();
    saveCareer(s, career(1, 5), isTrackId, 1);
    const err = new Error('full'); err.name = 'QuotaExceededError';
    s.failWrites = err;
    expect(saveCareer(s, career(1, 9), isTrackId, 2)).toEqual({ ok: false, reason: 'quota' });
    s.failWrites = new Error('blocked');
    expect(saveCareer(s, career(1, 9), isTrackId, 3)).toEqual({ ok: false, reason: 'unavailable' });
    s.failWrites = null;
    expect(loadCareer(s, isTrackId)!.career.laps).toBe(5);
  });
  it('survives storage that throws on read', () => {
    const s: KeyValueStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
    expect(loadCareer(s, isTrackId)).toBeNull();
    expect(saveCareer(s, career(), isTrackId, 1).ok).toBe(false);
    expect(() => deleteCareer(s)).not.toThrow();
  });
  it('delete removes both slots', () => {
    const s = new FakeStorage();
    saveCareer(s, career(), isTrackId, 1);
    saveCareer(s, career(), isTrackId, 2);
    deleteCareer(s);
    expect(loadCareer(s, isTrackId)).toBeNull();
    expect(s.data.size).toBe(0);
  });
  it('rejects unusable stored data without throwing', () => {
    const s = new FakeStorage();
    s.data.set(SLOT_KEYS[0], 'not json');
    s.data.set(SLOT_KEYS[1], JSON.stringify({ v: 1, seq: 1, savedAt: 1, check: 'x', data: '{}' }));
    expect(loadCareer(s, isTrackId)).toBeNull();
  });
});

describe('export and import', () => {
  it('round-trips a career through a file', () => {
    const text = exportCareer(career(3, 12), 77);
    const r = importCareer(text, isTrackId);
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.career).toEqual(career(3, 12)); expect(r.savedAt).toBe(77); }
  });
  it('names the file from the career and date', () => {
    expect(exportFileName(career(3), Date.UTC(2026, 11, 12))).toBe('rushform-career-' + (3).toString(36) + '-season0-2026-12-12.json');
  });
  it('gives a clear error for bad files', () => {
    const good = exportCareer(career(), 1);
    expect(importCareer('hello', isTrackId)).toMatchObject({ ok: false });
    expect(importCareer('{}', isTrackId)).toMatchObject({ ok: false });
    expect(importCareer(good.replace('Test', 'Tesz'), isTrackId)).toMatchObject({ ok: false, error: expect.stringContaining('damaged') });
    expect(importCareer(JSON.stringify({ ...JSON.parse(good), v: 9 }), isTrackId)).toMatchObject({ ok: false, error: expect.stringContaining('version') });
    expect(importCareer('x'.repeat(MAX_SAVE_BYTES + 1), isTrackId)).toMatchObject({ ok: false });
    // a valid checksum over invalid data is still refused
    const data = JSON.stringify({ version: 1 });
    expect(importCareer(JSON.stringify({ v: 1, seq: 1, savedAt: 1, check: checksum(data), data }), isTrackId)).toMatchObject({ ok: false, error: expect.stringContaining('invalid') });
  });
  it('an imported file can be saved and loaded', () => {
    const r = importCareer(exportCareer(career(2, 9), 1), isTrackId);
    if (!r.ok) throw new Error(r.error);
    const s = new FakeStorage();
    saveCareer(s, r.career, isTrackId, 2);
    expect(loadCareer(s, isTrackId)!.career.laps).toBe(9);
  });
});
