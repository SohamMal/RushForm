/**
 * What happens after the player takes the flag: a short cool-down drive, the podium, then the results.
 * This holds the timing and the on-screen cards; the car is driven by the race and the scene by render/podium.
 * Enter (or the button) moves on at any time.
 */
export type FinishStage = 'off' | 'cooldown' | 'podium';

export const COOLDOWN_SECONDS = 10;
export const PODIUM_SECONDS = 14;

export interface FinishHooks {
  /** The podium is about to show: put the ceremony up. */
  podium(): void;
  /** The show is over (finished or skipped): show the results. */
  results(): void;
}

/** The player's race on the finish card: up to three figures, each with its label. */
export interface FinishCard { track: string; stats: readonly (readonly [string, string])[] }

export interface PodiumCard { position: number; name: string; team: string; colour: string; me: boolean }

export class FinishShow {
  stage: FinishStage = 'off';
  /** Seconds in the current stage. */
  time = 0;
  private hooks: FinishHooks | null = null;

  constructor(private readonly el: HTMLElement | null = null) {
    this.el?.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('button')) this.next(); });
  }

  get active(): boolean { return this.stage !== 'off'; }

  start(position: number, hooks: FinishHooks, card?: FinishCard): void {
    this.hooks = hooks;
    this.stage = 'cooldown'; this.time = 0;
    const result = !card ? `<div class="fs-flag">CHEQUERED FLAG · P${position}</div>` : `<div class="fs-result"><i class="fs-chequer"></i>
      <span>Chequered flag · ${card.track}</span><b>P${position}</b>
      <h2>${position === 1 ? 'Race win' : position <= 3 ? 'Podium finish' : position <= 10 ? 'In the points' : 'Finished'}</h2>
      <div>${card.stats.map(([value, label]) => `<p><strong>${value}</strong><small>${label}</small></p>`).join('')}</div></div>`;
    this.draw(`${result}<button type="button">Skip ⏎</button>`);
  }

  /** The names under the podium. */
  cards(cards: readonly PodiumCard[]): void {
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    this.draw(`<div class="fs-podium">${cards.map((c) => `<div class="fs-card p${c.position}${c.me ? ' me' : ''}" style="border-color:${c.colour}"><b>${c.position}</b><span>${esc(c.name)}<small>${esc(c.team)}</small></span></div>`).join('')}</div><button type="button">Results ⏎</button>`);
  }

  update(dt: number): void {
    if (this.stage === 'off') return;
    this.time += dt;
    if (this.time >= (this.stage === 'cooldown' ? COOLDOWN_SECONDS : PODIUM_SECONDS)) this.next();
  }

  next(): void {
    if (this.stage === 'cooldown') { this.stage = 'podium'; this.time = 0; this.hooks?.podium(); }
    else if (this.stage === 'podium') { const h = this.hooks; this.cancel(); h?.results(); }
  }

  cancel(): void {
    this.stage = 'off'; this.time = 0; this.hooks = null;
    this.draw('');
  }

  private draw(html: string): void {
    if (!this.el) return;
    this.el.innerHTML = html;
    this.el.classList.toggle('show', !!html);
  }
}

/** A short original fanfare for the podium, played through the game's mixer so mute and volume apply. */
export function playFanfare(ctx: AudioContext | null, out: AudioNode | null): void {
  if (!ctx || !out) return;
  const notes: [number, number, number][] = [ // frequency, start, length
    [392, 0, 0.16], [523.3, 0.18, 0.16], [659.3, 0.36, 0.3], [587.3, 0.7, 0.16], [659.3, 0.88, 0.16], [784, 1.06, 0.9],
    [523.3, 1.06, 0.9], [392, 1.06, 0.9],
  ];
  for (const [f, at, len] of notes) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at + 0.05;
    o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + len + 0.02);
  }
}
