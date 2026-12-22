/**
 * For trying the career without racing the whole junior series. Only in the dev server (main.ts).
 *   ?career=offers           the junior series is won; choose your first team
 *   ?career=offers&place=5   the same, but finishing fifth in every junior race
 *   ?career=restore          put back the career you had before skipping
 */
import { RACE_TRACKS, isTrackId } from '../sim/factory';
import { ACADEMIES, chooseAcademy, finishJunior, newCareer, recordRound, type Career } from '../sim/career/career';
import { exportCareer, importCareer, loadCareer } from '../sim/career/store';
import { isComplete } from '../sim/race/championship';

const BACKUP = 'rushform.career.beforeSkip';
const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

/** True if the page address asked for a career to be set up (it is then saved through `set`). */
export function skipJuniors(set: (c: Career) => void): boolean {
  const url = new URL(location.href);
  const want = url.searchParams.get('career');
  if (want !== 'offers' && want !== 'restore') return false;
  const place = Math.min(6, Math.max(1, Math.trunc(Number(url.searchParams.get('place'))) || 1));
  // Once only: a later reload (a circuit change) must not do it again.
  url.searchParams.delete('career');
  url.searchParams.delete('place');
  history.replaceState(null, '', url);

  if (want === 'restore') {
    const saved = importCareer(localStorage.getItem(BACKUP) ?? '', isTrackId);
    if (saved.ok) { set(saved.career); localStorage.removeItem(BACKUP); }
    return true;
  }
  const old = loadCareer(localStorage, isTrackId)?.career;
  // The first save that gets replaced is the one worth keeping.
  if (old && !localStorage.getItem(BACKUP)) localStorage.setItem(BACKUP, exportCareer(old, Date.now()));
  let c = newCareer({ seed: old?.seed ?? Date.now(), name: old?.player.name, difficulty: old?.difficulty, penalties: old?.penalties, laps: old?.laps, rounds: old?.rounds, now: Date.now() });
  c = chooseAcademy(c, old?.academy ?? ACADEMIES[0].id, RACE_TRACKS);
  while (!isComplete(c.junior!.championship)) {
    const order = c.junior!.field.map((d) => d.code);
    order.splice(place - 1, 0, 'YOU');
    c = recordRound(c, order.map((code, i) => ({ code, points: POINTS[i] ?? 0 })));
  }
  set(finishJunior(c));
  return true;
}
