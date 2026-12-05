// Usage: npx vite-node tools/check-track.ts [path/to/track.json]   (default: Kestrel Park)
import { readFileSync } from 'node:fs';
import { validateTrackDefinition } from '../src/sim/track/trackDefinition';
import { sampleClosedSpline } from '../src/sim/math/spline';
const def = validateTrackDefinition(JSON.parse(readFileSync(process.argv[2] ?? 'src/content/tracks/kestrel.json', 'utf8')));
const p = sampleClosedSpline(def.controlPoints, def.sampleSpacing);
console.log('length', p.length.toFixed(1), 'samples', p.count);
// s of control point nearest (0,0)
let bi=0,bd=Infinity; for(let i=0;i<p.count;i++){const d=Math.hypot(p.x[i],p.y[i]); if(d<bd){bd=d;bi=i;}} console.log('s at origin', p.s[bi].toFixed(1));
// curvature profile: list corners with min radius
let inC=false, start=0, minR=Infinity, minAt=0; const corners: string[]=[];
for(let i=0;i<p.count;i++){ const k=Math.abs(p.curvature[i]); const c = k>1/250; if(c&&!inC){inC=true;start=i;minR=Infinity;} if(c){ if(1/k<minR){minR=1/k;minAt=i;} } if(!c&&inC){inC=false; corners.push(`  s=${p.s[start].toFixed(0)}..${p.s[i].toFixed(0)} minR=${minR.toFixed(0)}m at s=${p.s[minAt].toFixed(0)} dir=${p.curvature[minAt]>0?'L':'R'}`);} }
console.log('corners (R<250m):'); console.log(corners.join('\n'));
// min separation between samples further than 200 m apart in arc length
let minSep=Infinity, at=''; for(let i=0;i<p.count;i+=2) for(let j=i+1;j<p.count;j+=2){ let ds=Math.abs(p.s[j]-p.s[i]); ds=Math.min(ds,p.length-ds); if(ds<150) continue; const d=Math.hypot(p.x[i]-p.x[j],p.y[i]-p.y[j]); if(d<minSep){minSep=d; at=`${p.s[i].toFixed(0)} vs ${p.s[j].toFixed(0)}`;} }
console.log('min separation of non-adjacent sections', minSep.toFixed(1), 'm at s', at, '(needs > 2*barrierOffset =', 2*def.barrierOffset, ')');
// longest straight
let run=0,best=0; for(let i=0;i<p.count*2;i++){ if(Math.abs(p.curvature[i%p.count])<1/800) {run++; best=Math.max(best,run);} else run=0;} console.log('longest straight ~', (best*p.length/p.count).toFixed(0),'m');
