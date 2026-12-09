import { RTC_CONFIG, gatherDescription, openSignalSocket, readDescription } from '../../phone/rtc.js';
import type { Entry } from '../ui/duelLobby';

export interface RaceChannel {
  readonly readyState: string;
  readonly bufferedAmount: number;
  onmessage: ((event: MessageEvent) => void) | null;
  send(data: string): void;
}

async function localPeer(entry: Entry, connected: (channel: RaceChannel)=>void, status:(s:string)=>void) {
  const url = '/_race/'+entry.room+'/'+(entry.host?'host':'guest');
  const token = Array.from(crypto.getRandomValues(new Uint32Array(4)), n=>n.toString(16).padStart(8,'0')).join('');
  const headers = {'Content-Type':'application/json','X-Race-Token':token};
  const queue:string[]=[];
  let open=false, stopped=false, sending=false;
  const channel:RaceChannel={
    get readyState(){return open?'open':'connecting';},
    get bufferedAmount(){return queue.length*512;},
    onmessage:null,
    send(data){queue.push(data);void flush();}
  };
  function stop(message:string){if(!stopped){stopped=true;open=false;status(message);}}
  async function flush(){
    if(sending || stopped)return;
    sending=true;
    try {
      while(queue.length && !stopped){
        const response=await fetch(url,{method:'POST',headers,body:JSON.stringify(queue.splice(0,32))});
        if(!response.ok)throw Error();
      }
    }catch{stop('Lost connection to the local launcher. Keep its window open and create a new race.');}
    finally{sending=false;}
  }
  status(entry.host?'Waiting for a friend':'Joining local race...');
  while(!stopped){
    const response=await fetch(url,{headers,cache:'no-store'});
    if(!response.ok){stop(response.status===409?'This race slot is already in use.':'Race unavailable. Open a fresh invite from the host.');return;}
    const state=await response.json();
    if(state.connected && !open){open=true;status('');connected(channel);}
    if(state.lost){stop('Other browser disconnected. Create a new race to reconnect.');return;}
    for(const data of state.messages)channel.onmessage?.(new MessageEvent('message',{data}));
    if(!state.connected) await new Promise(resolve=>setTimeout(resolve,250));
  }
}

export async function duelPeer(entry: Entry, connected: (channel:RaceChannel)=>void, status:(s:string)=>void) {
  if(new URL(location.href).searchParams.get('transport')==='local') return localPeer(entry,connected,status);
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
  const guest = prefix+'-'+Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16)).join('');
  const self = entry.host ? prefix : guest;
  let other = entry.host ? '' : prefix;
  const bind = (ch:RTCDataChannel) => {
    ch.onopen = () => connected(ch);
    ch.onclose = () => status('Connection closed. Create a new race to play again.');
  };
  pc.ondatachannel = e => bind(e.channel);
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'disconnected') status('Connection interrupted Â· reconnectingâ€¦');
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
      if (!msg.src) return;
      if (!entry.host && msg.src === prefix && msg.payload?.full === true) { status('This race already has two drivers.'); return; }
      if (entry.host && other && other !== msg.src && msg.type === 'OFFER') {
        signal.send('ANSWER',msg.src,{full:true}); return;
      }
      if (typeof msg.payload?.sdp !== 'string') return;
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
    onClose: () => { if(pc.connectionState !== 'connected') status('Public pairing server disconnected. For two browsers on this computer, start Play Multiplayer.cmd and create a fresh invite.'); }
  });
  window.addEventListener('pagehide',()=>{signal.close();pc.close();},{once:true});
}

