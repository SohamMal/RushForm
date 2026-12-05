export function formatTime(seconds){
  if(!Number.isFinite(seconds)) return '--:--.---';
  const mins=Math.floor(seconds/60),secs=seconds%60;
  return `${String(mins).padStart(2,'0')}:${secs.toFixed(3).padStart(6,'0')}`;
}
export function updateHUD({speed,lap,last,best,session,gear}){
  document.getElementById('speed').textContent=String(Math.round(Math.abs(speed)*3.6)).padStart(3,'0');
  document.getElementById('gear').textContent=gear;
  document.getElementById('lap').textContent=`${lap} / ∞`;
  document.getElementById('last').textContent=formatTime(last);
  document.getElementById('best').textContent=formatTime(best);
  document.getElementById('sessionTime').textContent=formatTime(session);
}
export function flashFlag(message){
  const el=document.getElementById('flag');el.textContent=message;el.classList.add('show');
  window.clearTimeout(flashFlag.timer);flashFlag.timer=window.setTimeout(()=>el.classList.remove('show'),1700);
}
