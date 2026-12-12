import { TEAMS } from '../sim/race/roster';
import type { Race } from '../sim/race/race';

/** Metres shown ahead of and behind the car. */
const AHEAD = 210, BEHIND = 60, STEP = 6;
const W = 110, H = 300, PX = 1.1, BASE = H - BEHIND * PX - 4;

/** The road ahead in the driver's frame: the player is the red arrow, other cars are dots in team colours. */
export class RoadStrip {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d');
  private last = -Infinity;

  constructor() {
    this.canvas.width = W * 2;
    this.canvas.height = H * 2;
    this.canvas.className = 'road-strip';
    this.canvas.hidden = true;
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Road ahead and nearby cars');
    document.body.appendChild(this.canvas);
  }

  update(race: Race | null, now: number): void {
    const ctx = this.ctx;
    if (this.canvas.hidden !== !race) this.canvas.hidden = !race;
    if (!race || !ctx || now - this.last < 80) return;
    this.last = now;
    const sim = race.player.sim, me = sim.vehicle, track = sim.track;
    const c = Math.cos(me.yaw), s = Math.sin(me.yaw);
    const at = (x: number, y: number): [number, number] => {
      const dx = x - me.x, dy = y - me.y;
      return [W / 2 - (dy * c - dx * s) * PX * 0.7, BASE - (dx * c + dy * s) * PX];
    };
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let d = -BEHIND; d <= AHEAD; d += STEP) {
      const p = track.poseAt(track.wrapS(sim.s + d), 0);
      ctx.lineTo(...at(p.x, p.y));
    }
    ctx.strokeStyle = '#10131acc'; ctx.lineWidth = 16; ctx.stroke();
    ctx.strokeStyle = '#9fe870'; ctx.lineWidth = 5; ctx.stroke();
    for (const car of race.cars) {
      if (car.isPlayer || car.retired) continue;
      const v = car.sim.vehicle;
      if ((v.x - me.x) ** 2 + (v.y - me.y) ** 2 > AHEAD * AHEAD) continue;
      ctx.beginPath();
      ctx.arc(...at(v.x, v.y), 7, 0, 2 * Math.PI);
      ctx.fillStyle = TEAMS[car.driver.team].base; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(W / 2, BASE - 16); ctx.lineTo(W / 2 + 13, BASE + 14); ctx.lineTo(W / 2, BASE + 6); ctx.lineTo(W / 2 - 13, BASE + 14);
    ctx.closePath();
    ctx.fillStyle = '#ff2d3a'; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  }
}
