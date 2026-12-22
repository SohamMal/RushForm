/**
 * The end of the loading screen (the #boot element in index.html). While the game loads, CSS alone builds
 * the car; once it is ready the wheels go on, the car fires up and drives off, and a slanted wipe shows the
 * menu behind. Any key or click skips it.
 */

import type { TrackId } from '../sim/factory';
import { TRACK_META, trackMapSvg } from './trackMeta';

/** How long the parts take to lock on (loader.css): the wheels wait for this even if loading was quicker. */
export const BUILD_SECONDS = 2.6;

/** The circuit-map load: draw the circuit being travelled to. Called as soon as the game knows it. */
export function prepareLoader(trackId: TrackId): void {
  const boot = document.getElementById('boot');
  if (boot?.dataset.kind !== 'map') return;
  const map = boot.querySelector('.ld-map')!;
  map.innerHTML = trackMapSvg(trackId);
  const road = map.querySelector('path');
  if (road) {
    road.setAttribute('class', 'ld-road');
    const draw = road.cloneNode() as SVGPathElement;
    draw.setAttribute('class', 'ld-draw');
    draw.setAttribute('pathLength', '100');
    road.after(draw);
  }
  boot.querySelector('.ld-circuit .ld-caption')!.textContent = `Next stop · ${TRACK_META[trackId].country}`;
}

/** Take the loading screen away without an ending (reduced motion). */
export function dropLoader(): void {
  document.getElementById('boot')?.remove();
}

/** `direct`: the game is going straight into a session, so just wipe the screen away. */
export async function finishLoader(direct = false, atLeastMs = 0): Promise<void> {
  const boot = document.getElementById('boot');
  if (!boot) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { dropLoader(); return; }
  let skip = false;
  let wake = () => {};
  const onSkip = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); skip = true; wake(); };
  window.addEventListener('keydown', onSkip, true);
  boot.addEventListener('pointerdown', onSkip);
  const wait = (ms: number) => new Promise<void>((resolve) => {
    if (skip) { resolve(); return; }
    wake = resolve;
    setTimeout(resolve, ms);
  });
  const done = () => {
    window.removeEventListener('keydown', onSkip, true);
    dropLoader();
  };
  if (direct || boot.dataset.kind !== 'build') {
    // Long enough to see the animation, however quick the load was.
    await wait(atLeastMs - performance.now());
    if (boot.dataset.kind !== 'build') { boot.classList.add('ld-ready', 'ld-launch'); await wait(520); }
    boot.classList.add('ld-gone');
    await wait(500);
    done();
    return;
  }
  // performance.now() counts from the start of the page load, when the CSS animation began.
  await wait(BUILD_SECONDS * 1000 - performance.now());
  boot.classList.add('ld-ready');
  await wait(800); // the wheels slam on
  boot.classList.add('ld-built');
  await wait(700); // flash, flames and smoke
  boot.classList.add('ld-launch');
  await wait(520);
  boot.classList.add('ld-gone');
  await wait(500);
  done();
}
