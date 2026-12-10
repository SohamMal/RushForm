import { DEFAULT_TRACK_ID, RACE_TRACKS, isTrackId, type TrackId } from '../sim/factory';
import { sanitizeChampionship, type Championship } from '../sim/race/championship';

/**
 * Which circuit this page load uses, and the championship in progress. Changing track reloads the
 * page (the whole scene is built for one circuit), so both live in storage.
 *   ?track=<id> in the URL overrides the stored choice (handy for tests and links).
 */
const TRACK_KEY = 'apexgp.track';
const CHAMP_KEY = 'apexgp.championship';
/** Set just before a reload that should start a session straight away (no menu). */
const PENDING_KEY = 'apexgp.pendingStart';

export function readTrack(search = location.search): TrackId {
  const fromUrl = new URLSearchParams(search).get('track');
  if (isTrackId(fromUrl) && (fromUrl === 'frostfall' || RACE_TRACKS.includes(fromUrl))) return fromUrl;
  try {
    const v = localStorage.getItem(TRACK_KEY);
    if (isTrackId(v) && RACE_TRACKS.includes(v)) return v;
  } catch { /* storage unavailable */ }
  return DEFAULT_TRACK_ID;
}

/**
 * Switch to another circuit: store it and reload. A ?track= in the URL would override the stored
 * choice after the reload, so it is removed. `then` starts a session right after the reload.
 */
export type PendingStart = 'championship' | 'grandprix' | 'practice';

export function switchTrack(id: TrackId, then: PendingStart | null = null): void {
  try {
    if (id !== 'frostfall') localStorage.setItem(TRACK_KEY, id);
    if (then) sessionStorage.setItem(PENDING_KEY, then); else sessionStorage.removeItem(PENDING_KEY);
  } catch { /* storage unavailable: the reload still happens, on the stored or default track */ }
  const url = new URL(location.href);
  if (id === 'frostfall') url.searchParams.set('track', id);
  else url.searchParams.delete('track');
  location.replace(url.toString());
}

/** The session to start right after this load, if the previous page asked for one (read once). */
export function takePendingStart(): PendingStart | null {
  try {
    const v = sessionStorage.getItem(PENDING_KEY);
    sessionStorage.removeItem(PENDING_KEY);
    return v === 'championship' || v === 'grandprix' || v === 'practice' ? v : null;
  } catch { return null; }
}

export function loadChampionship(): Championship | null {
  try { return sanitizeChampionship(JSON.parse(localStorage.getItem(CHAMP_KEY) ?? 'null'), isTrackId); } catch { return null; }
}

export function saveChampionship(c: Championship | null): void {
  try {
    if (c) localStorage.setItem(CHAMP_KEY, JSON.stringify(c)); else localStorage.removeItem(CHAMP_KEY);
  } catch { /* storage unavailable: the championship lasts only for this page */ }
}
