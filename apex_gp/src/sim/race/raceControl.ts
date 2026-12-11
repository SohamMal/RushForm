import type { AiLine } from '../ai/aiLine';
import type { Race, RaceCar } from './race';
import type { Incident } from './incidents';

export type Flag = 'green' | 'yellow' | 'vsc' | 'safety' | 'restart';
export const flagTitle: Record<Flag,string> = {
  green:'Green flag', yellow:'Local yellow', vsc:'Virtual safety car',
  safety:'Safety car deployed', restart:'Safety car in this lap',
};
const VSC_SPEED = 120 / 3.6;
const PIT_SPEED = 80 / 3.6;

// Time along the neutralised racing line. Reused for every car and every race on a circuit.
class ReferenceLap {
  readonly times: Float64Array;
  readonly speeds: Float32Array;
  private readonly spacing: number;
  constructor(private readonly line:AiLine) {
    const profile=line.profile(0.75,0.75);
    const count=profile.length;
    this.spacing=line.track.length/count;
    this.times=new Float64Array(count+1);
    this.speeds=new Float32Array(count);
    for(let i=0;i<count;i++) {
      const speed=Math.min(VSC_SPEED,Math.max(12,0.74*line.sample(profile,i*this.spacing)));
      this.speeds[i]=speed;
      this.times[i+1]=this.times[i]+this.spacing/speed;
    }
  }
  speed(distance:number) {
    const index=Math.min(this.speeds.length-1,Math.floor(this.line.track.wrapS(distance)/this.spacing));
    return this.speeds[index];
  }
  time(distance:number) {
    const length=this.line.track.length;
    const lap=Math.floor(distance/length), s=this.line.track.wrapS(distance);
    const index=Math.min(this.speeds.length-1,Math.floor(s/this.spacing));
    return lap*this.times[this.speeds.length]+this.times[index]+(s-index*this.spacing)/this.speeds[index];
  }
}
const references=new WeakMap<AiLine,ReferenceLap>();

export class RaceControl {
  readonly notices: {time:number; text:string}[] = [];
  restarted = false;
  flag: Flag = 'green';
  hazard = 0;
  paceDistance = 0;
  paceLateral = 0;
  /** Incidents on the circuit that are not cleared yet; flags are held while any is open. */
  private readonly open = new Map<number, Incident>();
  get openIncidents(): readonly Incident[] { return [...this.open.values()]; }
  private since = 0;
  private clearUntil = 0;
  private severe = false;
  private localOnly = false;
  private staged = 0;
  private queue: RaceCar[] = [];
  private restartLine = 0;
  private paceSpeed = 28;
  private readonly reference?: ReferenceLap;
  constructor(line?:AiLine) {
    if (line) {
      this.reference=references.get(line) ?? new ReferenceLap(line);
      references.set(line,this.reference);
    }
  }
  delta(r:Race,c:RaceCar) {
    return this.flag==='vsc' && this.reference && !c.inPit ?
      r.time - this.reference.time(c.dist) - c.vscStart : 0;
  }
  private lastOrder: number[] = [];
  private overSpeed = new Map<number,number>();
  private penalised = new Set<number>();

  private change(r:Race, flag:Flag) {
    if (flag === 'green' && this.flag === 'restart' && r.phase === 'racing') this.restarted = true;
    this.flag = flag;
    this.notices.push({time:r.raceTime,text:flagTitle[flag]});
    this.since = r.time;
    if (flag === 'vsc' && this.reference)
      for (const c of r.cars) c.vscStart=r.time-this.reference.time(c.dist);

    this.overSpeed.clear();
    this.penalised.clear();
    if (flag === 'yellow' || flag === 'vsc' || flag === 'safety') {
      this.queue = r.order.filter(c=>!c.finished && !c.inPit);
      this.lastOrder = this.queue.map(c=>c.index);
    }
    if (flag === 'green') this.clearUntil = r.time + 25;
    r.onEvent?.({type:'flag',flag});
  }

