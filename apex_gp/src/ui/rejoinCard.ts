/** "Back on track in 3" on a computer, with Now and Cancel (a phone shows it in its message slot). */
export class RejoinCard {
  private readonly el = document.createElement('div');
  private readonly text: HTMLElement;

  constructor(now: () => void, cancel: () => void) {
    this.el.className = 'rejoin-card';
    this.el.setAttribute('role', 'status');
    this.el.innerHTML = '<b></b><button data-r="now">Now</button><button data-r="cancel">Cancel</button>';
    this.text = this.el.querySelector('b')!;
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      b.blur(); // a later Space or Enter is for the car
      if (b.dataset.r === 'now') now(); else cancel();
    });
    document.body.append(this.el);
  }

  show(left: number | null): void {
    this.el.classList.toggle('show', left !== null);
    if (left === null) return;
    const text = rejoinText(left);
    if (this.text.textContent !== text) this.text.textContent = text;
  }
}

export const rejoinText = (left: number): string => left > 0 ? `Back on track in ${left}` : 'Waiting for a gap';
