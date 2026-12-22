import json
D=json.load(open("letters.json")); O="D:/RUSHFORM/game/apex_gp/docs/worldtour-concept/doors/"
from PIL import Image
import os
html=r'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RUSHFORM World Tour</title>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anek+Latin:wdth,wght@75..125,300..800&display=swap">
<style>
:root{--cream:#fff4e2;--lime:#d9f21a;--ui:'Anek Latin','Segoe UI',sans-serif}
*{box-sizing:border-box}html,body{margin:0;height:100%;overflow:hidden;background:#14101c}
body{font:500 17px/1.3 var(--ui);color:var(--cream)}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
button:focus-visible{outline:2px solid var(--cream);outline-offset:6px}
#view{position:fixed;inset:0;overflow:hidden;container-type:size}
.city{position:absolute;inset:0;overflow:hidden;background:#14101c}
.city[hidden]{display:none}
.plate{position:absolute;left:50%;top:50%;width:max(100cqw,177.78cqh);aspect-ratio:16/9;translate:-50% -50%}
.plate>*{position:absolute;inset:0;width:100%;height:100%;display:block}
.sky{scale:1.12;transform-origin:50% 40%}
.move{will-change:transform}
.sky img{width:100%;height:100%;animation:drift 80s ease-in-out infinite alternate}
@keyframes drift{from{transform:translateX(-3.4%)}to{transform:translateX(3.4%)}}
.word svg{position:absolute;left:var(--x,50%);top:var(--top);width:min(var(--w),92cqw);translate:-50% 0;overflow:visible;fill:var(--ink)}
.in .word svg{animation:rise 1.5s cubic-bezier(.16,.84,.3,1) .1s both}
@keyframes rise{from{transform:translateY(70%)}to{transform:none}}
.front{scale:1.015;transform-origin:50% 100%}
.floor{background:linear-gradient(0deg,var(--g1),var(--g2) 19%,transparent 34%)}
/* Views of one city: the name stays, the place behind and in front of it changes. The old view leaves a little later, so the ground never thins out. */
.v{position:absolute;inset:0;width:100%;height:100%;opacity:0;visibility:hidden;transition:opacity .55s ease .3s,visibility 0s .9s}
.v.on{opacity:1;visibility:visible;z-index:1;transition:opacity .6s ease,visibility 0s}
.front .v.on{animation:arrive 4.2s cubic-bezier(.12,.7,.3,1) both;transform-origin:50% 78%}
@keyframes arrive{from{transform:scale(1.045)}to{transform:none}}
.about.place h1{animation:up .5s cubic-bezier(.2,.8,.2,1) both}
/* controls */
.top{position:absolute;left:4cqw;right:4cqw;top:3.4cqh;display:flex;justify-content:space-between;align-items:baseline;z-index:5}
.top .brand{font:800 26px/1 var(--ui);font-stretch:125%;letter-spacing:-.02em}
.top nav{transition:color .6s;display:flex;gap:26px;font-size:18px}.top nav button{opacity:.82}.top nav button:hover{opacity:1}
.ui{position:absolute;left:4cqw;right:4cqw;bottom:4cqh;display:grid;grid-template-columns:1fr auto 1fr;align-items:end;z-index:5;pointer-events:none}.ui>*{pointer-events:auto}
.about h1{font:600 clamp(23px,2.35cqw,40px)/1.05 var(--ui);font-stretch:112%;margin:0 0 5px;letter-spacing:-.01em}.about p{margin:0;font-size:18px}
.about.swap>*{animation:up .7s cubic-bezier(.2,.8,.2,1) .45s both}@keyframes up{from{opacity:0;transform:translateY(14px)}}
/* RACE is painted on the tarmac, the way a road marking is. */
.go{perspective:420px;text-align:center}
.race{display:block;font:800 clamp(80px,9.4cqw,168px)/.74 var(--ui);font-stretch:125%;letter-spacing:-.035em;color:var(--lime);transform:rotateX(46deg);transform-origin:50% 100%;padding:.1em .12em .02em;transition:color .2s,transform .35s cubic-bezier(.2,.8,.2,1)}
.race:hover{color:#f0ff6a;transform:rotateX(34deg)}.race:active{transform:rotateX(50deg)}
.drive{font-size:18px;margin-top:6px;padding:4px 8px}.drive:hover,.top nav button:hover{text-decoration:underline;text-underline-offset:5px;text-decoration-thickness:1px}
.doors{display:flex;gap:clamp(12px,1.5cqw,26px);justify-content:flex-end;align-items:flex-end}
.door{width:clamp(66px,6.7cqw,120px);text-align:center;font-size:17px;white-space:nowrap}
.door .hole{position:relative;display:block;aspect-ratio:78/104;margin-bottom:7px;transition:transform .45s cubic-bezier(.2,.8,.2,1);transform-origin:50% 100%}
.door:hover .hole{transform:scale(1.12)}
.door .rim,.door .pic{position:absolute;inset:0;clip-path:var(--shape)}.door .rim{background:var(--cream);inset:-3px -3px 0}
.door .pic{overflow:hidden}.door .pic img{position:absolute;height:132%;width:auto;max-width:none;left:50%;top:var(--py);translate:var(--px) 0}
@container(max-width:900px){.ui{grid-template-columns:1fr auto;row-gap:18px}.go{grid-column:1/-1;grid-row:1}.about p{font-size:16px}.race{font-size:76px}.door{width:56px;font-size:14px}.top nav{gap:16px;font-size:16px}.top .brand{font-size:20px}}
@container(max-width:520px){.ui{grid-template-columns:1fr}.doors{justify-content:space-between}.about{text-align:center}.top .extra{display:none}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
</style></head><body><main id="view">
<header class="top"><span class="brand">RUSHFORM</span><nav aria-label="Menu"><button>Formula</button><button class="extra">Settings</button></nav></header>
<section class="ui"><div class="about"><h1></h1><p></p></div><div class="go"><button class="race">RACE</button><button class="drive">Free drive</button></div><div class="doors" role="group" aria-label="Go to another city"></div></section>
</main><script>
const L=__DATA__;
const C={
 mumbai:{t:'Mumbai',h:'Gateway of India',views:[['mumbai','Gateway of India'],['mumbai-marine','Marine Drive'],['mumbai-station','Chhatrapati Shivaji Maharaj Terminus'],['mumbai-raja','Lalbaugcha Raja'],['mumbai-bridge','The sea bridge'],['mumbai-temple','Mumbadevi temple']],p:'Evening by the sea, 5.6 km',top:'11.2%',w:'83%',ink:'#fff0d6',g:['#0d0716f2','#0d071699'],px:'-50%',py:'-26%'},
 jaipur:{t:'Jaipur',h:'Hawa Mahal',views:[['jaipur','Hawa Mahal'],['jaipur-lake','Jal Mahal'],['jaipur-gate','Patrika Gate'],['jaipur-hall','Albert Hall'],['jaipur-obs','Jantar Mantar'],['jaipur-city','The Pink City gate']],p:'Golden morning, 4.5 km',top:'10.5%',w:'66%',ink:'#fff3df',g:['#1d1a24eb','#1d1a24a6'],px:'-50%',py:'-26%'},
 delhi:{t:'Delhi',h:'Dogra Hall, IIT Delhi',views:[['delhi','Dogra Hall, IIT Delhi'],['delhi-avenue','The flower avenue','#fff4e2'],['delhi-circle','Himadri Circle'],['delhi-square','Red Square'],['delhi-food','Rajdhani, Hostel Road']],p:'Winter fog on campus, 2.9 km',top:'11%',w:'59%',x:'41.5%',nav:'#232b26',ink:'#b5492f',g:['#11130feb','#11130f99'],px:'-56%',py:'-24%'},
 wonders:{t:'Wonders',h:'Taj Mahal',views:[['wonders','Taj Mahal'],['wonders-colosseum','Colosseum'],['wonders-wall','Great Wall of China'],['wonders-petra','Petra'],['wonders-pyramid','Chichen Itza'],['wonders-machu','Machu Picchu'],['wonders-christ','Christ the Redeemer']],p:'All seven in one sunset lap, 8.2 km',top:'12.5%',w:'84%',ink:'#fffaf2',g:['#141b2eeb','#141b2e8c'],px:'-50%',py:'-26%'}};
const ids=Object.keys(C),$=(s,r=document)=>r.querySelector(s),view=$('#view'),calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const poly=(d,x,y,w,h)=>`polygon(${d.map(p=>`${(x+p[0]*w).toFixed(1)}px ${(y+p[1]*h).toFixed(1)}px`).join(',')})`;
const unit=d=>`polygon(${d.map(p=>`${p[0]*100}% ${p[1]*100}%`).join(',')})`;
const scenes={};
for(const id of ids){const c=C[id],n=L.names[id],e=document.createElement('div');e.className='city';e.hidden=true;
 e.innerHTML=`<div class="zoom" style="position:absolute;inset:0"><div class="plate" style="--top:${c.top};--w:${c.w};--ink:${c.ink};--x:${c.x||'50%'};--g1:${c.g[0]};--g2:${c.g[1]}"><div class="sky"><div class="move" data-k=".25" style="height:100%">${(c.views||[[id]]).map((v,i)=>`<img class="v ${i?'':'on'}" src="${v[0]}-sky.webp" alt="">`).join('')}</div></div><div class="word move" data-k=".6"><svg viewBox="0 0 ${n.w} ${n.h}" role="img" aria-label="${c.t}"><path fill-rule="evenodd" d="${n.d}"/></svg></div><div class="front"><div class="move" data-k="1" style="height:100%">${(c.views||[[id]]).map((v,i)=>`<img class="v ${i?'':'on'}" src="${v[0]}-front.webp" alt="">`).join('')}</div></div><div class="floor"></div></div></div>`;
 view.insertBefore(e,view.firstChild);scenes[id]=e;}
let now=null,busy=false;
function doors(){ $('.doors').innerHTML=ids.filter(i=>i!==now).map(i=>`<button class="door" data-id="${i}" style="--shape:${unit(L.doors[i])};--px:${C[i].px};--py:${C[i].py}"><span class="hole"><span class="rim"></span><span class="pic"><img src="${i}-sky.webp" alt=""><img src="${i}-front.webp" alt=""></span></span>${C[i].t}</button>`).join('');}
function text(){const a=$('.about');$('h1',a).textContent=C[now].h;$('p',a).textContent=C[now].p;a.classList.remove('swap','place');void a.offsetWidth;a.classList.add('swap');}
// Each city walks through its places by itself, one every 3 seconds.
const HOLD=3000;let at=0,tick;
function place(i){const v=C[now].views;at=i;$('.top nav').style.color=v[i][2]||C[now].nav||'';for(const k of ['.sky','.front'])scenes[now].querySelectorAll(k+' .v').forEach((e,j)=>e.classList.toggle('on',j===i));
 const a=$('.about');$('h1',a).textContent=v[i][1];a.classList.remove('swap','place');void a.offsetWidth;a.classList.add('place');}
function tour(){clearInterval(tick);at=0;const v=C[now].views;if(!v)return;const s=scenes[now];for(const k of ['.sky','.front'])s.querySelectorAll(k+' .v').forEach((e,j)=>e.classList.toggle('on',!j));
 if(calm)return;const id=now;Promise.all([...s.querySelectorAll('.v')].map(e=>e.decode().catch(()=>0))).then(()=>{if(now!==id)return;clearInterval(tick);tick=setInterval(()=>{if(!busy&&!document.hidden)place((at+1)%v.length)},HOLD)});}
function tone(){tour();$('.top nav').style.color=C[now].nav||'';}
function show(id,from){
 if(busy||id===now)return;const next=scenes[id],old=now&&scenes[now];
 if(!old||calm||!from){if(old)old.hidden=true;next.hidden=false;next.classList.add('in');now=id;doors();text();tone();return;}
 busy=true;const r=from.getBoundingClientRect(),W=innerWidth,H=innerHeight,d=L.doors[id];
 // Walk through the doorway: its shape grows until it is wider than the screen.
 const s=Math.max(W,H)*2.6/r.width,cx=r.left+r.width/2,cy=r.top+r.height*.62,w=r.width*s,h=r.height*s;
 next.hidden=false;next.classList.add('in');next.style.zIndex=2;now=id;text();tone();const row=$('.doors');row.style.visibility='hidden';
 const o={duration:1250,easing:'cubic-bezier(.62,.02,.2,1)',fill:'both'};
 const a=next.animate([{clipPath:poly(d,r.left,r.top,r.width,r.height)},{clipPath:poly(d,W/2-w/2,H/2-h*.62,w,h)}],o);
 const z=$('.zoom',next).animate([{transform:`translate(${cx-W/2}px,${cy-H*.5}px) scale(2)`},{transform:'none'}],o);
 old.animate([{transform:'none'},{transform:'scale(1.06)'}],{duration:1250,easing:'ease-out'});
 a.onfinish=()=>{doors();row.style.visibility='';if(!calm)row.animate([{opacity:0,transform:'translateY(16px)'},{opacity:1,transform:'none'}],{duration:450,easing:'cubic-bezier(.2,.8,.2,1)'});a.cancel();z.cancel();old.hidden=true;old.classList.remove('in');next.style.zIndex='';busy=false;};
}
$('.doors').addEventListener('click',e=>{const b=e.target.closest('.door');if(b){show(b.dataset.id,$('.hole',b));}});
addEventListener('keydown',e=>{const k={ArrowRight:1,ArrowLeft:-1}[e.key];if(!k||busy)return;const id=ids[(ids.indexOf(now)+k+4)%4];show(id,$(`.door[data-id=${id}] .hole`));});
// Depth: sky, name and building shift by different amounts as the mouse moves.
let mx=0,my=0,x=0,y=0;if(!calm){addEventListener('pointermove',e=>{mx=e.clientX/innerWidth-.5;my=e.clientY/innerHeight-.5});
 (function f(){x+=(mx-x)*.05;y+=(my-y)*.05;for(const m of scenes[now].querySelectorAll('.move')){const k=+m.dataset.k;m.style.transform=`translate(${-x*k*16}px,${-Math.max(0,y)*k*0}px)`}requestAnimationFrame(f)})
 ;}
show(ids.includes(location.hash.slice(1))?location.hash.slice(1):'mumbai');
if(!calm)(function f(){x+=(mx-x)*.05;for(const m of scenes[now].querySelectorAll('.move'))m.style.transform=`translateX(${(-x*m.dataset.k*18).toFixed(2)}px)`;requestAnimationFrame(f)})();
</script></body></html>'''
a=html.index(" (function f(){x+=(mx-x)*.05;y+="); b=html.index("show(ids.includes")
html=html[:a].rstrip()+"}\n"+html[b:]
html=html.replace("let mx=0,my=0,x=0,y=0;","let mx=0,x=0;").replace(";my=e.clientY/innerHeight-.5","")
open(O+"index.html","w",encoding="utf8",newline="\n").write(html.replace("__DATA__",json.dumps(D,separators=(",",":"))))
