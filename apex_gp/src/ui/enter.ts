/** Play a screen's entrance animation once (ui.css ".enter"); later redraws of the same screen stay still. */
const timers = new WeakMap<HTMLElement, number>();

/** Told about every screen change (the menu sound plays a whoosh). */
let listener: () => void = () => {};
export function onEnter(fn: () => void): void { listener = fn; }

export function playEnter(el: HTMLElement): void {
  listener();
  clearTimeout(timers.get(el));
  el.classList.remove('enter');
  void el.offsetWidth; // restart the animations
  el.classList.add('enter');
  timers.set(el, window.setTimeout(() => el.classList.remove('enter'), 1100));
}
