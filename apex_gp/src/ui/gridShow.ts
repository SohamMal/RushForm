import { driverArt } from './careerHub';
import type { Team } from '../sim/race/roster';

/**
 * The starting grid before a career race: two drivers at a time beside the grid ladder. The front row first,
 * then the player's row. Enter moves on, Escape goes straight to the start.
 */
export interface GridSlot { code: string; name: string; team: Team; teamName: string; number: number; time: string; me: boolean }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const place = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

export class GridShow {
  readonly el = document.createElement('div');
  visible = false;
  private slots: GridSlot[] = [];
  private title = '';
  /** Front-row index of each pair still to show. */
  private rows: number[] = [];
  private done: () => void = () => {};

  constructor() {
    this.el.className = 'grid-show';
    this.el.hidden = true;
    document.body.appendChild(this.el);
    window.addEventListener('keydown', (e) => {
      if (!this.visible || (e.code !== 'Enter' && e.code !== 'Escape')) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') this.finish(); else this.next();
    }, true);
  }

  show(title: string, slots: GridSlot[], done: () => void): void {
    this.title = title; this.slots = slots; this.done = done;
    const mine = slots.findIndex((s) => s.me);
    this.rows = mine > 1 ? [0, mine - (mine % 2)] : [0];
    this.visible = true; this.el.hidden = false;
    this.render();
  }

  private next(): void {
    this.rows.shift();
    if (this.rows.length) this.render(); else this.finish();
  }

  private finish(): void {
    if (!this.visible) return;
    this.visible = false; this.el.hidden = true;
    this.done();
  }

  private card(i: number): string {
    const s = this.slots[i];
    if (!s) return '<div></div>';
    const [first, ...rest] = s.name.split(' ');
    return `<div class="gs-card${s.me ? ' me' : ''}" style="--team:${s.team.accent};--base:${s.team.base}">
      <span class="gs-num">${s.number}</span>${driverArt(s.team, s.number)}
      <div class="gs-info"><span>${esc(rest.length ? first : '')}</span><b>${esc(rest.length ? rest.join(' ') : first)}</b>
        <small>${esc(s.teamName)}</small><code>${esc(s.time)}</code><em>${place(i + 1)}</em></div></div>`;
  }

  private render(): void {
    const at = this.rows[0];
    // Eight slots of the ladder around the pair being shown.
    const from = Math.max(0, Math.min(at - 2, this.slots.length - 8)) & ~1;
    const ladder = this.slots.slice(from, from + 8).map((s, k) => {
      const i = from + k;
      return `<div class="gs-slot${i === at || i === at + 1 ? ' on' : ''}" style="--team:${s.team.accent}"><i>${i + 1}</i><b class="${s.me ? 'you' : ''}">${s.me ? 'YOU' : esc(s.code)}</b></div>`;
    }).join('');
    this.el.innerHTML = `<header><div><h2>Starting grid</h2><span>${esc(this.title)}</span></div><strong>RUSHFORM</strong></header>
      <main>${this.card(at)}<div class="gs-ladder">${ladder}</div>${this.card(at + 1)}</main>
      <footer><button data-next class="primary">${this.rows.length > 1 ? 'Your row ⏎' : 'To the start ⏎'}</button><button data-skip>Skip (Esc)</button></footer>`;
    this.el.querySelector('[data-next]')!.addEventListener('click', () => this.next());
    this.el.querySelector('[data-skip]')!.addEventListener('click', () => this.finish());
  }
}
