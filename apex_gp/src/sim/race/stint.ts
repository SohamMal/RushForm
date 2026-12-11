export type Slick = 'soft' | 'hard';
export type Compound = Slick | 'intermediate' | 'wet';
export const alternate = (slick: Compound): Slick => slick === 'soft' ? 'hard' : 'soft';
import type { Simulation } from '../world';
import type { DriverCommand } from '../commands';
import { clamp } from '../math/scalar';

/** Distances relative to the timing line, along the existing right-hand garage apron. */
export class Stint {
  wear = 0;
  stops = 0;
  active = false;
  phase = 'On track';
  next: Compound;
  water = 0;
  setForecast(water: number, lap: number, recommendation: Compound, autoPlan: boolean) {
    this.water = water;
    if (autoPlan && !this.active && recommendation !== this.compound && lap < this.laps) {
      this.next = recommendation; this.boxLap = lap;
    }
  }
  guiding = false;
  constructor(public compound: Compound, public boxLap: number, readonly laps: number) {
    this.next = alternate(compound);
  }
  drive(sim: Simulation, distance: number) {
    this.wear = Math.min(1, this.wear + Math.abs(distance) / sim.track.length /
      (this.laps * (this.compound === 'soft' ? 0.49 : 0.88)));
    const fresh = this.compound === 'intermediate' ? 0.96 - 0.19 * this.water :
      this.compound === 'wet' ? 0.83 - 0.025 * this.water :
      (this.compound === 'soft' ? 1.07 : 1) - 0.55 * this.water;
    sim.vehicle.slickGrip = fresh - 0.19 * this.wear ** 2;
    for (const wheel of sim.vehicle.wheels) wheel.wear = this.wear;
  }
  get serviceFraction() { return this.phase === 'Changing tyres' ? Math.min(1, this.serviceClock / 3) : 0; }
  private serviceClock = 0;

  // The player's car stays on the wheel and chassis solver, including while braking in the stall.
  step(sim: Simulation, cmd: DriverCommand, index: number) {
    const before = sim.s;
    if (this.phase === 'Changing tyres') {
      cmd.throttle = 0; cmd.brake = 0.28; cmd.shiftDown = false; cmd.shiftUp = false;
    }
    sim.step(cmd);
    this.drive(sim, sim.track.deltaS(before, sim.s));
    const offset = sim.track.deltaS(0, sim.s);
    const wall = sim.track.def.barrierOffset;
    if (!this.active && offset >= -390 && offset < -260 && sim.lateral < -wall - 1) {
      this.active = true;
      this.phase = 'Pit entry';
    }
    if (!this.active) return;
    if (this.phase === 'Pit entry' && Math.abs(offset + 190 - index * 6) < 2.8 &&
        Math.abs(sim.lateral + wall + 7) < 1.65 && sim.vehicle.speed < 0.45) {
      this.phase = 'Changing tyres'; this.serviceClock = 0;
    }
    if (this.phase === 'Changing tyres') {
      this.serviceClock += sim.dt;
      if (this.serviceClock >= 3) {
        this.compound = this.next; this.next = alternate(this.compound);
        this.wear = 0; this.stops++; this.boxLap = Infinity; this.phase = 'Pit exit';
        this.drive(sim, 0);
      }
    }
    if (sim.lateral > -wall + 1 || offset > 90 || offset < -395) {
      this.active = false; this.phase = 'On track';
    }
  }

  /** AI follows the lane with the same steering, throttle and brakes available to the player. */
  guide(sim: Simulation, cmd: DriverCommand, index: number) {
    const offset = sim.track.deltaS(0, sim.s);
    if (offset > 100 || offset < -810) { this.guiding = false; return; }
    const smooth = (n: number) => { const t = clamp(n, 0, 1); return t*t*(3-2*t); };
    const v = sim.vehicle, look = 4 + 0.32 * v.speed;
    const ahead = offset + look, lane = -sim.track.def.barrierOffset - 7;
    const targetLat = -3 + (lane + 3) * smooth((ahead + 406) / 70)
      - (lane + 3) * smooth((ahead - 31) / 61);
    const goal = sim.track.poseAt(sim.s + look, targetLat);
    const dx = goal.x - v.x, dy = goal.y - v.y;
    const cross = -Math.sin(v.yaw)*dx + Math.cos(v.yaw)*dy;
    cmd.steer = clamp(Math.atan2(2*v.p.wheelbase*cross, dx*dx+dy*dy) / v.p.steering.maxRoadWheelAngle,-1,1);
    const remaining = -190 + index * 6 - offset;
    const approach = Math.sqrt(14 * Math.max(0,-430-offset) + 14*14);
    const target = this.phase === 'Pit exit' || remaining < -4 ? 16 :
      Math.min(approach, Math.sqrt(7*Math.max(0,remaining-0.7)));
    cmd.throttle = clamp((target-v.speed)*0.18,0,1);
    cmd.brake = clamp((v.speed-target)*0.17,0,1);
  }
}
