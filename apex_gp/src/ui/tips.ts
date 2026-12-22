/**
 * In-game tips: show a feature at the moment it is useful (camera on a straight, rear view when
 * attacked, assists after going off). The game decides WHEN; this class enforces the rules:
 * one tip at a time, at most one every 45 s, each tip at most twice ever, never again once the
 * player has used the feature. Counts live in the browser, like the other settings.
 */
export type TipId = 'camera' | 'rear' | 'assists' | 'line' | 'corner';

export interface Tip {
  /** Key shown on the key cap (keyboard players only). */
  key: string;
  title: string;
  sub: string;
  /** Optional button (e.g. "Easy assists"); on touch screens a tap on the tip does this. */
  action?: { label: string; run: () => void };
}

const STORE = 'rushform.tips.v1';
const GAP_MS = 45_000;
const SHOW_MS = 6_000;
const MAX_SHOWS = 2;

interface Saved { shown: Partial<Record<TipId, number>>; used: Partial<Record<TipId, boolean>> }

export class Tips {
  readonly el = document.createElement('div');
  private saved: Saved = { shown: {}, used: {} };
  private current: TipId | null = null;
  private lastShown = -Infinity;
  private timer = 0;

  constructor() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Saved | null;
      if (raw && typeof raw === 'object') this.saved = { shown: raw.shown ?? {}, used: raw.used ?? {} };
    } catch { /* first visit or storage blocked: tips still work for this visit */ }
    this.el.className = 'tip-toast';
    this.el.setAttribute('role', 'status');
    document.body.appendChild(this.el);
  }

  get visible(): boolean { return this.current !== null; }

  /** Could this tip be shown now? (Cheap: call before working out an expensive trigger.) */
  wants(id: TipId): boolean {
    return !this.saved.used[id] && (this.saved.shown[id] ?? 0) < MAX_SHOWS && this.current === null && performance.now() - this.lastShown >= GAP_MS;
  }

  /** Show a tip if the rules allow it. `input` says how the player drives: keys are only shown for the keyboard. */
  offer(id: TipId, tip: Tip, input: 'keyboard' | 'touch' | 'gamepad'): boolean {
    if (!this.wants(id)) return false;
    this.current = id;
    this.lastShown = performance.now();
    this.saved.shown[id] = (this.saved.shown[id] ?? 0) + 1;
    this.save();
    const touch = input === 'touch';
    this.el.classList.toggle('touch', touch);
    this.el.innerHTML = `${input === 'keyboard' ? `<span class="tip-key${tip.key.length > 1 ? ' long' : ''}">${tip.key}</span>` : ''}
      <span class="tip-text"><b>${tip.title}</b><small>${tip.sub}</small></span>
      ${tip.action && !touch ? `<button class="tip-act">${tip.action.label}</button>` : ''}
      <button class="tip-x" aria-label="Hide tip">✕</button>`;
    this.el.querySelector('.tip-x')!.addEventListener('click', (e) => { e.stopPropagation(); this.hide(); });
    this.el.querySelector('.tip-act')?.addEventListener('click', (e) => { e.stopPropagation(); this.run(id, tip); });
    // On a touch screen the whole tip is the button.
    this.el.onclick = touch ? () => this.run(id, tip) : null;
    this.el.classList.add('show');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), SHOW_MS);
    return true;
  }

  /** The player used the feature: that tip never shows again (and hides if it is up). */
  used(id: TipId): void {
    if (!this.saved.used[id]) { this.saved.used[id] = true; this.save(); }
    if (this.current === id) this.hide();
  }

  hide(): void {
    clearTimeout(this.timer);
    this.current = null;
    this.el.classList.remove('show');
  }

  private run(id: TipId, tip: Tip): void {
    tip.action?.run();
    this.used(id);
  }

  private save(): void {
    try { localStorage.setItem(STORE, JSON.stringify(this.saved)); } catch { /* session only */ }
  }
}
