import { drawPairQr } from './pairQr';
import {
  RTC_CONFIG,
  gatherDescription,
  openSignalSocket,
  randomCode,
  readDescription,
  type SignalSocket,
} from '../../phone/rtc.js';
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
  let signal: SignalSocket | null = null;

  const panel = document.createElement('details');
  // Opened from the menus (showPhonePanel), top centre: hosts such as Netlify put their own badge in
  // the bottom-right corner, over anything fixed there. Hidden whenever it is closed.
  panel.id = 'phone-panel';
  panel.hidden = true;
  panel.addEventListener('toggle', () => { if (!panel.open) panel.hidden = true; });
  panel.className = 'rf-pairing';
  panel.innerHTML = [
    '<summary>Phone controller link</summary>',
    '<p>Connect from any network — share the link or 6-digit code.</p>',
    '<button data-new>Create pairing code</button>',
    '<section data-room hidden>',
    '  <canvas data-qr aria-label="Scan this code to pair your phone"></canvas>',
    '  <p>Code: <strong data-code style="font-size:1.3em;letter-spacing:0.12em"></strong></p>',
    '  <input readonly data-link aria-label="Phone pairing link" style="width:100%;box-sizing:border-box">',
    '  <button data-copy>Copy link</button>',
    '</section>',
    '<details data-manual style="margin-top:8px"><summary>Manual link (offline / fallback)</summary>',
    '  <button data-manual-new>Create manual link</button>',
    '  <section data-manual-box hidden>',
    '    <p>Open this link on your phone, then paste the reply here.</p>',
    '    <input readonly data-manual-link aria-label="Manual pairing link" style="width:100%;box-sizing:border-box">',
    '    <button data-manual-copy>Copy manual link</button>',
    '    <textarea data-reply aria-label="Phone reply" style="width:100%;box-sizing:border-box;margin-top:6px"></textarea>',
    '    <button data-connect>Connect phone</button>',
    '  </section>',
    '</details>',
    '<p role="status"></p><button data-close>Close and return</button>',
  ].join('');
  document.body.append(panel);
  panel.querySelector('[data-close]')!.addEventListener('click', () => { panel.open = false; });
  panel.addEventListener('keydown', e => e.stopPropagation());
  panel.addEventListener('keyup', e => e.stopPropagation());

  const summary = panel.querySelector('summary')!;
  const roomSection = panel.querySelector<HTMLElement>('[data-room]')!;
  const codeEl = panel.querySelector<HTMLElement>('[data-code]')!;
  const linkInput = panel.querySelector<HTMLInputElement>('[data-link]')!;
  const manualBox = panel.querySelector<HTMLElement>('[data-manual-box]')!;
  const manualLink = panel.querySelector<HTMLInputElement>('[data-manual-link]')!;
  const reply = panel.querySelector<HTMLTextAreaElement>('[data-reply]')!;
  const message = panel.querySelector<HTMLElement>('[role=status]')!;

  const resetConnection = () => {
    signal?.close(); signal = null;
    peer?.close(); peer = null;
    latest = null;
    summary.textContent = 'Phone controller';
  };

  const createPeer = (receiveChannel = false) => {
    peer?.close();
    latest = null;
    const current = new RTCPeerConnection(RTC_CONFIG);
    peer = current;
    current.onconnectionstatechange = () => {
      if (peer !== current || current.connectionState !== 'failed') return;
      latest = null;
      summary.textContent = 'Phone connection failed';
      message.textContent = 'Connection failed. Create a new pairing code and try again.';
      panel.hidden = false; panel.open = true;
    };
    const attach = (channel: RTCDataChannel) => {
      if (channel.label !== 'controls') { channel.close(); return; }
      let sequence = 0;
      const taps = { camera: 0, pause: 0 };
      channel.onmessage = e => {
        if (current !== peer || typeof e.data !== 'string' || e.data.length > 512) return;
        try {
          const p = JSON.parse(e.data);
          if (!Number.isSafeInteger(p.seq) || p.seq <= sequence || !Number.isFinite(p.steer) || Math.abs(p.steer) > 1 ||
            ![p.throttle, p.brake].every(v => Number.isFinite(v) && v >= 0 && v <= 1)) return;
          sequence = p.seq;
          latest = { steer: p.steer, throttle: p.throttle, brake: p.brake, at: Date.now(), assistedSteering: p.mode === 'tilt' || p.mode === 'xbox' };
          for (const action of ['camera', 'pause'] as const) {
            const count = p.taps?.[action];
            if (Number.isSafeInteger(count) && count > taps[action]) { taps[action] = count; onAction(action); }
          }
        } catch { return; }
      };
      const connected = () => {
        if (peer !== current) return;
        signal?.close(); signal = null;
        summary.textContent = 'Phone connected';
        panel.open = false;
        message.textContent = 'Connected.';
      };
      channel.onopen = connected;
      if (channel.readyState === 'open') connected();
      channel.onclose = () => {
        if (peer !== current) return;
        latest = null;
        summary.textContent = 'Phone disconnected';
        message.textContent = 'Create a new pairing code to reconnect.';
      };
    };
    if (receiveChannel) current.ondatachannel = event => attach(event.channel);
    else attach(current.createDataChannel('controls', { ordered: false, maxRetransmits: 0 }));
    return current;
  };

  const copyField = async (input: HTMLInputElement) => {
    try { await navigator.clipboard.writeText(input.value); message.textContent = 'Link copied.'; }
    catch { input.select(); message.textContent = 'Copy the selected link.'; }
  };

  panel.querySelector<HTMLButtonElement>('[data-copy]')!.onclick = () => copyField(linkInput);
  panel.querySelector<HTMLButtonElement>('[data-manual-copy]')!.onclick = () => copyField(manualLink);

  panel.querySelector<HTMLButtonElement>('[data-new]')!.onclick = () => {
    if (['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) {
      message.textContent = 'For local pairing, start Play Apex GP.cmd and scan the Wi-Fi code in that game window.';
      return;
    }
    resetConnection();
    roomSection.hidden = true;
    manualBox.hidden = true;
    if (!window.RTCPeerConnection) { message.textContent = 'WebRTC is unavailable in this browser.'; return; }

    const code = randomCode();
    const hostId = `apexgp-v1-${code}`;
    let activePhoneId: string | null = null;
    let readyAnswer: RTCSessionDescriptionInit | null = null;
    message.textContent = 'Creating pairing code…';

    const sock = openSignalSocket(hostId, {
      onOpen() {
        if (signal !== sock) return;
        const url = new URL('./phone/pad.html', location.href);
        url.search = `code=${code}`;
        codeEl.textContent = code;
        linkInput.value = url.href;
        void drawPairQr(panel.querySelector<HTMLCanvasElement>('[data-qr]')!, url.href).catch(() => { /* The link and numeric code are available independently. */ });
        roomSection.hidden = false;
        message.textContent = 'Waiting for phone…';
      },
      async onMessage(msg) {
        if (signal !== sock || !msg.src || !msg.payload) return;
        const payload = msg.payload;
        if (msg.type !== 'OFFER' || payload.type !== 'data' || !payload.sdp ||
            typeof payload.connectionId !== 'string') return;
        if (activePhoneId && activePhoneId !== msg.src) return;
        const answer = () => {
          if (readyAnswer)
            sock.send('ANSWER', msg.src!, {type:'data', connectionId:payload.connectionId, sdp:readyAnswer});
        };
        if (activePhoneId === msg.src) { answer(); return; }
        activePhoneId = msg.src;
        message.textContent = 'Phone found, connecting.';
        const current = createPeer(true);
        try {
          await current.setRemoteDescription(payload.sdp as RTCSessionDescriptionInit);
          await gatherDescription(current, await current.createAnswer());
          if (peer === current && current.localDescription) {
            readyAnswer = current.localDescription.toJSON();
            answer();
          }
        } catch {
          activePhoneId = null;
          message.textContent = 'Could not answer the phone. Create a new pairing code.';
        }
      },
      onClose() {
        if (signal !== sock) return;
        roomSection.hidden = true;
        message.textContent = 'Pairing service disconnected. Create a fresh pairing code.';
      },
      onError(reason) {
        if (signal !== sock) return;
        roomSection.hidden = true;
        message.textContent = `${reason} You can also use Manual link below.`;
      },
    });
    signal = sock;
  };

  panel.querySelector<HTMLButtonElement>('[data-manual-new]')!.onclick = async () => {
    resetConnection();
    roomSection.hidden = true;
    manualBox.hidden = true;
    reply.value = '';
    if (!window.RTCPeerConnection) { message.textContent = 'WebRTC is unavailable in this browser.'; return; }
    const current = createPeer();
    message.textContent = 'Preparing manual link…';
    try {
      const offer = await gatherDescription(current, await current.createOffer());
      if (current !== peer) return;
      const url = new URL('./phone/pad.html', location.href);
      url.hash = 'offer=' + offer;
      manualLink.value = url.href;
      manualBox.hidden = false;
      message.textContent = '';
    } catch {
      if (peer === current) message.textContent = 'Could not prepare the link. Check your network and try again.';
    }
  };

  panel.querySelector<HTMLButtonElement>('[data-connect]')!.onclick = async () => {
    if (!peer) return;
    try {
      await peer.setRemoteDescription(readDescription(reply.value, 'answer'));
      message.textContent = 'Connecting…';
    } catch {
      message.textContent = 'Invalid or expired reply. Use the reply for the latest link.';
    }
  };

  return () => latest && Date.now() - latest.at < 300 ? latest : null;
}
