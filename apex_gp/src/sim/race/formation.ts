import { AiDriver } from '../ai/aiDriver';
import { clamp } from '../math/scalar';
import { resolveCarContacts } from './contacts';
import type { Race, RaceCar } from './race';

/**
 * The formation lap: one slow lap from the grid back to the grid before the lights. The computer cars follow each other
 * in grid order without overtaking; the player drives their own car and the game parks it in its slot at the end.
 * Nothing of the race runs meanwhile (no clock, tyre wear, pit stops, incidents or penalties); when everyone is back
 * (or the player skips it) the field is put exactly on the grid and the normal start follows.
 */

/** Speed the front car runs at, and the most a car may use to close up (m/s). */
const LEAD_SPEED = 50;
const CATCH_SPEED = 62;
/** Distance kept to the car ahead on the lap, and when pulling up to the slots (m). */
const FOLLOW_GAP = 16;
const PARK_GAP = 6.5;
/** Deceleration used to pull up to the grid slot (m/s^2). */
const PARK_DECEL = 3.5;
/** Give up waiting and put the field on the grid (s). */
const TIMEOUT = 420;
/** Pause between everyone stopping and the start procedure (s). */
const SETTLE = 1.5;

export type FormationStage = 'start' | 'waiting' | 'parking' | 'done';

export class Formation {
  private clock = 0;
  private settle = 0;
  private stillFor = 0;
  private readonly startDist: number[];
  private readonly slotLateral: number[];
  /** The game has taken the player's car to park it. */
  parking = false;

  constructor(private readonly race: Race, private readonly playerDriver: AiDriver) {
    this.startDist = race.cars.map((c) => c.dist);
    this.slotLateral = race.cars.map((c) => c.sim.lateral);
  }

  /** Metres the car still has to run to be back in its slot. */
  remaining(c: RaceCar): number { return this.startDist[c.index] + this.race.length - c.dist; }

  /** Advance one physics step. Returns true when the field is back and the start may begin. */
  step(player: { steer: number; throttle: number; brake: number; shiftUp: boolean; shiftDown: boolean }): boolean {
    const r = this.race, dt = r.dt;
    if (this.clock === 0) r.onEvent?.({ type: 'formation', stage: 'start' });
    this.clock += dt;
    const bySlot = r.cars.slice().sort((a, b) => a.gridSlot - b.gridSlot);
    const plan = r.player.sim.stepCount % 5 === 0;
    let allParked = true;
    for (const c of r.cars) {
      const rem = this.remaining(c), speed = c.sim.vehicle.speed;
      let driver = c.ai;
      if (c.isPlayer && !driver) {
        if (!this.parking && rem < Math.max(260, speed * speed / (2 * PARK_DECEL) + 60)) {
          this.parking = true;
          this.playerDriver.resetState();
          r.onEvent?.({ type: 'formation', stage: 'parking' });
        }
        if (this.parking) driver = this.playerDriver;
      }
      if (driver) {
        const front = bySlot[c.gridSlot - 1];
        let limit = LEAD_SPEED;
        if (front) {
          const gap = front.dist - c.dist;
          limit = clamp(front.sim.vehicle.speed + 0.4 * (gap - (rem < 200 ? PARK_GAP : FOLLOW_GAP)), 0, CATCH_SPEED);
        }
        limit = Math.min(limit, rem < 1 ? 0 : Math.sqrt(2 * PARK_DECEL * rem));
        driver.speedLimit = limit;
        driver.holdLateral = rem < 200 ? this.slotLateral[c.index] : null;
        if (plan) driver.drive(c.cmd, [], false, 0, dt * 5);
      } else {
        c.cmd.steer = player.steer; c.cmd.throttle = player.throttle; c.cmd.brake = player.brake;
        c.cmd.shiftUp = player.shiftUp; c.cmd.shiftDown = player.shiftDown;
        this.stillFor = speed < 2 ? this.stillFor + dt : 0;
        if (this.stillFor > 10) { this.stillFor = -10; r.onEvent?.({ type: 'formation', stage: 'waiting' }); }
      }
      const prevS = c.sim.s;
      c.sim.step(c.cmd);
      const ds = c.sim.track.deltaS(prevS, c.sim.s);
      if (Math.abs(ds) < 50) c.dist += ds;
      if (!(c.sim.vehicle.speed < 0.3 && this.remaining(c) < 6)) allParked = false;
    }
    resolveCarContacts(r.cars, () => undefined);
    this.settle = allParked ? this.settle + dt : 0;
    return this.settle >= SETTLE || this.clock >= TIMEOUT;
  }

  /** Hand the computer drivers back as they were for the start. */
  release(): void {
    for (const c of this.race.cars) if (c.ai) { c.ai.speedLimit = Infinity; c.ai.holdLateral = null; c.ai.resetState(); }
  }

}
