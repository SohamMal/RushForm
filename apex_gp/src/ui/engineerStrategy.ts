import type { Race } from '../sim/race/race';
import { timeGap } from '../sim/race/strategy';
import type { RadioPriority } from '../audio/radioVoice';
import { strategyLines, surname } from './engineerLines';

type Say = (text: string, priority?: RadioPriority) => void;

/**
 * Strategy calls from the race engineer: gaps once a lap when someone is close, tyre life, what
 * rivals around you are doing in the pits (undercut and cover), and a cheap stop under a VSC or
 * safety car. Reads the race only; it never changes it.
 */
export class StrategyCalls {
  private lap = -1;
  private stops = 0;
  private half = false;
  private gone = false;
  private readonly seen = new Map<number, boolean>();
  private cautionCalled = false;

  /** Forget everything (a new race). */
  reset(): void { this.lap = -1; this.stops = 0; this.half = false; this.gone = false; this.seen.clear(); this.cautionCalled = false; }

  update(r: Race, say: Say): void {
    const p = r.player, s = p.stint;
    if (!s || !r.started || r.phase === 'complete' || p.retired) return;
    if (s.stops !== this.stops) { this.stops = s.stops; this.half = this.gone = false; }
    const onTrack = !s.active && !p.inPit;

    // Once a lap, when somebody is within a few seconds.
    const lap = p.lapsDone;
    if (lap !== this.lap) {
      this.lap = lap;
      if (lap >= 1 && onTrack && r.control.flag === 'green') {
        const i = p.position - 1;
        const ga = timeGap(p, r.order[i - 1], true), gb = timeGap(p, r.order[i + 1], false);
        if (ga < 4 || gb < 4) say(strategyLines.gaps(ga, gb), 'chatter');
      }
    }

    // Tyre life.
    if (onTrack && s.stops === 0) {
      if (!this.half && s.wear >= 0.5) { this.half = true; say(strategyLines.tyresHalf(s.boxLap, s.next)); }
      if (!this.gone && s.wear >= 0.82 && r.lapOf(p) < r.config.laps) { this.gone = true; say(strategyLines.tyresGone(), 'urgent'); }
    }

    // Rivals next to us in the order stopping for tyres.
    const i = p.position - 1;
    for (const [o, ahead] of [[r.order[i - 1], true], [r.order[i + 1], false]] as const) {
      if (!o?.stint) continue;
      const entering = o.stint.active && o.stint.service === 'tyres';
      if (entering && !this.seen.get(o.index)) {
        const gap = timeGap(p, o, ahead);
        if (s.stops === 0 && onTrack && s.wear >= 0.3 && r.lapOf(p) < r.config.laps - 1 && r.control.flag === 'green' && gap < (ahead ? 5 : 3))
          say(ahead ? strategyLines.rivalAhead(surname(o.driver.name)) : strategyLines.rivalBehind(surname(o.driver.name)));
      }
      this.seen.set(o.index, entering);
    }

    // A cheap stop under caution, once per period of caution.
    const f = r.control.flag;
    const cautionOpen = (f === 'vsc' || f === 'safety') && r.control.pitOpen;
    if (cautionOpen && !this.cautionCalled && onTrack && s.stops === 0 && s.wear >= 0.2 && r.lapOf(p) < r.config.laps - 1) {
      this.cautionCalled = true; say(strategyLines.cheapStop(f), 'urgent');
    }
    if (f === 'green') this.cautionCalled = false;
  }
}
