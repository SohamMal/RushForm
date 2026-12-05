import { gatherDescription, readDescription } from './rtc.js';
let direct = null;
const el = id => document.getElementById(id);
const status = message => { el('status').textContent = message; };
let key = '', seq = 0, busy = false, waitingCentre = false, centre = null;
let steer = 0;
let motionFresh = false, reconnecting = false, blurred = false;
const wheelReady = 'Wheel ready. Tilt left or right to steer.';
const fingers = {brake:new Set(), throttle:new Set()};
const xbox = el('xbox');
const stick = el('stick');
const triggers = {brake:0, throttle:0};
const taps = {camera:0, pause:0};
let stickFinger = null;
let stickOriginX = 0;
const clearControls = [];
function showWheel(value) {
  steer = Math.max(-1,Math.min(1,value));
  el('mark').style.left = (50-50*steer)+'%';
}
function release() {
  for (const clear of clearControls) clear();
  for (const [name,ids] of Object.entries(fingers)) { ids.clear(); el(name).classList.remove('active'); }
  showWheel(0); el('touch').value = '0';
}
function suspendInputs() {
  release(); motionFresh = false;
}
function resetTilt() {
  suspendInputs(); centre = null; waitingCentre = false;
  if (key && el('mode').value === 'tilt') status('Hold the phone upright like a wheel, then tap Enable tilt & centre.');
}
el('pair').onsubmit = async event => {
  event.preventDefault();
  try {
    const response = await fetch('/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:el('pin').value})});
    if (!response.ok) { status(({409:'Another phone is connected. Close its page and wait four seconds.',429:'Too many attempts. Try again in a minute.'})[response.status] ?? 'Check the pairing code on the laptop.'); return; }
    key = await response.text(); seq = 0; taps.camera = 0; taps.pause = 0;
    el('pair').hidden = true; el('drive').hidden = false; updateMode();
  } catch { status('Could not reach the laptop. Check Wi-Fi and try again.'); }
};
el('center').onclick = async () => {
  resetTilt();
  try {
    const motion = window.DeviceMotionEvent;
    if (!window.isSecureContext || !motion || (motion.requestPermission && await motion.requestPermission() !== 'granted')) throw Error();
    waitingCentre = true; status('Hold still for centre.');
    setTimeout(()=>{if(waitingCentre) status('No usable motion yet. Hold the screen upright or select Touch steering.');},1500);
  } catch { status('Motion is unavailable. Allow motion in your browser or select Touch steering.'); }
};
window.addEventListener('devicemotion',e=>{
  if (document.hidden || blurred || el('mode').value !== 'tilt' || (!waitingCentre && centre === null)) return;
  const g = e.accelerationIncludingGravity;
  if (!g || !Number.isFinite(g.x) || !Number.isFinite(g.y) || Math.hypot(g.x,g.y)<3) return;
  const angle = Math.atan2(g.x,g.y);
  if (waitingCentre) { centre = angle; waitingCentre = false; }
  if (!motionFresh && !reconnecting) status(wheelReady);
  motionFresh = true;
  const roll = Math.atan2(Math.sin(angle-centre),Math.cos(angle-centre))*180/Math.PI;
  // Ignore small hand movements, then progressively use the range out to 48 degrees.
  const demand = Math.sign(roll)*Math.min(1,Math.max(0,(Math.abs(roll)-3)/45))**1.5;
  showWheel(demand);
});
function updateMode() {
  suspendInputs(); waitingCentre = false;
  const mode = el('mode').value;
  if (mode === 'tilt') status(centre === null ? 'Tap Enable tilt & centre to set your neutral position.' : 'Tilt selected. Using your saved centre.');
  const touch = mode === 'touch';
  xbox.hidden = mode !== 'xbox';
  document.querySelector('.wheel').hidden = !xbox.hidden;
  document.querySelector('.pedals').hidden = !xbox.hidden;
  el('touch').hidden = !touch; el('center').hidden = mode !== 'tilt';
  if (touch) status('Drag to steer. Release to centre.');
  if (mode === 'xbox') status('Rest your thumb on the stick, then slide to turn. Lift to straighten.');
}
el('mode').onchange = updateMode;

function moveStick(event) {
  const box = stick.getBoundingClientRect();
  const travel = (box.width - el('cap').offsetWidth) / 2;
  const x = Math.max(-1,Math.min(1,(event.clientX-stickOriginX)/(box.width*0.44)));
  el('cap').style.left = (box.width/2 + x*travel)+'px';
  // Same centre deadzone and progressive curve as the standard gamepad preset.
  showWheel(-Math.sign(x)*(Math.max(0,Math.abs(x)-0.08)/0.92)**1.6);
}
function centreStick() { stickFinger = null; el('cap').style.left = '50%'; showWheel(0); }
clearControls.push(centreStick);
stick.onpointerdown = event => {
  if (stickFinger !== null) return;
  event.preventDefault(); stickFinger = event.pointerId;
  stickOriginX = event.clientX;
  stick.setPointerCapture(stickFinger); moveStick(event);
};
stick.onpointermove = event => { if (event.pointerId === stickFinger) moveStick(event); };
const endings = ['pointerup','pointercancel','lostpointercapture'];
for (const type of endings) stick.addEventListener(type,e=>{if (e.pointerId === stickFinger) centreStick();});
for (const [id,pedal] of [['lt','brake'],['rt','throttle']]) {
  const button = el(id);
  let finger = null;
  const change = e => {
    const box = button.getBoundingClientRect();
    const fraction = Math.max(0,Math.min(1,(e.clientX-box.left)/box.width));
    triggers[pedal] = 0.25 + 0.75*Math.min(1,fraction/0.94);
    button.style.setProperty('--fill',(100*triggers[pedal])+'%');
  };
  const clear = () => { finger = null; triggers[pedal] = 0; button.style.setProperty('--fill','0%'); };
  clearControls.push(clear);
  button.onpointerdown = e => {
    if (finger !== null) return;
    e.preventDefault(); finger = e.pointerId; button.setPointerCapture(finger); change(e);
  };
  button.onpointermove = e => { if (e.pointerId === finger) change(e); };
  for (const type of endings) button.addEventListener(type,e=>{if (e.pointerId === finger) clear();});
}
for (const button of xbox.querySelectorAll('[data-action]')) {
  button.onclick = () => { taps[button.dataset.action]++; };
}
xbox.oncontextmenu = e=>e.preventDefault();
el('touch').oninput = ()=>showWheel(-Number(el('touch').value)/100);
for (const event of ['pointerup','pointercancel','lostpointercapture']) el('touch').addEventListener(event,()=>{el('touch').value='0';showWheel(0);});
for (const button of [el('brake'),el('throttle'),...xbox.querySelectorAll('[data-pedal]')]) {
  const ids = fingers[button.dataset.pedal ?? button.id];
  clearControls.push(()=>button.classList.remove('active'));
  button.oncontextmenu = e=>e.preventDefault();
  button.onpointerdown = e=>{ e.preventDefault(); button.setPointerCapture(e.pointerId); ids.add(e.pointerId); button.classList.add('active'); };
  for(const event of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(event,e=>{ids.delete(e.pointerId);button.classList.toggle('active',ids.size>0);});
}
window.addEventListener('blur',()=>{ blurred = true; suspendInputs(); });
window.addEventListener('focus',()=>{ blurred = false; });
window.addEventListener('pagehide',suspendInputs);
window.addEventListener('pageshow',()=>{ blurred = false; });
document.addEventListener('visibilitychange',()=>{
  suspendInputs();
  if (!document.hidden) blurred = false;
});
async function send() {
  if (!key || busy || document.hidden) return;
  const ready = !blurred && (el('mode').value!=='tilt' || motionFresh);
  const pedal = name => ready ? Math.max(Number(fingers[name].size>0),triggers[name]) : 0;
  const packet = JSON.stringify({seq:++seq,steer:ready?steer:0,mode:el('mode').value,brake:pedal('brake'),throttle:pedal('throttle'),taps});
  if (direct) {
    if (direct.readyState === 'open' && direct.bufferedAmount === 0) direct.send(packet);
    return;
  }
  busy = true;
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),500);
  try {
    const response = await fetch('/input',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
      body:packet});
    if (response.status===403) {key='';release();el('drive').hidden=true;el('pair').hidden=false;status('Session ended. Pair again.');}
    else if (!response.ok) throw Error();
    else if (reconnecting) {
      reconnecting = false;
      if (el('mode').value !== 'tilt') status('Connected.');
      else if (centre !== null) status(motionFresh ? wheelReady : 'Connected. Waiting for motion.');
      else if (!waitingCentre) status('Connected. Tap Enable tilt & centre.');
    }
  } catch { reconnecting = true; status('Connection interrupted. Reconnecting automatically.'); }
  finally {clearTimeout(timeout);busy=false;}
}
setInterval(send,33);

