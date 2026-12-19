/**
 * A short look at the circuit before the lights: two aerial shots and a run up to the player's car,
 * with a name card. Enter, Escape or a click skips it. The race waits while it plays.
 */
export const FLYOVER_SECONDS = 6;

interface Pose { x: number; y: number }
export interface FlyoverTrack { length: number; poseAt(s: number, lateral: number): Pose }
export interface Shot { pos: [number, number, number]; target: [number, number, number] }

const ease = (u: number) => u * u * (3 - 2 * u);

/** Camera for a time in the flyover; `carS` is where the player's car waits on the grid. */
export function flyoverShot(track: FlyoverTrack, carS: number, time: number): Shot {
  const t = Math.max(0, Math.min(FLYOVER_SECONDS - 1e-6, time));
  const at = (s: number, lateral: number, height: number): [number, number, number] => {
    const p = track.poseAt(((s % track.length) + track.length) % track.length, lateral);
    return [p.x, height, -p.y];
  };
  const third = FLYOVER_SECONDS / 3;
  const part = Math.floor(t / third), u = ease((t - part * third) / third);
  if (part === 0) { // high over the far side of the lap
    const s = track.length * 0.45 + u * 140;
    return { pos: at(s, 45, 55), target: at(s + 90, 0, 0) };
  }
  if (part === 1) { // lower, coming onto the main straight
    const s = carS - 330 + u * 150;
    return { pos: at(s, -14, 16), target: at(s + 60, 0, 1) };
  }
  // Down the grid to just behind the player's car.
  const s = carS - 80 + u * 72;
  return { pos: at(s, 7 * (1 - u), 9 - u * 6.4), target: at(carS + 8, 0, 0.8) };
}

export class Flyover {
  active = false;
  time = 0;
  private readonly el = document.createElement('div');
  private carS = 0;

  constructor(private readonly track: FlyoverTrack) {
    this.el.className = 'flyover';
    this.el.hidden = true;
    document.body.appendChild(this.el);
    this.el.addEventListener('click', () => this.stop());
    window.addEventListener('keydown', (e) => {
      if (!this.active || (e.code !== 'Enter' && e.code !== 'Escape')) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) this.stop();
    }, true);
  }

  start(carS: number, kicker: string, name: string, facts: readonly string[]): void {
    this.carS = carS; this.time = 0; this.active = true;
    this.el.innerHTML = `<div class="fo-card"><span></span><h2></h2><p>${facts.map(() => '<i></i>').join('')}</p></div><button type="button">Skip ⏎</button>`;
    this.el.querySelector('span')!.textContent = kicker;
    this.el.querySelector('h2')!.textContent = name;
    this.el.querySelectorAll('i').forEach((e, i) => { e.textContent = facts[i]; });
    this.el.hidden = false;
    document.body.classList.add('flying');
  }

  update(dt: number): Shot | null {
    if (!this.active) return null;
    this.time += dt;
    if (this.time >= FLYOVER_SECONDS) { this.stop(); return null; }
    return flyoverShot(this.track, this.carS, this.time);
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.el.hidden = true;
    document.body.classList.remove('flying');
    this.onEnd();
  }

  onEnd: () => void = () => {};
}
