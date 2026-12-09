export const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

export function randomCode() {
  if (globalThis.crypto?.getRandomValues) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return String(100000 + (buf[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function openSignalSocket(id, handlers) {
  const base = globalThis.__APEX_SIGNAL_URL__ ?? 'wss://0.peerjs.com/peerjs';
  const token = Math.random().toString(36).slice(2, 12);
  const sep = base.includes('?') ? '&' : '?';
  const url = `${base}${sep}key=peerjs&id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}&version=1.5.4`;
  const ws = new WebSocket(url);
  let closed = false;
  let heartbeat = null;

  const stop = () => {
    if (closed) return;
    closed = true;
    if (heartbeat !== null) { clearInterval(heartbeat); heartbeat = null; }
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close();
  };

  ws.onopen = () => {
    if (closed) return;
    heartbeat = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'HEARTBEAT' }));
    }, 5000);
  };

  ws.onmessage = event => {
    if (closed || typeof event.data !== 'string') return;
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }
    if (msg.type === 'OPEN') handlers.onOpen?.();
    else if (msg.type === 'ID-TAKEN' || msg.type === 'ERROR' || msg.type === 'EXPIRE') {
      handlers.onError?.(msg.payload?.msg || msg.type);
    } else if (msg.type === 'OFFER' || msg.type === 'ANSWER' || msg.type === 'CANDIDATE') {
      handlers.onMessage?.(msg);
    }
  };

  ws.onerror = () => {
    if (!closed) handlers.onError?.('Could not reach pairing server.');
  };

  ws.onclose = () => {
    if (heartbeat !== null) { clearInterval(heartbeat); heartbeat = null; }
    if (!closed) { closed = true; handlers.onClose?.(); }
  };

  return {
    send(type, dst, payload) {
      if (!closed && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type, dst, payload }));
      }
    },
    close: stop,
  };
}

export async function gatherDescription(peer, description) {
  await peer.setLocalDescription(description);
  if (peer.iceGatheringState !== 'complete') {
    await new Promise((resolve, reject) => {
      const finish = () => {
        clearTimeout(timer);
        peer.removeEventListener('icegatheringstatechange', changed);
        if (peer.localDescription?.sdp.includes('a=candidate:')) resolve();
        else reject(new Error('No network address found. Check your connection and retry.'));
      };
      const changed = () => { if (peer.iceGatheringState === 'complete') finish(); };
      const timer = setTimeout(finish, 6000);
      peer.addEventListener('icegatheringstatechange', changed);
      changed();
    });
  }
  const sdp = peer.localDescription.sdp;
  if (!sdp.includes('a=candidate:')) throw Error('No network address found.');
  return btoa(sdp).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '');
}

export function readDescription(text, type) {
  if (!text || text.length > 64000) throw Error('Invalid pairing text.');
  return { type, sdp: atob(text.trim().replaceAll('-','+').replaceAll('_','/')) };
}