async function pairDirect(offer) {
  const form = el('pair');
  form.innerHTML = '<h1>Pair your wheel</h1><p>Send this reply back to the laptop, paste it in Phone controller and select Connect phone.</p><textarea readonly aria-label="Pairing reply"></textarea><button type="button">Copy reply</button>';
  const field = form.querySelector('textarea');
  form.querySelector('button').onclick = async () => {
    try { await navigator.clipboard.writeText(field.value); status('Reply copied. Paste it on the laptop.'); }
    catch { field.select(); status('Copy the selected reply.'); }
  };
  status('Preparing reply…');
  const peer = new RTCPeerConnection();
  window.addEventListener('pagehide', () => peer.close(), {once:true});
  peer.ondatachannel = e => {
    const channel = e.channel;
    if (channel.label !== 'controls') { channel.close(); return; }
    direct = channel;
    const connected = () => {
      key = 'direct'; form.hidden = true; el('drive').hidden = false; updateMode();
    };
    channel.onopen = connected;
    if (channel.readyState === 'open') connected();
    channel.onclose = () => {
      key=''; release(); el('drive').hidden=true; form.hidden=false;
      status('Disconnected. Open a fresh pairing link from the laptop.');
    };
  };
  await peer.setRemoteDescription(readDescription(offer,'offer'));
  field.value = await gatherDescription(peer, await peer.createAnswer());
  if (!key) status('Reply ready.');
}
const offer = new URLSearchParams(location.hash.slice(1)).get('offer');
if (offer) pairDirect(offer).catch(() => status('Pairing failed. Open a fresh link on the same Wi-Fi.'));
else if (location.pathname.endsWith('/phone/pad.html')) {
  el('pair').hidden = true;
  status('Open Phone controller in the laptop game and create a pairing link.');
}
