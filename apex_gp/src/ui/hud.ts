import type { Assists } from '../sim/commands';
import { LEVEL_SHORT } from './assistsMenu';
import type { Simulation } from '../sim/world';

export function formatLap(t: number): string {
  if (!Number.isFinite(t)) return '-:--.---';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function formatDelta(d: number): string {
  if (!Number.isFinite(d)) return '±-.---';
  return `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(3)}`;
}

const el = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`#${id} missing`);
  return e as T;
};

/** DOM HUD. Reads the simulation only; never writes to it. */
export class Hud {
  private readonly speed = el('hud-speed');
  private readonly gear = el('hud-gear');
  private readonly rpmFill = el('hud-rpm-fill');
  private readonly rpmArc = el('rpm-arc');
  private readonly rpmText = el('hud-rpm');
  private readonly lights = Array.from(document.querySelectorAll<HTMLElement>('#hud-lights i'));
  private readonly thr = el('hud-thr');
  private readonly brk = el('hud-brk');
  private readonly steer = el('hud-steer');
  private readonly lap = el('hud-lap');
  private readonly cur = el('hud-cur');
  private readonly last = el('hud-last');
  private readonly best = el('hud-best');
  private readonly delta = el('hud-delta');
  private readonly sectors = [el('hud-s1'), el('hud-s2'), el('hud-s3')];
  private readonly invalid = el('hud-invalid');
  private readonly assists = el('hud-assists');
  private readonly status = el('hud-status');
  private readonly flash = el('hud-flash');
  private flashTimer = 0;
  private lastLapSeen = 0;
  private yellowSeen = '';
  private readonly sectorBoxes = Array.from(document.querySelectorAll<HTMLElement>('.sectors > span'));

  showFlash(text: string, seconds = 1.6): void {
    this.flash.textContent = text;
    this.flash.classList.add('show');
    this.flashTimer = seconds;
  }

  private assistMarkup = '';
  private hudElapsed = 0;
  /** Marshals' sector flags: tint the sector timing for any sector showing yellow. */
  setYellowSectors(y: readonly boolean[]): void {
    const key = y.map((v) => (v ? '1' : '0')).join('');
    if (key === this.yellowSeen) return;
    this.yellowSeen = key;
    this.sectorBoxes.forEach((e, i) => e.classList.toggle('yellow', !!y[i]));
  }

  update(sim: Simulation, assists: Assists, extra: { camera: string; quality: string; fps: number; input: string; brakingActive: boolean }, dt: number): void {
    this.hudElapsed += dt;
    if (this.hudElapsed < 1/30) return;
    dt = this.hudElapsed; this.hudElapsed = 0;
    const v = sim.vehicle, tm = sim.timing;
    this.speed.textContent = String(Math.round(Math.abs(v.vx) * 3.6));
    this.gear.textContent = v.shiftTimer > 0 ? '·' : v.gear === 0 ? 'N' : v.gear < 0 ? 'R' : String(v.gear);
    const e = v.p.engine;
    const frac = Math.min(1, v.rpm / e.limiterRpm);
    this.rpmFill.style.transform = `scaleX(${frac.toFixed(3)})`;
    this.rpmArc.style.strokeDasharray = `${100 * frac} 100`;
    this.rpmText.textContent = String(Math.round(v.rpm / 10) * 10);
    const shiftAt = v.p.gearbox.autoUpshiftRpm;
    const lit = Math.max(0, Math.min(this.lights.length, Math.round(((v.rpm - (shiftAt - 2500)) / 2500) * this.lights.length)));
    this.lights.forEach((l, i) => l.classList.toggle('on', i < lit));
    this.thr.style.transform = `scaleY(${v.throttle.toFixed(3)})`;
    this.brk.style.transform = `scaleY(${v.brake.toFixed(3)})`;
    this.steer.style.transform = `translateX(${(-v.steerInput * 46).toFixed(1)}px)`;

    this.lap.textContent = tm.timing ? `LAP ${tm.lapNumber + 1}` : 'OUT LAP';
    this.cur.textContent = tm.timing ? formatLap(tm.currentLapTime) : '-:--.---';
    this.last.textContent = formatLap(tm.lastLap);
    this.last.classList.toggle('bad', Number.isFinite(tm.lastLap) && !tm.lastLapValid);
    this.best.textContent = formatLap(tm.bestLap);
    this.delta.textContent = formatDelta(tm.delta);
    this.delta.classList.toggle('pos', tm.delta > 0);
    this.delta.classList.toggle('neg', tm.delta < 0);
    for (let i = 0; i < 3; i++) {
      const cur = tm.currentSectors[i], last = tm.lastSectors[i], best = tm.bestSectors[i];
      const shown = Number.isFinite(cur) ? cur : last;
      this.sectors[i].textContent = Number.isFinite(shown) ? shown.toFixed(3) : '--.---';
      this.sectors[i].classList.toggle('pb', Number.isFinite(shown) && shown <= best);
    }
    this.invalid.classList.toggle('show', tm.timing && tm.invalid);
    if (tm.lapNumber > this.lastLapSeen) {
      this.lastLapSeen = tm.lapNumber;
      const isBest = tm.lastLapValid && tm.lastLap === tm.bestLap;
      this.showFlash(`${isBest ? 'BEST LAP' : tm.lastLapValid ? 'LAP' : 'LAP INVALID'}  ${formatLap(tm.lastLap)}`, 2.5);
    }
    const lvl = (level: Assists['abs'], name: string, active = false) =>
      `<span class="${level !== 'off' ? 'on' : ''}${active ? ' active' : ''}">${name} ${LEVEL_SHORT[level]}</span>`;
    const tcActive = v.tcFactor < 0.95;
    const absActive = v.wheels.some((w) => w.absFactor < 0.95);
    const markup = lvl(assists.braking, 'BRK', extra.brakingActive) + lvl(assists.abs, 'ABS', absActive)
      + lvl(assists.tractionControl, 'TC', tcActive) + lvl(assists.steering, 'STR')
      + `<span class="on">${assists.autoShift ? 'AUTO' : 'MANUAL'}</span>`;
    if (markup !== this.assistMarkup) { this.assists.innerHTML = markup; this.assistMarkup = markup; }
    this.status.textContent = `${extra.camera.toUpperCase()} · ${extra.quality.toUpperCase()} · ${extra.input.toUpperCase()} · ${extra.fps.toFixed(0)} FPS`;
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.flash.classList.remove('show');
    }
  }
}
