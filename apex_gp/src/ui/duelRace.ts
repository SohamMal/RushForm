import { Vector3, type Camera } from 'three';
import { duelPeer, type RaceChannel } from '../input/duelPeer';
import { createSnapshot, type Simulation, type VehicleSnapshot } from '../sim/world';
import { LapTiming } from '../sim/timing/timing';
import { TEAMS } from '../sim/race/roster';
import type { CarView } from '../render/carView';
import { leaveDuel, type Entry } from './duelLobby';

export function duelRace(entry:Entry, sim:Simulation, grid:(back:boolean)=>void, rivalCar:(team:number)=>CarView) {
  const panel = document.createElement('section');
  panel.className = 'duel-panel';
  panel.innerHTML = '<h2>Private grid</h2><div data-self></div><div data-rival>Waiting for rival</div><input readonly aria-label="Race invite"><button data-copy>Copy invite</button><div role="status"></div><button data-ready disabled>Ready</button><button data-leave>Leave race</button>';
  const hud = document.createElement('div'), tag = document.createElement('div');
  hud.className = 'duel-hud'; tag.className = 'duel-tag';
  hud.hidden = tag.hidden = true;
  document.body.append(panel,hud,tag);
  panel.querySelector('[data-self]')!.textContent = entry.name+' · '+TEAMS[entry.team].name;
  const selfLabel=panel.querySelector<HTMLElement>('[data-self]')!;
  const rivalLabel=panel.querySelector<HTMLElement>('[data-rival]')!;
  selfLabel.style.color=entry.host?'#55dbfb':'#ff9754';
  rivalLabel.style.color=entry.host?'#ff9754':'#55dbfb';
  const link = panel.querySelector('input')!;
  const copy = panel.querySelector<HTMLButtonElement>('[data-copy]')!;
  const invite = new URL(location.href);
  invite.searchParams.set('duel',entry.room); invite.searchParams.set('laps',String(entry.laps));
  link.value = invite.href;
  copy.hidden = link.hidden = !entry.host;
  copy.onclick = async () => { try {await navigator.clipboard.writeText(link.value); copy.textContent='Copied';} catch {link.select();} };
  panel.querySelector<HTMLButtonElement>('[data-leave]')!.onclick = leaveDuel;
  const ready = panel.querySelector<HTMLButtonElement>('[data-ready]')!;
  const status = panel.querySelector<HTMLElement>('[role=status]')!;
  let ch:RaceChannel|undefined, peerName='', peerView:CarView|undefined;
  let localReady=false, remoteReady=false, active=false, round=0, start=0, offset=0, rtt=Infinity;
  let lastSend=0, lastPose=0, seen=false, network='';
  let clocks:LapTiming[] = [], finishes:number[] = [];
  const ghost=createSnapshot(), target=createSnapshot(), screen=new Vector3();
  const send=(data:{type:string;[key:string]:unknown})=>{
    if(ch?.readyState !== 'open' || (data.type==='pose' && ch.bufferedAmount>=65536)) return;
    ch.send(JSON.stringify(data));
  };
  const setStatus=(s:string)=>{network=s; status.textContent=s; if(active && s) hud.textContent=s;};
  const now=()=>performance.now();
  const begin=(n:number,when:number)=>{
    round=n; start=when; active=true; seen=false; guestFinished=false; lastSend=0;
    localReady=remoteReady=false;
    clocks=[new LapTiming(sim.track),new LapTiming(sim.track)]; finishes=[Infinity,Infinity];
    panel.hidden=true; hud.hidden=false;
    grid((n%2===1)!==entry.host);
    if(peerView) peerView.root.visible=false;
  };
  const maybeStart=()=>{
    if(entry.host && localReady && remoteReady && !active){
      const when=now()+3200;
      send({type:'start',round:round+1,when}); begin(round+1,when);
    }
  };
  ready.onclick=()=>{localReady=true;ready.disabled=true;ready.textContent='Ready · waiting';send({type:'ready'});maybeStart();};
  const results=(times:number[],best:(number|null)[])=>{
    active=false;panel.hidden=false;hud.hidden=tag.hidden=true;
    const names=entry.host?[entry.name,peerName]:[peerName,entry.name];
    const winner=times[0]<=times[1]?0:1;
    panel.querySelector('h2')!.textContent=names[winner]+' wins by '+(Math.abs(times[0]-times[1])).toFixed(2)+' s';
    status.textContent=names.map((n,i)=>n+' best lap '+(best[i]===null?'—':best[i]!.toFixed(2)+' s')).join(' · ');
    ready.disabled=false; ready.textContent='Race again';
  };
  void duelPeer(entry,channel=>{
    ch=channel;setStatus('');
    channel.onmessage=e=>{
      if(typeof e.data!=='string'||e.data.length>2048)return;
      let m;try{m=JSON.parse(e.data);}catch{return;}
      if(!m || typeof m!=='object')return;
      if(m.type==='driver' && !peerView && typeof m.name==='string' && Number.isInteger(m.team) && TEAMS[m.team]){
        peerName=m.name.slice(0,20); tag.textContent=peerName;
        tag.style.borderColor=entry.host?'#ff9754':'#55dbfb';
        panel.querySelector('[data-rival]')!.textContent=peerName+' · '+TEAMS[m.team].name;
        peerView=rivalCar(m.team);peerView.root.visible=false;
        send({type:'driver',name:entry.name,team:entry.team});
        if(entry.host)ready.disabled=false;
        else send({type:'ping',at:now()});
      }
      if(m.type==='ping' && entry.host) send({type:'pong',at:m.at,host:now()});
      if(m.type==='pong' && !entry.host && Number.isFinite(m.at) && Number.isFinite(m.host)){
        const delay=now()-m.at;if(delay<rtt){rtt=delay;offset=m.host+delay/2-now();}
        ready.disabled=localReady;
      }
      if(m.type==='ready' && !active){remoteReady=true;status.textContent=peerName+' is ready';maybeStart();}
      if(m.type==='start' && !entry.host && localReady && m.round===round+1 && Number.isFinite(m.when))begin(m.round,m.when-offset);
      if(m.round!==round || !active)return;
      if(m.type==='pose' && Array.isArray(m.p) && m.p.length===7 && m.p.every((v:unknown)=>typeof v==='number' && Number.isFinite(v) && Math.abs(v)<1e6)){
        [target.x,target.y,target.yaw,target.roll,target.pitch,target.speed]=m.p;
        if(!seen){Object.assign(ghost,target);seen=true;}
        otherS=m.p[6];lastPose=now();peerView!.root.visible=true;
        if(entry.host && Number.isFinite(m.elapsed))sample(1,m.p[6],Math.max(0,Math.min((now()-start)/1000,m.elapsed)));
      }
      if(m.type==='standing' && !entry.host && typeof m.label==='string'){guestFinished=m.finished===true;hud.textContent=m.label.slice(0,90);}
      if(m.type==='result' && !entry.host && Array.isArray(m.times) && m.times.length===2 && m.times.every(Number.isFinite) && Array.isArray(m.best) && m.best.length===2 && m.best.every((v:unknown)=>v===null||Number.isFinite(v)))results(m.times,m.best);
    };
    send({type:'driver',name:entry.name,team:entry.team});
  },setStatus).catch(()=>setStatus('Race connection unavailable. Check network settings.'));
  function sample(i:number,s:number,t:number){
    const c=clocks[i];c.update(s,t,0.05,false);
    if(c.completedLaps.length>=entry.laps && !Number.isFinite(finishes[i])) finishes[i]=c.lapStartTime;
  }
  let otherS=0, guestFinished=false;
  return {
    frozen:()=>!active || now()<start || guestFinished || Number.isFinite(finishes[entry.host?0:1]),
    frame(view:VehicleSnapshot,camera:Camera,dt:number){
      if(!active)return;
      const t=now();
      if(t<start){hud.textContent='Starting in '+Math.ceil((start-t)/1000);return;}
      if(t-lastSend>=50){
        lastSend=t;send({type:'pose',round,elapsed:(t-start)/1000,p:[view.x,view.y,view.yaw,view.roll,view.pitch,view.speed,sim.s]});
        if(entry.host){
          sample(0,sim.s,(t-start)/1000);

          const progress=(i:number,s:number)=>(clocks[i].completedLaps.length+(clocks[i].timing?0:-1))*sim.track.length+s;
          const gap=progress(0,sim.s)-progress(1,otherS);
          const leader=Number.isFinite(finishes[0]) || (!Number.isFinite(finishes[1]) && gap>=0);
          const label=(first:boolean,i:number)=>'P'+(first?1:2)+'/2 · '+Math.round(Math.abs(gap))+' m · Lap '+Math.min(entry.laps,clocks[i].completedLaps.length+1)+'/'+entry.laps;
          hud.textContent=label(leader,0);send({type:'standing',round,finished:Number.isFinite(finishes[1]),label:label(!leader,1)});
          if(finishes.every(Number.isFinite)){const best=clocks.map(c=>Number.isFinite(c.bestLap)?c.bestLap:null);send({type:'result',round,times:finishes,best});results(finishes,best);return;}
        }
      }
      if(!seen || !peerView){if(network)hud.textContent=network;return;}
      const k=1-Math.exp(-dt*20);
      ghost.x+=(target.x-ghost.x)*k;ghost.y+=(target.y-ghost.y)*k;
      ghost.yaw+=Math.atan2(Math.sin(target.yaw-ghost.yaw),Math.cos(target.yaw-ghost.yaw))*k;
      ghost.pitch=target.pitch;ghost.roll=target.roll;
      peerView.update(ghost);
      screen.copy(peerView.root.position);screen.y+=1.8;screen.project(camera);
      const dist=Math.hypot(view.x-ghost.x,view.y-ghost.y);
      tag.hidden=screen.z< -1 || screen.z>1 || Math.abs(screen.x)>1 || dist>160;
      tag.style.opacity=String(Math.min(1,(160-dist)/40));
      tag.style.transform='translate('+((screen.x+1)*innerWidth/2)+'px,'+((1-screen.y)*innerHeight/2)+'px) translate(-50%,-100%)';
      if(tag.hidden && dist<9){tag.hidden=false;tag.style.transform='none';tag.style.top='45%';tag.style.left='';tag.style.right='';const left=(ghost.y-view.y)*Math.cos(view.yaw)-(ghost.x-view.x)*Math.sin(view.yaw)>0;tag.style[left?'left':'right']='2%';tag.textContent=(left?'◀ ':'')+peerName+(left?'':' ▶');}
      else {tag.style.left='0';tag.style.right='';tag.style.top='0';tag.textContent=peerName;}
      if(network || t-lastPose>3000)hud.textContent=network || 'Waiting for rival connection…';
    }
  };
}

