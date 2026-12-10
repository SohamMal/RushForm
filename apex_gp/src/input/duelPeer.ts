import { RTC_CONFIG, gatherDescription, openSignalSocket, readDescription } from '../../phone/rtc.js';
import type { Entry } from '../ui/duelLobby';

export async function duelPeer(entry: Entry, connected: (channel:RTCDataChannel)=>void, status:(s:string)=>void) {
  let config = RTC_CONFIG;
  // An operator can point this at a service that returns short-lived TURN credentials.
  const endpoint = import.meta.env.VITE_RACE_ICE_ENDPOINT;
  if (endpoint) {
    const response = await fetch(endpoint);
    if (!response.ok) throw Error('Race relay configuration is unavailable.');
    config = {iceServers:(await response.json()).iceServers};
  }
  const pc = new RTCPeerConnection(config);
  const prefix = 'apex-duel-'+entry.room;
  const guest = prefix+'-'+crypto.randomUUID();
  const self = entry.host ? prefix : guest;
  let other = entry.host ? '' : prefix;
  const bind = (ch:RTCDataChannel) => {
    ch.onopen = () => connected(ch);
    ch.onclose = () => status('Connection closed. Create a new race to play again.');
  };
  pc.ondatachannel = e => bind(e.channel);
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'disconnected') status('Connection interrupted · reconnecting…');
    if (pc.connectionState === 'connected') status('');
    if (pc.connectionState === 'failed') status('Connection failed. Try another network or a configured race relay.');
  };
  const signal = openSignalSocket(self,{
    onOpen: async () => {
      if (entry.host) { status('Waiting for a friend'); return; }
      try {
        bind(pc.createDataChannel('race'));
        const sdp = await gatherDescription(pc,await pc.createOffer());
        signal.send('OFFER',prefix,{sdp});
      } catch { status('Could not create the race connection.'); }
    },
    onMessage: async msg => {
      if (!msg.src || typeof msg.payload?.sdp !== 'string') return;
      try {
        if (entry.host && !other && msg.type === 'OFFER' && msg.src.startsWith(prefix+'-')) {
          other = msg.src;
          await pc.setRemoteDescription(readDescription(msg.payload.sdp,'offer'));
          const sdp = await gatherDescription(pc,await pc.createAnswer());
          signal.send('ANSWER',other,{sdp});
        } else if (!entry.host && msg.src === other && msg.type === 'ANSWER') {
          await pc.setRemoteDescription(readDescription(msg.payload.sdp,'answer'));
        }
      } catch { status('Pairing failed. Reopen the invite to retry.'); }
    },
    onError: status,
    onClose: () => { if(pc.connectionState !== 'connected') status('Pairing service disconnected.'); }
  });
  window.addEventListener('pagehide',()=>{signal.close();pc.close();},{once:true});
}