  report(r:Race, location:number, severe:boolean, localOnly = false) {
    if (r.phase !== 'racing' || r.time < this.clearUntil || r.raceTime < 6) return;
    if (this.flag === 'green') {
      this.hazard = location; this.severe = severe; this.localOnly = localOnly; this.change(r,'yellow');
    } else if (this.flag === 'yellow' || this.flag === 'vsc') {
      this.severe ||= severe;
      this.localOnly &&= localOnly;
    }
  }

  /** A car has stopped on or beside the circuit (see IncidentDirector). Always acts, even in the quiet period after green. */
  declare(r:Race, inc:Incident, c:RaceCar) {
    if (r.phase !== 'racing') return;
    this.open.set(inc.id, inc);
    const major = inc.severity === 'major', local = !inc.blocksTrack && !inc.debris;
    const what = inc.debris ? 'debris on track' : inc.blocksTrack ? 'car stopped on the track' : 'car stopped off the track';
    this.notices.push({time:r.raceTime,text:c.driver.code + ' · ' + what + ' · Sector ' + (inc.sector + 1)});
    if (this.flag === 'green') {
      this.hazard = inc.s; this.severe = major; this.localOnly = local; this.change(r,'yellow');
    } else {
      this.hazard = inc.s;
      this.severe ||= major;
      this.localOnly &&= local;
    }
  }

  /** The recovery crew has finished with an incident. */
  cleared(r:Race, inc:Incident) {
    this.open.delete(inc.id);
    this.notices.push({time:r.raceTime,text:r.cars[inc.car].driver.code + ' · track clear'});
  }

  update(r:Race, step:number) {
    if (r.phase !== 'racing') {
      if (this.flag !== 'green') this.change(r,'green');
      return;
    }
    if (this.flag === 'green' && !r.config.controlDrill) return;
    const leader = r.order.find(c=>!c.inPit && !c.finished) ?? r.order[0];
    const age = r.time - this.since;
    if (r.config.controlDrill && this.flag === 'green' && r.time >= this.clearUntil) {
      const at = this.staged === 0 ? 12 : this.staged === 1 ? 65 : Infinity;
      if (r.raceTime >= at) {
        this.report(r, leader.sim.track.wrapS(leader.sim.s + 200), this.staged === 1);
        this.staged++;
      }
    }
    const blocked = this.open.size > 0;
    if (this.flag === 'yellow' && this.localOnly && r.time-this.since >= 6 && !blocked) this.change(r,'green');
    else if (this.flag === 'yellow' && !this.localOnly && r.time-this.since >= 3) this.change(r,'vsc');
    else if (this.flag === 'vsc' && age >= 8 && this.severe) {
      this.paceDistance = leader.dist + 55;
      this.paceLateral = 0;
      this.change(r,'safety');
    } else if (this.flag === 'vsc' && age >= 16 && !blocked) this.change(r,'green');
    else if (this.flag === 'safety' || this.flag === 'restart') {
      const desired = Math.min(28,this.reference?.speed(this.paceDistance+18) ?? 28);
      this.paceSpeed += Math.max(-6*step,Math.min(2*step,desired-this.paceSpeed));
      this.paceDistance += this.paceSpeed * step;
      if (this.flag === 'safety' && age >= 15 && !blocked &&
          (age >= 55 || this.queue.every(c=>this.paceDistance-c.dist < 80+18*this.queue.length))) {
        this.restartLine = (Math.floor((this.paceDistance + 400)/r.length)+1)*r.length;
        this.change(r,'restart');
      }
      if (this.flag === 'restart') {
        const toLine = this.restartLine - this.paceDistance;
        this.paceLateral = -(leader.sim.track.def.barrierOffset+7)*Math.max(0,Math.min(1,(390-toLine)/60));
        if (leader.dist >= this.restartLine) this.change(r,'green');
      }
    }
    if (this.flag !== 'green') {
      // A stop or spin releases the driver's place in the queue.
      this.queue = this.queue.filter(c=>!c.inPit && !c.finished && c.sim.vehicle.speed>3);
      for (const c of r.order) if (!c.inPit && !c.finished && c.sim.vehicle.speed>3 && !this.queue.includes(c)) {
        this.queue.push(c);
        this.lastOrder = this.lastOrder.filter(i=>i!==c.index);
        this.lastOrder.push(c.index);
      }
      for (let i=1;i<this.queue.length;i++) {
        const c=this.queue[i], front=this.queue[i-1];
        const restricted = this.flag !== 'yellow' || Number.isFinite(this.speedLimit(c));
        if (restricted && c.dist > front.dist+8 && this.lastOrder.indexOf(c.index)>this.lastOrder.indexOf(front.index)) {
          this.penalty(r,c,'Passing under caution');
          this.lastOrder.splice(this.lastOrder.indexOf(c.index),1);
          this.lastOrder.splice(this.lastOrder.indexOf(front.index),0,c.index);
        }
      }
    }
  }

