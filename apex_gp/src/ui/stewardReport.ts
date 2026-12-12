import type { Race } from '../sim/race/race';
import { formatLap } from './hud';

/** Official decisions use game-authored reasons and roster codes. */
export function stewardReport(r: Race): string {
  const notices = r.control.notices;
  if (!notices.length) return penaltySummary(r);
  const rows = notices.map(n => '<li><time>' + formatLap(n.time) + '</time> ' + n.text + '</li>').join('');
  return penaltySummary(r) + '<details class="steward-log"><summary>Race control decisions (' + notices.length +
    ')</summary><ol>' + rows + '</ol></details>';
}

/** Every penalty of the race and what became of it. Empty when the stewards were switched off. */
export function penaltySummary(r: Race): string {
  const s = r.stewards;
  if (!s.active) return '';
  if (!s.penalties.length) return '<p class="steward-clean">Stewards: no penalties issued.</p>';
  const rows = s.penalties.map((p) => {
    const car = r.cars[p.car];
    const status = p.kind === 'time' ? 'Added to race time' : p.served ? 'Served in the pit lane' : p.converted ? 'Not served · +' + (p.kind === 'drivethrough' ? 20 : 30) + 's' : 'Still owed';
    return '<tr><td>' + car.driver.code + '</td><td>' + s.describe(p) + '</td><td>' + p.reason + '</td><td>' + status + '</td></tr>';
  }).join('');
  return '<table class="steward-penalties"><caption>Penalties</caption><tbody>' + rows + '</tbody></table>';
}
