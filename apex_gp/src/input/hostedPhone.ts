import { gatherDescription, readDescription } from '../../phone/rtc.js';
import type { PhoneState } from './phone';

/** Open the phone pairing panel (from the main or pause menu). */
export function showPhonePanel(): void {
  const panel = document.getElementById('phone-panel') as HTMLDetailsElement | null;
  if (!panel) return;
  panel.hidden = false;
  panel.open = true;
}

export function openHostedPhone(onAction: (action: 'camera' | 'pause') => void) {
  let latest: PhoneState | null = null;
  let peer: RTCPeerConnection | null = null;
  const panel = document.createElement('details');
  // Opened from the menus (showPhonePanel), top centre: hosts such as Netlify put their own badge in
  // the bottom-right corner, over anything fixed there. Hidden whenever it is closed.
  panel.id = 'phone-panel';
  panel.hidden = true;
  panel.addEventListener('toggle', () => { if (!panel.open) panel.hidden = true; });
  panel.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);width:min(440px,92vw);box-sizing:border-box;z-index:10000;max-width:90vw;background:#102020f5;color:white;border-radius:8px;padding:8px 12px;font:14px/1.5 system-ui;pointer-events:auto';
  panel.innerHTML = '<summary>Phone controller</summary><p>Connect both devices to the same Wi-Fi.</p><button data-new>Create pairing link</button><section hidden><p>Send this link privately to your phone and open it there.</p><input readonly aria-label="Phone pairing link"><button data-copy>Copy link</button><p>Paste the reply from your phone here.</p><textarea aria-label="Phone reply"></textarea><button data-connect>Connect phone</button></section><p role="status"></p>';
  document.body.append(panel);
  panel.addEventListener('keydown', e => e.stopPropagation());
  panel.addEventListener('keyup', e => e.stopPropagation());
  const summary = panel.querySelector('summary')!;
  const section = panel.querySelector('section')!;
  const message = panel.querySelector('[role=status]')!;
  const link = panel.querySelector('input')!;
  const reply = panel.querySelector('textarea')!;
  panel.querySelector<HTMLButtonElement>('[data-copy]')!.onclick = async () => {
    try { await navigator.clipboard.writeText(link.value); message.textContent = 'Link copied.'; }
    catch { link.select(); message.textContent = 'Copy the selected link.'; }
  };
  panel.querySelector<HTMLButtonElement>('[data-new]')!.onclick = async () => {
    peer?.close(); peer = null; latest = null;
    section.hidden = true; summary.textContent = 'Phone controller'; reply.value = '';
    if (!window.RTCPeerConnection) { message.textContent = 'WebRTC is unavailable in this browser.'; return; }
    const current = new RTCPeerConnection();
    peer = current;
    current.onconnectionstatechange = () => {
      if (peer !== current || current.connectionState !== 'failed') return;
      latest = null;
      summary.textContent = 'Phone connection failed';
      message.textContent = 'Use the same non-guest Wi-Fi on both devices, then create a fresh link.';
      panel.hidden = false; panel.open = true;
    };
    const channel = current.createDataChannel('controls', {ordered:false, maxRetransmits:0});
    let sequence = 0;
    const taps = { camera:0, pause:0 };
    channel.onmessage = e => {
      if (current !== peer || typeof e.data !== 'string' || e.data.length > 512) return;
      try {
        const p = JSON.parse(e.data);
        if (!Number.isSafeInteger(p.seq) || p.seq <= sequence || !Number.isFinite(p.steer) || Math.abs(p.steer)>1 ||
          ![p.throttle,p.brake].every(v => Number.isFinite(v) && v>=0 && v<=1)) return;
        sequence = p.seq;
        latest = { steer:p.steer, throttle:p.throttle, brake:p.brake, at:Date.now(), assistedSteering:p.mode==='tilt'||p.mode==='xbox' };
        for (const action of ['camera','pause'] as const) {
          const count = p.taps?.[action];
          if (Number.isSafeInteger(count) && count > taps[action]) { taps[action]=count; onAction(action); }
        }
      } catch { return; }
    };
    channel.onopen = () => { if (peer===current) { summary.textContent='Phone connected'; panel.open=false; message.textContent='Connected.'; } };
    channel.onclose = () => { if (peer===current) { latest=null; summary.textContent='Phone disconnected'; message.textContent='Create a new pairing link to reconnect.'; } };
    message.textContent='Preparing link…';
    try {
      const offer = await gatherDescription(current, await current.createOffer());
      if (current !== peer) return;
      const url = new URL('./phone/pad.html', location.href);
      url.hash = 'offer='+offer; link.value=url.href; section.hidden=false; message.textContent='';
    } catch { if (peer===current) message.textContent='Could not prepare the link. Check Wi-Fi and try again.'; }
  };
  panel.querySelector<HTMLButtonElement>('[data-connect]')!.onclick = async () => {
    if (!peer) return;
    try { await peer.setRemoteDescription(readDescription(reply.value,'answer')); message.textContent='Connecting. If this stalls, check Wi-Fi and create a fresh link.'; }
    catch { message.textContent='Invalid or expired reply. Use the reply for the latest link.'; }
  };
  return () => latest && Date.now()-latest.at<300 ? latest : null;
}
