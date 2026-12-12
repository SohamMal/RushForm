import * as THREE from 'three';
import { TEAMS } from '../sim/race/roster';
import type { Race, RaceCar } from '../sim/race/race';

/** At most this many tags at once, nearest first, and only for cars this close (m). */
const MAX_TAGS = 5, RANGE = 90;
/** Height above the road the tag points at (m): just over the airbox. */
const HEIGHT = 1.45;

/** A team colour that shows on a dark panel: the darkest liveries use their accent. */
export function teamMark(team: number): string {
  const { base, accent } = TEAMS[team];
  const n = parseInt(base.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 90 ? accent : base;
}

/** Position and surname floating over the cars nearby. */
export class NameTags {
  private readonly tags = Array.from({ length: MAX_TAGS }, () => {
    const el = document.createElement('div');
    el.className = 'name-tag';
    el.hidden = true;
    document.body.appendChild(el);
    return el;
  });
  private readonly point = new THREE.Vector3();

  /** `place` gives the drawn position of a car. Pass a null race to hide every tag. */
  update(race: Race | null, camera: THREE.Camera, width: number, height: number, place: (c: RaceCar) => THREE.Vector3): void {
    const seen: { car: RaceCar; x: number; y: number; d: number }[] = [];
    if (race) for (const car of race.cars) {
      if (car.isPlayer || car.retired) continue;
      this.point.copy(place(car)).setY(HEIGHT);
      const d = this.point.distanceTo(camera.position);
      if (d > RANGE) continue;
      this.point.project(camera);
      if (this.point.z > 1 || this.point.z < -1 || Math.abs(this.point.x) > 0.95 || Math.abs(this.point.y) > 0.9) continue;
      seen.push({ car, d, x: (this.point.x + 1) * width / 2, y: (1 - this.point.y) * height / 2 });
    }
    seen.sort((a, b) => a.d - b.d);
    const placed: { x: number; y: number }[] = [];
    this.tags.forEach((el, i) => {
      const s = seen[i];
      el.hidden = !s;
      if (!s) return;
      // Cars in a line would stack their tags: lift a tag clear of the nearer ones.
      let y = s.y;
      for (const o of placed) if (Math.abs(o.x - s.x) < 100 && Math.abs(o.y - y) < 27) y = o.y - 27;
      placed.push({ x: s.x, y });
      const name = s.car.driver.name.split(' ').slice(-1)[0];
      const label = `${s.car.position} ${name}`;
      if (el.dataset.label !== label) {
        el.dataset.label = label;
        const pos = document.createElement('span'), bar = document.createElement('i'), who = document.createElement('span');
        pos.textContent = String(s.car.position);
        bar.style.background = teamMark(s.car.driver.team);
        who.textContent = name;
        el.replaceChildren(pos, bar, who);
      }
      el.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    });
  }
}
