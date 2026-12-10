import type { Race } from '../sim/race/race';

/** Top-down view in the driver's frame. The outer ring represents 16 metres. */
export class ProximityRadar {
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d');
  private lastUpdate = -Infinity;

  constructor() {
    this.canvas.width = this.canvas.height = 200;
    this.canvas.className = 'proximity-radar';
    this.canvas.hidden = true;
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Nearby race cars, direction of travel up');
    document.body.appendChild(this.canvas);
  }

  update(race: Race | null, now: number): void {
    const ctx = this.ctx;
    if (!race || !ctx) { this.canvas.hidden = true; return; }
    if (now - this.lastUpdate < 80) return;
    this.lastUpdate = now;
    const player = race.player.sim.vehicle;
    const c = Math.cos(player.yaw), s = Math.sin(player.yaw);
    let visible = false;
    for (const car of race.cars) {
      if (car.isPlayer) continue;
      const v = car.sim.vehicle, dx = v.x - player.x, dy = v.y - player.y;
      if (dx * dx + dy * dy > 16 * 16) continue;
      if (!visible) {
        ctx.clearRect(0, 0, 200, 200);
        ctx.strokeStyle = '#ffffff60';
        ctx.beginPath(); ctx.arc(100, 100, 84, 0, 2 * Math.PI); ctx.stroke();
        ctx.fillStyle = '#d7ff3f';
        ctx.fillRect(100 - player.p.bodyWidth * 2.5, 100 - player.p.bodyLength * 2.5, player.p.bodyWidth * 5, player.p.bodyLength * 5);
        visible = true;
      }
      const ahead = dx * c + dy * s, left = dy * c - dx * s;
      ctx.save();
      ctx.translate(100 - left * 5, 100 - ahead * 5);
      ctx.rotate(player.yaw - v.yaw);
      ctx.fillStyle = Math.abs(ahead) < player.p.bodyLength && Math.abs(left) < 4 ? '#ff853b' : '#ffffff';
      ctx.fillRect(-v.p.bodyWidth * 2.5, -v.p.bodyLength * 2.5, v.p.bodyWidth * 5, v.p.bodyLength * 5);
      ctx.restore();
    }
    this.canvas.hidden = !visible;
  }
}
