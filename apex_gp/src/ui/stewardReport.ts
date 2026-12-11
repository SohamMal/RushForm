import type { Race } from '../sim/race/race';
import { formatLap } from './hud';

/** Official decisions use game-authored reasons and roster codes. */
export function stewardReport(r: Race): string {
  const notices = r.control.notices;
  if (!notices.length) return '';
  const rows = notices.map(n => '<li><time>' + formatLap(n.time) + '</time> ' + n.text + '</li>').join('');
  return '<details class="steward-log"><summary>Race control decisions (' + notices.length +
    ')</summary><ol>' + rows + '</ol></details>';
}

export function drillResult(r: Race): string {
  if (!r.config.controlDrill || r.phase !== 'complete') return '';
  const c = r.player;
  if (c.penalties.length || !r.control.restarted || c.lapsDone < r.config.laps)
    return '<p><b>Drill finished.</b> Complete the full distance and the restart with zero penalties for a clean result.</p>';
  const key = ['rushform.v4.control.best',r.config.trackId,r.config.laps,r.cars.length,
    r.config.difficulty,c.gridSlot].join('.');
  let best=c.finishTime, saved=false;
  try {
    const old=Number(localStorage.getItem(key));
    if (Number.isFinite(old) && old>0) best=Math.min(best,old);
    localStorage.setItem(key,String(best)); saved=true;
  } catch { /* The result still counts for this session when storage is unavailable. */ }
  return '<p><b>Clean restart challenge complete.</b> Race time ' + formatLap(c.finishTime) +
    (saved ? ' · Personal best ' + formatLap(best) : '') + '</p>';
}
