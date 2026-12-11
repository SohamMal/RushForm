import type { Flag } from '../sim/race/raceControl';
import type { PenaltyKind } from '../sim/race/stewards';
import type { Compound } from '../sim/race/stint';

/**
 * What the race engineer says. Short, plain, written to be heard: numbers are words, no symbols,
 * one idea per line. Where a call repeats often (a flag, a penalty) there are two or three phrasings,
 * picked in turn so the same words are not heard twice in a row.
 */
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const word = (n: number) => WORDS[n] ?? String(n);
export const tyres = (c: Compound): string => c === 'soft' ? 'softs' : c === 'hard' ? 'hards' : c === 'intermediate' ? 'intermediates' : 'wets';

const counters = new Map<string, number>();
const rotate = (key: string, options: readonly string[]): string => {
  const n = counters.get(key) ?? 0;
  counters.set(key, n + 1);
  return options[n % options.length];
};
/** Start the phrasing rotation from the beginning (a new race, and tests). */
export const resetLines = (): void => counters.clear();

export const lines = {
  lightsOut: () => 'Lights out, and away we go.',

  start: (compound: Compound, boxLap: number, next: Compound) =>
    Number.isFinite(boxLap)
      ? `Radio check. Starting on ${tyres(compound)}. Plan is to box on lap ${boxLap} for ${tyres(next)}.`
      : `Radio check. Starting on ${tyres(compound)}.`,

  flag: (flag: Flag, sector?: number): string => {
    switch (flag) {
      case 'yellow': return sector === undefined
        ? rotate('yellow', ['Yellow flag. Be ready to lift.', 'Yellow, yellow. Incident ahead.'])
        : rotate('yellow', [`Yellow flag, sector ${word(sector + 1)}. Be ready to lift.`, `Yellow, yellow, sector ${word(sector + 1)}.`]);
      case 'vsc': return 'Virtual safety car, virtual safety car. Stay above the delta.';
      case 'safety': return rotate('safety', ['Safety car, safety car. Pit lane is closed. Form up behind it.', 'Safety car deployed. Pit lane closed. Hold your position.']);
      case 'restart': return 'Safety car in this lap. Stay in position, the restart is coming.';
      case 'green': return rotate('green', ['Green, green, green. We are racing.', 'Track is green. Push.']);
    }
  },

  pitLane: (open: boolean) => open ? 'Pit lane is open.' : 'Pit lane is closed.',
  lapped: () => 'Lapped cars are being waved by.',

  penalty: (kind: PenaltyKind, seconds: number, reason: string): string => {
    if (kind === 'time') return `${reason}. The stewards have given us a ${word(seconds)} second penalty.`;
    if (kind === 'drivethrough') return `${reason}. Drive-through penalty. Serve it within three laps, and do not stop in the box.`;
    return `${reason}. Stop-go penalty, ten seconds. Come in to serve it. No tyres.`;
  },
  served: (kind: Exclude<PenaltyKind, 'time'>) => kind === 'drivethrough' ? 'Drive-through served. Now push.' : 'Stop-go served. Go, go, go.',
  trackLimits: (left: number) => left <= 0 ? 'Track limits. That is a penalty.' : `Track limits. Keep it on the track. ${word(left)} ${left === 1 ? 'warning' : 'warnings'} left.`,

  boxConfirm: (lap: number, next: Compound) => `Copy. Box on lap ${word(lap) === String(lap) ? lap : word(lap)}, for ${tyres(next)}.`,
  windowClosed: () => 'Pit window is closed. Stay out to the flag.',
  nextTyre: (next: Compound) => `Confirmed. Next set is ${tyres(next)}.`,
  pitEntry: (service: 'tyres' | 'drivethrough' | 'stopgo') =>
    service === 'drivethrough' ? 'Drive-through. Limiter on. Do not stop.' :
    service === 'stopgo' ? 'Stop-go. Limiter on. Stop in your box.' : 'Pit lane. Limiter on. Stop in your box.',
  stopGoHold: () => 'Stop-go. Hold for ten seconds. No tyres.',
  hold: () => 'Hold position. Car coming down the lane.',
  release: (compound: Compound) => `${tyres(compound)[0].toUpperCase()}${tyres(compound).slice(1)} fitted. Release, release.`,
  forecast: (rec: 'intermediate' | 'wet' | 'soft') =>
    rec === 'wet' ? 'Heavy rain. We need wet tyres.' : rec === 'intermediate' ? 'Rain is coming. We recommend intermediates.' : 'The track is drying. Slicks are coming back.',
};
