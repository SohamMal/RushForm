import type { TrackId } from '../factory';
import { sanitizeCareer, type Career } from './career';

/**
 * Career saving. No servers, no accounts: the browser's storage plus an exported file.
 *
 *  - Two slots, written alternately. Each holds the career as a JSON string with a sequence number and a checksum.
 *    A crash or a full disk during a write can only damage the slot being written; the other still loads.
 *  - Load takes the newest slot that parses, passes its checksum and passes sanitizeCareer.
 *  - Export / import move the same envelope as a text file (the only protection against cleared site data).
 *
 * This is the only career file that touches storage, and only through the small interface below.
 */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const SLOT_KEYS = ['rushform.career.v1.a', 'rushform.career.v1.b'] as const;
export const SAVE_VERSION = 1;
/** Largest save file accepted on import (a real career is a few kB). */
export const MAX_SAVE_BYTES = 2_000_000;

interface Envelope { v: number; seq: number; savedAt: number; check: string; data: string }
export interface LoadedCareer { career: Career; seq: number; savedAt: number; slot: number }
export type SaveResult = { ok: true; seq: number } | { ok: false; reason: 'quota' | 'unavailable' };
export type ImportResult = { ok: true; career: Career; savedAt: number } | { ok: false; error: string };

/** FNV-1a 32-bit hash as 8 hex digits (detects damage, not tampering). */
export function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function envelope(career: Career, seq: number, savedAt: number): Envelope {
  const data = JSON.stringify(career);
  return { v: SAVE_VERSION, seq, savedAt, check: checksum(data), data };
}

function readEnvelope(text: string | null, isTrack: (v: unknown) => v is TrackId): { career: Career; seq: number; savedAt: number } | null {
  if (!text || text.length > MAX_SAVE_BYTES) return null;
  try {
    const e = JSON.parse(text) as Partial<Envelope>;
    if (!e || e.v !== SAVE_VERSION || typeof e.data !== 'string' || typeof e.check !== 'string') return null;
    if (!Number.isInteger(e.seq) || (e.seq as number) < 1 || typeof e.savedAt !== 'number' || !Number.isFinite(e.savedAt)) return null;
    if (checksum(e.data) !== e.check) return null;
    const career = sanitizeCareer(JSON.parse(e.data), isTrack);
    return career ? { career, seq: e.seq as number, savedAt: e.savedAt } : null;
  } catch {
    return null;
  }
}

function slots(storage: KeyValueStorage, isTrack: (v: unknown) => v is TrackId): (LoadedCareer | null)[] {
  return SLOT_KEYS.map((key, slot) => {
    let text: string | null = null;
    try { text = storage.getItem(key); } catch { /* storage blocked */ }
    const r = readEnvelope(text, isTrack);
    return r ? { ...r, slot } : null;
  });
}

/** Newest valid saved career, or null. */
export function loadCareer(storage: KeyValueStorage, isTrack: (v: unknown) => v is TrackId): LoadedCareer | null {
  const found = slots(storage, isTrack).filter((s): s is LoadedCareer => s !== null);
  if (!found.length) return null;
  return found.reduce((a, b) => (b.seq > a.seq ? b : a));
}

/** Save into the slot that does not hold the newest valid save. Never touches the newest valid save. */
export function saveCareer(storage: KeyValueStorage, career: Career, isTrack: (v: unknown) => v is TrackId, now: number): SaveResult {
  const current = slots(storage, isTrack);
  const newest = current.filter((s): s is LoadedCareer => s !== null).reduce<LoadedCareer | null>((a, b) => (!a || b.seq > a.seq ? b : a), null);
  const slot = newest ? 1 - newest.slot : 0;
  const seq = newest ? newest.seq + 1 : 1;
  try {
    storage.setItem(SLOT_KEYS[slot], JSON.stringify(envelope(career, seq, now)));
    return { ok: true, seq };
  } catch (e) {
    const name = e instanceof Error ? e.name : '';
    return { ok: false, reason: name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' ? 'quota' : 'unavailable' };
  }
}

export function deleteCareer(storage: KeyValueStorage): void {
  for (const key of SLOT_KEYS) { try { storage.removeItem(key); } catch { /* ignore */ } }
}

/** Text of a save file (same envelope as a slot). */
export function exportCareer(career: Career, now: number, seq = 1): string {
  return JSON.stringify(envelope(career, seq, now));
}

/** File name for an export, from the career id and date. */
export function exportFileName(career: Career, now: number): string {
  const day = new Date(now).toISOString().slice(0, 10);
  return `rushform-${career.id}-season${career.season}-${day}.json`;
}

export function importCareer(text: string, isTrack: (v: unknown) => v is TrackId): ImportResult {
  if (text.length > MAX_SAVE_BYTES) return { ok: false, error: 'That file is too large to be a save.' };
  try {
    const e = JSON.parse(text) as Partial<Envelope>;
    if (!e || typeof e.data !== 'string') return { ok: false, error: 'That file is not a RUSHFORM career save.' };
    if (e.v !== SAVE_VERSION) return { ok: false, error: 'That save is from a different version.' };
    if (checksum(e.data) !== e.check) return { ok: false, error: 'The save file is damaged (checksum mismatch).' };
  } catch {
    return { ok: false, error: 'That file is not a RUSHFORM career save.' };
  }
  const r = readEnvelope(text, isTrack);
  return r ? { ok: true, career: r.career, savedAt: r.savedAt } : { ok: false, error: 'The save contains invalid data.' };
}
