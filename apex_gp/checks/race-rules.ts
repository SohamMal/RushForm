import { strict as assert } from 'node:assert';
import { createDefaultSimulation } from '../src/sim/factory';
import { Race } from '../src/sim/race/race';
import { entrants } from '../src/sim/race/weekend';

function newRace() {
  const race = new Race({laps:3,drivers:entrants(3),difficulty:'medium',gridOrder:[0,1,2,3],
    seed:72,trackId:'monza',startingSlick:'hard'},createDefaultSimulation());
  race.phase='racing';
  race.time=race.lightsOutTime+10;
  race.cars.forEach((car,i)=>{car.dist=200-i*15; car.sim.vehicle.vx=22;});
  return race;
}

const r=newRace(), c=r.player;
r.control.report(r,c.sim.s,false);
assert.equal(r.control.flag,'yellow');
r.time+=3.1;
r.control.update(r,.01);
assert.equal(r.control.flag,'vsc');
r.time+=6.1; // the slow-down time after the VSC is called is over
c.sim.vehicle.vx=48;
for(let i=0;i<2500;i++) r.control.supervise(r,c,r.dt);
assert.deepEqual(c.penalties,['VSC speeding']);
c.sim.vehicle.vx=30;
r.control.supervise(r,c,r.dt);
c.sim.vehicle.vx=48;
for(let i=0;i<1700;i++) r.control.supervise(r,c,r.dt);
assert.equal(c.penalties.length,2);
r.time+=12;
r.control.update(r,.01);
assert.equal(r.control.flag,'green');

const race=newRace(), player=race.player;
player.stint!.active=true;
player.sim.vehicle.vx=28;
for(let i=0;i<1000;i++)race.control.supervise(race,player,race.dt);
assert.deepEqual(player.penalties,[]);
for(let i=0;i<2000;i++)race.control.supervise(race,player,race.dt);
assert.deepEqual(player.penalties,['Pit lane speeding']);
race.cars.forEach((car,i)=>{
  car.finished=true; car.classDist=race.totalDistance; car.finishTime=300+i*2;
});
const result=race.classification();
assert.equal(result[0].car.index,1);
assert.equal(result[0].points,25);
assert.equal(result[2].car.index,0);
assert.equal(result[2].gap,3);
assert.equal(result[2].time,305);
race.cars[2].classDist-=race.length;
assert.equal(race.classification()[3].car.index,2);

const neutral=newRace();
neutral.control.report(neutral,100,true);
neutral.time+=4;neutral.control.update(neutral,.01);
neutral.time+=9;neutral.control.update(neutral,.01);
assert.equal(neutral.control.flag,'safety');
neutral.cars[1].dist=neutral.player.dist+12;
neutral.control.update(neutral,.01);
neutral.control.update(neutral,.01);
assert.deepEqual(neutral.cars[1].penalties,[]);
assert.match(neutral.control.advice(neutral,neutral.cars[1]),/Give the place back/);
// Giving it back ends the matter.
neutral.cars[1].dist=neutral.player.dist-5;
neutral.control.update(neutral,.01);
assert.equal(neutral.control.advice(neutral,neutral.cars[1]),'');
// Keeping it costs the penalty.
neutral.cars[1].dist=neutral.player.dist+12;
for(let i=0;i<1100;i++)neutral.control.update(neutral,.01);
assert.deepEqual(neutral.cars[1].penalties,['Passing under caution']);
neutral.phase='chequered';neutral.control.update(neutral,.01);
neutral.control.report(neutral,100,true);
assert.equal(neutral.control.flag,'green');
console.log('Passed caution transitions, speeding grace and repeat offences, passing, corrected times, points and lap precedence.');
