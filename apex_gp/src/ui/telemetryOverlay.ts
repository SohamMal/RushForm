import { SURFACES } from '../sim/track/surface';
import type { Simulation } from '../sim/world';

const WHEEL_LABEL = ['FL', 'FR', 'RL', 'RR'];
const HISTORY = 1000; // 10 s at 100 Hz

/**
 * Live engineering overlay (toggle with T). Everything shown comes from the simulation state or
 * the telemetry ring buffer: per-tyre friction ellipse usage, Fz/Fx/Fy, slip ratio/angle, g-g,
 * yaw rate, sideslip, aero loads and 10 s strip charts.
 */
export class TelemetryOverlay {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  visible = false;
  private readonly buf = new Float32Array(HISTORY);
  private readonly gg: { x: number; y: number }[] = [];

  constructor(parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'telemetry';
    this.canvas.width = 560; this.canvas.height = 720;
    parent.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    this.ctx = ctx;
    this.setVisible(false);
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.canvas.style.display = v ? 'block' : 'none';
  }

  draw(sim: Simulation): void {
    if (!this.visible) return;
    const c = this.ctx, v = sim.vehicle, W = this.canvas.width;
    c.clearRect(0, 0, W, this.canvas.height);
    c.fillStyle = 'rgba(7,12,18,0.86)';
    c.fillRect(0, 0, W, this.canvas.height);
    c.font = '600 12px system-ui, sans-serif';
    c.fillStyle = '#d7ff3f';
    c.fillText('TELEMETRY · live simulation state', 14, 20);

    // Friction ellipses.
    const cell = 130;
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i];
      const ox = 14 + (i % 2) * (cell + 8) + cell / 2, oy = 40 + Math.floor(i / 2) * (cell + 46) + cell / 2;
      const R = cell / 2 - 6;
      c.strokeStyle = '#3b4652'; c.lineWidth = 1;
      c.beginPath(); c.arc(ox, oy, R, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.moveTo(ox - R, oy); c.lineTo(ox + R, oy); c.moveTo(ox, oy - R); c.lineTo(ox, oy + R); c.stroke();
      const cap = w.fz > 1 ? 1 : 0;
      const nx = cap ? w.fy / (w.forces.muY * w.fz) : 0; // lateral to screen x (left = -)
      const ny = cap ? w.fx / (w.forces.muX * w.fz) : 0; // longitudinal up
      const usage = w.forces.usage;
      c.fillStyle = usage > 0.97 ? '#ff5a4f' : usage > 0.85 ? '#ffc23d' : '#d7ff3f';
      c.beginPath(); c.arc(ox - nx * R, oy - ny * R, 6, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#e8eef2';
      c.fillText(`${WHEEL_LABEL[i]}  ${SURFACES[w.surface.surface].name}`, ox - R, oy - R - 6);
      c.fillStyle = '#9fb0bf';
      c.fillText(`Fz ${(w.fz / 1000).toFixed(2)}kN  use ${(usage * 100).toFixed(0)}%`, ox - R, oy + R + 14);
      c.fillText(`κ ${(w.slipRatio * 100).toFixed(1)}%  α ${((w.slipAngle * 180) / Math.PI).toFixed(1)}°`, ox - R, oy + R + 28);
    }

    // g-g diagram.
    const gx = 300 + 115, gy = 40 + 115, GR = 100;
    c.strokeStyle = '#3b4652';
    for (const r of [1, 2, 3]) { c.beginPath(); c.arc(gx, gy, (GR * r) / 3.5, 0, Math.PI * 2); c.stroke(); }
    this.gg.push({ x: v.ay / 9.81, y: v.ax / 9.81 });
    if (this.gg.length > 240) this.gg.shift();
    c.fillStyle = 'rgba(215,255,63,0.35)';
    for (const p of this.gg) c.fillRect(gx - (p.x * GR) / 3.5 - 1, gy - (p.y * GR) / 3.5 - 1, 2, 2);
    c.fillStyle = '#d7ff3f';
    c.beginPath(); c.arc(gx - (v.ay / 9.81 * GR) / 3.5, gy - (v.ax / 9.81 * GR) / 3.5, 5, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#9fb0bf';
    c.fillText('g-g (rings 1/2/3 g)', gx - GR, gy + GR + 16);

    // Numbers.
    const D = 180 / Math.PI;
    const lines = [
      `speed ${(v.speed * 3.6).toFixed(1)} km/h   rpm ${v.rpm.toFixed(0)}   gear ${v.gear}`,
      `yaw rate ${v.r.toFixed(3)} rad/s   sideslip ${(v.sideslip * D).toFixed(2)}°`,
      `ax ${(v.ax / 9.81).toFixed(2)} g   ay ${(v.ay / 9.81).toFixed(2)} g   TC ${(v.tcFactor * 100).toFixed(0)}%`,
      `downforce F ${v.downforceFront.toFixed(0)} N  R ${v.downforceRear.toFixed(0)} N  drag ${v.dragForce.toFixed(0)} N`,
      `heave ${(v.heave * 1000).toFixed(1)} mm  pitch ${(v.pitch * D).toFixed(2)}°  roll ${(v.roll * D).toFixed(2)}°`,
      `tyre temp / wear: not modelled until M5`,
    ];
    c.fillStyle = '#e8eef2';
    lines.forEach((l, i) => c.fillText(l, 14, 420 + i * 17));

    // Strip charts (10 s).
    const t = sim.telemetry;
    const chart = (name: string, ch: string, y: number, lo: number, hi: number, color: string, ch2?: string, color2?: string) => {
      const h = 44, x0 = 14, w = W - 28;
      c.strokeStyle = '#26303a'; c.strokeRect(x0, y, w, h);
      c.fillStyle = '#9fb0bf'; c.fillText(name, x0 + 4, y + 12);
      const draw = (chn: string, col: string) => {
        const n = t.recent(t.channelIndex(chn), this.buf);
        c.strokeStyle = col; c.beginPath();
        for (let i = 0; i < n; i++) {
          const px = x0 + (i / (HISTORY - 1)) * w;
          const val = Number.isFinite(this.buf[i]) ? this.buf[i] : lo;
          const py = y + h - ((Math.min(hi, Math.max(lo, val)) - lo) / (hi - lo)) * h;
          if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
        }
        c.stroke();
      };
      draw(ch, color);
      if (ch2 && color2) draw(ch2, color2);
    };
    chart('speed km/h', 'speed_kmh', 530, 0, 320, '#d7ff3f');
    chart('throttle / brake', 'throttle', 580, 0, 1, '#4fd18b', 'brake', '#ff5a4f');
    chart('steer (input)', 'steer', 630, -1, 1, '#7cc4ff');
    chart('sideslip deg', 'sideslip_deg', 680, -10, 10, '#ffc23d');
  }
}
