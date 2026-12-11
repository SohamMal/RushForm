import { createHash } from 'node:crypto';
import { loadTrack, RACE_TRACKS } from '../src/sim/factory';
import { createProjection } from '../src/sim/track/trackModel';

// Deterministic wheel and body probes cover both sides of the kerb, the pit lane,
// wraparound and occasional remote queries that invalidate temporal coherence.
for(const id of RACE_TRACKS) {
  const t=loadTrack(id), p=createProjection(), hash=createHash('sha256');
  const queries=new Float64Array(24000*2);
  const sample=new Float64Array(queries.length/2*5);
  for(let i=0;i<queries.length/2;i++){
    const lateral=i%997===0 ? 80 : 32*Math.sin(i*0.0017);
    const pose=t.poseAt(i*0.71,lateral);
    queries[2*i]=pose.x;queries[2*i+1]=pose.y;
  }
  const times=[];
  for(let pass=0;pass<9;pass++){
    t.resetHints();
    const start=performance.now();
    for(let i=0;i<queries.length/2;i++){
      t.project(queries[i*2],queries[i*2+1],p,i%8);
      if(pass===8){sample[i*5]=p.segment;sample[i*5+1]=p.s;sample[i*5+2]=p.lateral;sample[i*5+3]=p.nx;sample[i*5+4]=p.ny;}
    }
    if(pass>=2 && pass<8)times.push(performance.now()-start);
  }
  times.sort((a,b)=>a-b);
  console.log(id,times[3].toFixed(2),hash.update(new Uint8Array(sample.buffer)).digest('hex'));
}
