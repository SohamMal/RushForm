import type { Flag } from '../sim/race/raceControl';
import type { PenaltyKind } from '../sim/race/stewards';
import type { Compound } from '../sim/race/stint';

/**
 * What the race engineer says. Short, plain, written to be heard: numbers are words, no symbols,
 * one idea per line. Where a call repeats often (a flag, a penalty) there are two or three phrasings,
 * picked in turn so the same words are not heard twice in a row.
 */
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen',
  'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty'];
/** A whole number spoken: 7 is "seven", 23 is "twenty three". */
export const word = (n: number): string => n < 20 ? WORDS[n] ?? String(n) : n < 70 ? TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + WORDS[n % 10] : '') : String(n);
export const tyres = (c: Compound): string => c === 'soft' ? 'softs' : c === 'medium' ? 'mediums' : c === 'hard' ? 'hards' : c === 'intermediate' ? 'intermediates' : 'wets';

/**
 * Written lines mark the parts that change from one call to the next in braces: `Box on lap {five} for {hards}`. The
 * recorded voice plays the fixed pieces as recorded sentences and the marked parts as recorded words, so any combination
 * can be said. `plain()` removes the braces for the caption and for the fallback speech synthesis.
 */
export const slot = (spoken: string): string => `{${spoken}}`;
export const plain = (line: string): string => line.replace(/[{}]/g, '');
/** Every penalty reason a steward or race control can give (spoken as one recorded phrase). */
export const PENALTY_REASONS = ['Causing a collision', 'Jump start', 'Leaving the track', 'Unsafe release', 'Passing under caution', 'Entered the closed pit lane',
  'Passing the safety car', 'Pit lane speeding', 'Ahead of VSC delta', 'VSC speeding', 'Track limits'] as const;
