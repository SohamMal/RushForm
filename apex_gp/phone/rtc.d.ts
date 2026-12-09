export const RTC_CONFIG: RTCConfiguration;
export function randomCode(): string;
export interface SignalMessage {
  type: 'OFFER' | 'ANSWER' | 'CANDIDATE';
  src?: string;
  dst?: string;
  payload?: Record<string, unknown>;
}
export interface SignalSocket {
  send(type: 'OFFER' | 'ANSWER' | 'CANDIDATE', dst: string, payload: unknown): void;
  close(): void;
}
export function openSignalSocket(
  id: string,
  handlers: {
    onOpen?: () => void;
    onMessage?: (msg: SignalMessage) => void;
    onError?: (reason: string) => void;
    onClose?: () => void;
  },
): SignalSocket;
export function gatherDescription(peer: RTCPeerConnection, description: RTCSessionDescriptionInit): Promise<string>;
export function readDescription(text: string, type: 'offer' | 'answer'): RTCSessionDescriptionInit;
