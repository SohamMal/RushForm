export async function gatherDescription(peer, description) {
  await peer.setLocalDescription(description);
  if (peer.iceGatheringState !== 'complete') {
    await new Promise((resolve, reject) => {
      const finish = () => {
        clearTimeout(timer);
        peer.removeEventListener('icegatheringstatechange', changed);
        if (peer.localDescription?.sdp.includes('a=candidate:')) resolve();
        else reject(new Error('No direct network address found. Check Wi-Fi and retry.'));
      };
      const changed = () => { if (peer.iceGatheringState === 'complete') finish(); };
      const timer = setTimeout(finish, 6000);
      peer.addEventListener('icegatheringstatechange', changed);
      changed();
    });
  }
  const sdp = peer.localDescription.sdp;
  if (!sdp.includes('a=candidate:')) throw Error('No direct network address found.');
  return btoa(sdp).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '');
}
export function readDescription(text, type) {
  if (!text || text.length > 64000) throw Error('Invalid pairing text.');
  return { type, sdp: atob(text.trim().replaceAll('-','+').replaceAll('_','/')) };
}