/** A driver's surname, spoken. */
export const surname = (fullName: string): string => fullName.split(' ').slice(-1)[0];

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
  finishWin: () => 'You have won the Grand Prix! Outstanding drive. Bring it home, and enjoy this one.',
  finishPodium: () => 'That is a podium! Brilliant work, everyone here is on their feet. Bring it home.',
  finishPoints: () => 'Chequered flag. Good points for us, well driven. Cool it down on the way in.',
  finishOther: () => 'Chequered flag. That was a tough one. Bring the car home, and we go again.',
  formationStart: () => 'This is the formation lap. One slow lap before the race, then we line up for the start. Follow the car ahead, and do not overtake. Press enter to skip it.',
  formationWaiting: () => 'Off you go. Follow the car ahead, or press enter to skip the lap.',
  formationParking: () => 'Nearly round. Hands off, I will park us in our grid slot.',
  formationDone: () => 'We are on the grid. Wait for lights out before you touch the throttle.',

  start: (compound: Compound, boxLap: number, next: Compound) =>
    Number.isFinite(boxLap)
      ? `Radio check. Starting on ${slot(tyres(compound))}. Plan is to box on lap ${slot(word(boxLap))} for ${slot(tyres(next))}.`
      : `Radio check. Starting on ${slot(tyres(compound))}.`,

  flag: (flag: Flag, sector?: number): string => {
    switch (flag) {
      case 'yellow': return sector === undefined
        ? rotate('yellow', ['Yellow flag. Be ready to lift.', 'Yellow, yellow. Incident ahead.'])
        : rotate('yellow', [`Yellow flag, sector ${slot(word(sector + 1))}. Be ready to lift.`, `Yellow, yellow, sector ${slot(word(sector + 1))}.`]);
      case 'vsc': return 'Virtual safety car, virtual safety car. Stay above the delta.';
      case 'safety': return rotate('safety', ['Safety car, safety car. Pit lane is closed. Form up behind it.', 'Safety car deployed. Pit lane closed. Hold your position.']);
      case 'restart': return 'Safety car in this lap. Stay in position, the restart is coming.';
      case 'green': return rotate('green', ['Green, green, green. We are racing.', 'Track is green. Push.']);
    }
  },

  pitLane: (open: boolean) => open ? 'Pit lane is open.' : 'Pit lane is closed.',
  lapped: () => 'Lapped cars are being waved by.',

  penalty: (kind: PenaltyKind, seconds: number, reason: string): string => {
    const why = slot(reason);
    if (kind === 'time') return `${why}. The stewards have given us a ${slot(word(seconds))} second penalty.`;
    if (kind === 'drivethrough') return `${why}. Drive-through penalty. Serve it within three laps, and do not stop in the box.`;
    return `${why}. Stop-go penalty, ten seconds. Come in to serve it. No tyres.`;
  },
  served: (kind: Exclude<PenaltyKind, 'time'>) => kind === 'drivethrough' ? 'Drive-through served. Now push.' : 'Stop-go served. Go, go, go.',
  trackLimits: (left: number) => left <= 0 ? 'Track limits. That is a penalty.' : `Track limits. Keep it on the track. ${slot(word(left))} ${left === 1 ? 'warning' : 'warnings'} left.`,

  /** What race control announces after an incident: who and where. */
  incident: (cause: 'engine' | 'puncture' | 'debris' | 'crash', sector: number, name?: string): string => {
    const where = `sector ${slot(word(sector + 1))}`;
    switch (cause) {
      case 'engine': return `${slot(name ?? 'a car')} has lost power and is stopping in ${where}.`;
      case 'puncture': return `${slot(name ?? 'a car')} has a puncture. Debris in ${where}.`;
      case 'debris': return `There is debris on the track in ${where}.`;
      case 'crash': return `${slot(name ?? 'a car')} has crashed in ${where}.`;
    }
  },

  boxConfirm: (lap: number, next: Compound) => `Copy. Box on lap ${slot(word(lap))}, for ${slot(tyres(next))}.`,
  windowClosed: () => 'Pit window is closed. Stay out to the flag.',
  nextTyre: (next: Compound) => `Confirmed. Next set is ${slot(tyres(next))}.`,
  pitEntry: (service: 'tyres' | 'drivethrough' | 'stopgo') =>
    service === 'drivethrough' ? 'Serving your penalty now. Drive-through. Limiter on. Do not stop.' :
    service === 'stopgo' ? 'Stop-go. Limiter on. We have the car, hands off.' : 'Pit lane. Limiter on. We have the car, hands off.',
  handBack: () => 'Your car. Go, go, go.',
  stopGoHold: () => 'Serving your penalty now. Stop-go. Hold for ten seconds. No tyres.',
  tyreAdvice: (best: Compound, canStay: boolean) =>
    `Best tyre to the flag is ${slot(tyres(best))}.` + (canStay ? ' Your current set will make it.' : ''),
  hold: () => 'Hold position. Car coming down the lane.',
  release: (compound: Compound) => `${slot(tyres(compound))} fitted. Release, release.`,
  forecast: (rec: 'intermediate' | 'wet' | 'soft') =>
    rec === 'wet' ? 'Heavy rain. We need wet tyres.' : rec === 'intermediate' ? 'Rain is coming. We recommend intermediates.' : 'The track is drying. Slicks are coming back.',
};

/** A gap in seconds, spoken: 1.2 is "one point two", 0.8 is "zero point eight". */
export function seconds(x: number): string {
  const t = Math.round(Math.abs(x) * 10);
  const whole = Math.floor(t / 10), tenth = t % 10;
  return tenth === 0 ? word(whole) : `${word(whole)} point ${word(tenth)}`;
}
/** A driver's three-letter code spoken letter by letter. */
export const say3 = (code: string): string => code.split('').join(' ');

export const strategyLines = {
  gaps: (ahead: number, behind: number): string => {
    const a = Number.isFinite(ahead) && ahead < 4, b = Number.isFinite(behind) && behind < 4;
    if (a && b) return `Gap ahead ${slot(seconds(ahead))}. Gap behind ${slot(seconds(behind))}.`;
    return a ? `Gap ahead ${slot(seconds(ahead))}.` : `Gap behind ${slot(seconds(behind))}.`;
  },
  tyresHalf: (boxLap: number, next: Compound) => Number.isFinite(boxLap)
    ? `Tyres are about half used. Plan is still to box on lap ${slot(word(boxLap))} for ${slot(tyres(next))}.`
    : 'Tyres are about half used.',
  tyresGone: () => 'Tyres are nearly gone. Box this lap.',
  rivalAhead: (name: string) => `${slot(name)} is in the pits. Box now and we come out ahead of them.`,
  rivalBehind: (name: string) => `${slot(name)} has pitted behind us. Undercut threat. Consider boxing.`,
  cheapStop: (flag: 'vsc' | 'safety') => flag === 'vsc'
    ? 'Virtual safety car. A stop now costs us less. Say box and we go.'
    : 'Pit lane is open under the safety car. A stop now costs us less. Box this lap.',
};
