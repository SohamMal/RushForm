export function gatherDescription(peer: RTCPeerConnection, description: RTCSessionDescriptionInit): Promise<string>;
export function readDescription(text: string, type: 'offer' | 'answer'): RTCSessionDescriptionInit;
