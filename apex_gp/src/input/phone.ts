import { drawPairQr } from './pairQr';
import { openHostedPhone } from './hostedPhone';

export interface PhoneState { steer: number; throttle: number; brake: number; at: number; assistedSteering?: boolean }

/** The launcher supplies the capability in the URL fragment, so normal games open no connection. */
export function openPhoneController(onAction: (action: 'camera' | 'pause') => void): (() => PhoneState | null) | null {
  const key = new URLSearchParams(location.hash.slice(1)).get('phone');
  if (!key) return openHostedPhone(onAction);
  if (location.hostname !== '127.0.0.1' || !/^[0-9a-f]{48}$/.test(key)) return null;
  const details = document.createElement('details');
  details.id = 'phone-panel';
  details.className = 'rf-pairing';
  details.hidden = true;
  details.addEventListener('toggle', () => { if (!details.open) details.hidden = true; });
  const summary = document.createElement('summary');
  summary.textContent = 'Pair phone controller';
  const info = document.createElement('div');
  const close = document.createElement('button');
  close.textContent = 'Close and return';
  close.onclick = () => { details.open = false; };
  details.append(summary, info, close); document.body.append(details);
  let latest: PhoneState | null = null, connected = false;
  const events = new EventSource('/phone-events?key='+key);
  events.onmessage = e => {
    const data = JSON.parse(e.data);
    if (Array.isArray(data.links)) {
      info.replaceChildren();
      const select = document.createElement('select');
      select.setAttribute('aria-label', 'Laptop network address');
      for (const url of data.links) select.add(new Option(url, url));
      const canvas = document.createElement('canvas');
      canvas.dataset.qr = '';
      const redraw = () => { void drawPairQr(canvas, select.value).catch(() => { canvas.hidden = true; }); };
      select.onchange = redraw;
      info.append('On the same Wi-Fi, scan or open ', select, canvas, 'Enter code '+data.pin);
      redraw();
      return;
    }
    latest = data;
    if (Date.now()-data.at < 300 && Array.isArray(data.actions)) {
      for (const action of data.actions) if (action === 'camera' || action === 'pause') onAction(action);
    }
    if (!connected) { connected = true; details.open = false; summary.textContent = 'Phone connected'; }
  };
  return () => {
    if (latest && Date.now()-latest.at < 300) return latest;
    if (connected) { connected = false; summary.textContent = 'Phone signal lost'; }
    return null;
  };
}
