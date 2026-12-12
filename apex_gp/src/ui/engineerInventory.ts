import { compose, clipKey } from '../audio/engineerClips';
import { lines, strategyLines, resetLines, PENALTY_REASONS, word, surname } from './engineerLines';
import { AI_DRIVERS as DRIVERS } from '../sim/race/roster';
import type { Flag } from '../sim/race/raceControl';
import type { Compound } from '../sim/race/stint';

/**
 * Everything the engineer can say, enumerated, so it can be recorded (tools/voice/generate.py) and so a test can prove the
 * recordings cover every line. Not part of the game: nothing imports it.
 */
const COMPOUNDS: Compound[] = ['soft', 'medium', 'hard', 'intermediate', 'wet'];
const FLAGS: Flag[] = ['yellow', 'vsc', 'safety', 'restart', 'green'];

/** Every line the catalogue can produce, with the changing parts marked. Rotating phrasings are all visited. */
export function sampleLines(): string[] {
  resetLines();
  const out: string[] = [];
  const names = DRIVERS.map((d) => surname(d.name));
  for (let round = 0; round < 4; round++) {
    for (const f of FLAGS) { out.push(lines.flag(f)); for (const sector of [0, 1, 2]) out.push(lines.flag(f, sector)); }
  }
  out.push(lines.finishWin(), lines.finishPodium(), lines.finishPoints(), lines.finishOther());
  out.push(lines.formationStart(), lines.formationWaiting(), lines.formationParking(), lines.formationDone());
  out.push(lines.lightsOut(), lines.windowClosed(), lines.handBack(), lines.stopGoHold(), lines.hold(), lines.lapped());
  for (const open of [true, false]) out.push(lines.pitLane(open));
  for (const c of COMPOUNDS) for (const stay of [true, false]) out.push(lines.tyreAdvice(c, stay));
  for (const c of COMPOUNDS) {
    for (const n of COMPOUNDS) out.push(lines.start(c, 5, n), lines.boxConfirm(7, n));
    out.push(lines.start(c, Infinity, 'hard'), lines.nextTyre(c), lines.release(c));
  }
  for (const r of PENALTY_REASONS) {
    out.push(lines.penalty('time', 5, r), lines.penalty('drivethrough', 0, r), lines.penalty('stopgo', 10, r));
  }
  for (const k of ['drivethrough', 'stopgo'] as const) out.push(lines.served(k));
  for (const left of [0, 1, 2, 3]) out.push(lines.trackLimits(left));
  for (const s of ['tyres', 'drivethrough', 'stopgo'] as const) out.push(lines.pitEntry(s));
  for (const rec of ['intermediate', 'wet', 'soft'] as const) out.push(lines.forecast(rec));
  for (const cause of ['engine', 'puncture', 'crash'] as const) for (const sector of [0, 1, 2]) for (const n of [...names, undefined]) out.push(lines.incident(cause, sector, n));
  for (const sector of [0, 1, 2]) out.push(lines.incident('debris', sector));
  out.push(strategyLines.gaps(1.2, Infinity), strategyLines.gaps(Infinity, 0.8), strategyLines.gaps(1.2, 0.8));
  for (const c of COMPOUNDS) { out.push(strategyLines.tyresHalf(5, c)); }
  out.push(strategyLines.tyresHalf(Infinity, 'hard'), strategyLines.tyresGone(), strategyLines.cheapStop('vsc'), strategyLines.cheapStop('safety'));
  for (const n of names) out.push(strategyLines.rivalAhead(n), strategyLines.rivalBehind(n));
  return out;
}

/** Words that fill the gaps, recorded one by one: numbers, tyre names, driver surnames, penalty reasons. */
export function slotVocabulary(): string[] {
  const nums: string[] = [];
  for (let n = 0; n <= 25; n++) nums.push(...word(n).split(' '));
  return [...new Set([
    ...nums, 'thirty', 'forty', 'fifty', 'point',
    ...COMPOUNDS.map((c) => (c === 'soft' ? 'softs' : c === 'medium' ? 'mediums' : c === 'hard' ? 'hards' : c === 'intermediate' ? 'intermediates' : 'wets')),
    ...DRIVERS.map((d) => surname(d.name)), 'a car', ...PENALTY_REASONS,
  ].map(clipKey))];
}

export interface ClipSpec { key: string; /** Text to record, with the punctuation that sets the intonation. */ text: string }

/** Every clip to record. */
export function inventory(): ClipSpec[] {
  const text = new Map<string, string>();
  const put = (key: string, spoken: string) => {
    const old = text.get(key);
    // A piece that ever ends a sentence is recorded with a falling ending.
    if (old === undefined || (/[.!?]$/.test(spoken) && !/[.!?]$/.test(old))) text.set(key, spoken);
  };
  const seen = new Set<string>();
  // Pieces of the fixed text, found by composing every sample line against an index that accepts anything.
  for (const line of sampleLines()) {
    const steps = compose(line, () => true) ?? [];
    for (const s of steps) {
      if (s.slot) continue;
      seen.add(s.key);
    }
    // Re-read the fixed text to keep its original capitalisation and closing punctuation for the recording.
    for (const part of line.split(/(\{[^}]*\})/)) {
      if (!part || part.startsWith('{')) continue;
      const re = /([^.,!?;:·]*)([.,!?;:·]*)\s*/g;
      for (let m = re.exec(part); m && m[0] !== ''; m = re.exec(part)) {
        const key = clipKey(m[1]);
        if (key) put(key, m[1].trim() + (/[.!?]/.test(m[2]) ? '.' : ''));
      }
    }
  }
  for (const w of slotVocabulary()) if (!text.has(w)) text.set(w, w);
  return [...text.entries()].map(([key, t]) => ({ key, text: t })).sort((a, b) => a.key.localeCompare(b.key));
}
