import type { RaceCar } from '../sim/race/race';
import { TEAMS } from '../sim/race/roster';

/**
 * Broadcast-style steward notices: a banner slides in at the top of the screen for a penalty, an investigation, a track limits
 * warning, a decision of no further action, or a served penalty. Notices queue, so a pile of them reads one after another.
 */
export type PopupKind = 'penalty' | 'investigation' | 'warning' | 'noaction' | 'served';

interface Item { kind: PopupKind; code: string; name: string; number: number; colour: string; headline: string; detail: string; me: boolean }

const LABEL: Record<PopupKind, string> = {
  penalty: 'PENALTY', investigation: 'UNDER INVESTIGATION', warning: 'WARNING', noaction: 'NO FURTHER ACTION', served: 'PENALTY SERVED',
};
/** Seconds each kind stays up. */
const HOLD: Record<PopupKind, number> = { penalty: 3.5, investigation: 3.5, warning: 3.5, noaction: 3.5, served: 3.5 };
const MAX_QUEUE = 4;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

export class StewardPopup {
  private readonly el = document.createElement('div');
  private readonly queue: Item[] = [];
  private left = 0;
  private current: Item | null = null;

  constructor() {
    this.el.className = 'steward-popup';
    this.el.setAttribute('role', 'status');
    document.body.append(this.el);
  }

  show(kind: PopupKind, car: RaceCar, headline: string, detail = ''): void {
    const team = TEAMS[car.driver.team];
    const item: Item = {
      kind, code: car.driver.code, name: car.driver.name.split(' ').slice(-1)[0].toUpperCase(), number: car.driver.number,
      colour: team.base, headline, detail, me: car.isPlayer,
    };
    this.queue.push(item);
    // A pile-up of notices should not run for a minute: drop the oldest ones that are not penalties.
    while (this.queue.length > MAX_QUEUE) {
      const i = this.queue.findIndex((q) => q.kind !== 'penalty');
      this.queue.splice(i < 0 ? 0 : i, 1);
    }
  }

  clear(): void { this.queue.length = 0; this.current = null; this.left = 0; this.el.classList.remove('show'); }

  /** Call every frame; `hidden` keeps the banner away while a menu or modal is open. */
  update(dt: number, hidden: boolean): void {
    if (hidden) { this.el.classList.remove('show'); return; }
    if (this.current) {
      this.left -= dt;
      if (this.left <= 0) { this.current = null; this.el.classList.remove('show'); this.left = 0.35; }
      return;
    }
    if (this.left > 0) { this.left -= dt; return; } // short gap so consecutive banners read as separate
    const next = this.queue.shift();
    if (!next) return;
    this.current = next;
    this.left = HOLD[next.kind];
    this.el.className = `steward-popup show ${next.kind}${next.me ? ' me' : ''}`;
    this.el.innerHTML = `<div class="sp-tag" style="background:${next.colour}">${esc(next.code)}</div>`
      + `<div class="sp-body"><div class="sp-top"><b>${LABEL[next.kind]}</b><span>${esc(next.name)} · #${next.number}</span></div>`
      + `<div class="sp-head">${esc(next.headline)}</div>${next.detail ? `<div class="sp-detail">${esc(next.detail)}</div>` : ''}</div>`;
  }
}
