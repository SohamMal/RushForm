/**
 * Practice → race invitation: a small card at the bottom of the screen after a practice lap.
 * It never blocks driving: it hides itself after a few seconds, and Enter (or the button) starts the race.
 */
export class QuickRaceCard {
  readonly el = document.createElement('div');
  private timer = 0;
  private onRace: () => void = () => {};

  constructor() {
    this.el.className = 'quick-card';
    this.el.innerHTML = `<h3>READY TO RACE?</h3>
      <p><b>Quick race</b> · 3 laps against 9 cars</p>
      <p class="grid-line"></p>
      <div class="quick-foot"><button data-q="keep">Keep practising</button><button data-q="race" class="primary">Race now ⏎</button></div>`;
    this.el.querySelector('[data-q="keep"]')!.addEventListener('click', () => this.hide());
    this.el.querySelector('[data-q="race"]')!.addEventListener('click', () => this.onRace());
    document.body.appendChild(this.el);
  }

  get visible(): boolean { return this.el.classList.contains('show'); }

  /** `gridLine` is HTML from the game (the grid slot the player's best lap earns). */
  show(gridLine: string, onRace: () => void, seconds = 8): void {
    this.onRace = onRace;
    this.el.querySelector('.grid-line')!.innerHTML = gridLine;
    this.el.classList.add('show');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), seconds * 1000);
  }

  hide(): void {
    clearTimeout(this.timer);
    this.el.classList.remove('show');
  }
}
