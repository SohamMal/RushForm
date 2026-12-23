/**
 * CrazyGames portal hooks. Active only in the `vite build --mode crazygames` build; everywhere else
 * every call is a no-op. The SDK script tag is added to index.html by vite.config.ts.
 * Docs: https://docs.crazygames.com/sdk/intro/
 */
import { useCloudProgress } from './progress';
import { sdkReady } from './sdkReady';
import type { KeyValueStorage } from '../sim/career/store';

export const CRAZYGAMES = import.meta.env.MODE === 'crazygames';

interface Settings { muteAudio?: boolean }
interface Sdk {
  /** Saves that follow a signed-in player. Needs "Progress Save: Data Module" ticked when uploading. */
  data?: KeyValueStorage;
  game: {
    settings?: Settings;
    addSettingsChangeListener?(listener: (s: Settings) => void): void;
    loadingStart(): void;
    loadingStop(): void;
    gameplayStart(): void;
    gameplayStop(): void;
  };
}

let sdk: Sdk | null = null;
let playing = false;

/** The SDK throws on domains it does not know; the game must run regardless. */
function call(fn: (s: Sdk) => void): void {
  if (!sdk) return;
  try { fn(sdk); } catch (e) { console.warn('CrazyGames SDK:', e); }
}

/** Start the SDK. Never blocks the game for more than a few seconds. */
export async function initPlatform(onMute: (muted: boolean) => void, progressKeys: readonly (readonly string[])[] = []): Promise<void> {
  if (!CRAZYGAMES) return;
  const found = (window as unknown as { CrazyGames?: { SDK?: Sdk } }).CrazyGames?.SDK;
  if (!found || !sdkReady) return; // script blocked or offline
  const ready = sdkReady.then(() => {
    sdk = found;
    call((s) => {
      s.game.loadingStart();
      onMute(!!s.game.settings?.muteAudio);
      s.game.addSettingsChangeListener?.((next) => onMute(!!next.muteAudio));
    });
  }).catch((e: unknown) => console.warn('CrazyGames SDK unavailable:', e));
  await Promise.race([ready, new Promise<void>((resolve) => setTimeout(resolve, 3000))]);
  // Decided once, here: a toolkit that answers late must not switch saves under a game that has already read them.
  const data = (sdk as Sdk | null)?.data;
  if (data) useCloudProgress(data, progressKeys);
}

export const platformLoaded = (): void => call((s) => s.game.loadingStop());

/** Report driving / not driving. Safe to call every frame: only changes are sent. */
export function setPlaying(next: boolean): void {
  if (!sdk || next === playing) return;
  playing = next;
  call((s) => (next ? s.game.gameplayStart() : s.game.gameplayStop()));
}