  get paceCarInGarage() {
    return this.flag === 'restart' && this.paceDistance >= this.restartLine-320;
  }

  speedLimit(c:RaceCar) {
    if (c.inPit) return PIT_SPEED;
    if (this.flag === 'yellow') {
      const ahead = c.sim.track.deltaS(c.sim.s,this.hazard);
      return ahead >= -50 && ahead <= 250 ? VSC_SPEED : Infinity;
    }
    if (this.flag === 'vsc') return this.reference?.speed(c.dist) ?? VSC_SPEED;
    if (this.flag === 'safety' || this.flag === 'restart') {
      const slot = this.queue.indexOf(c);
      const ahead = slot > 0 ? this.queue[slot-1].dist : this.paceDistance;
      return Math.max(8,Math.min(48,this.paceSpeed+(ahead-c.dist-16)*0.35));
    }
    return Infinity;
  }

  supervise(r:Race,c:RaceCar,step:number) {
    if (c.finished) return;
    if (!c.inPit && this.flag === 'green' && !this.overSpeed.has(c.index)) return;
    if (c.inPit && this.flag==='vsc' && this.reference) c.vscStart=r.time-this.reference.time(c.dist);
    const cap=this.speedLimit(c), speed=c.sim.vehicle.speed;
    const delta=this.delta(r,c);
    const target=c.ai && delta < -0.3 ? Math.max(8,cap+Math.max(-8,delta*2)) : cap;
    if (c.ai && speed>target-1) {
      c.cmd.throttle=0;
      c.cmd.brake=Math.max(c.cmd.brake,Math.min(0.85,Math.max(0,(speed-target+1)*0.14)));
    }
    // Allow reaction and braking time, with one charge per continuous breach.
    const passedPaceCar = this.flag === 'safety' && !c.inPit && c.dist > this.paceDistance + 4;
    const limited=c.inPit || this.flag==='vsc' || passedPaceCar;
    if (!limited || (!passedPaceCar && speed<=cap+1 && delta>=-1.5)) {
      this.overSpeed.delete(c.index); this.penalised.delete(c.index); return;
    }
    const duration=(this.overSpeed.get(c.index)??0)+step;
    this.overSpeed.set(c.index,duration);
    if (duration>3 && !this.penalised.has(c.index)) {
      this.penalised.add(c.index);
      this.penalty(r,c,passedPaceCar?'Passing the safety car':c.inPit?'Pit lane speeding':delta < -1.5?'Ahead of VSC delta':'VSC speeding');
    }
  }

  private penalty(r:Race,c:RaceCar,reason:string) {
    c.penalties.push(reason);
    this.notices.push({time:r.raceTime,text:c.driver.code + ' +5s · ' + reason});
    r.onEvent?.({type:'penalty',car:c,reason});
  }
}
