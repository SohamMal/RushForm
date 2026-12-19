/**
 * Where the player's progress (career, championship, best laps) is kept. The browser's storage by default; on
 * CrazyGames their Data module, which follows a signed-in player to other devices. Settings stay in the browser.
 */
import type { KeyValueStorage } from '../sim/career/store';

/** Set once this browser's earlier saves have been copied, so a save deleted elsewhere is not brought back. */
export const COPIED_KEY = 'rushform.cloudCopied';

let cloud: KeyValueStorage | null = null;
const store = (): KeyValueStorage => cloud ?? localStorage;

export const progress: KeyValueStorage = {
  getItem: (key) => store().getItem(key),
  setItem: (key, value) => store().setItem(key, value),
  removeItem: (key) => store().removeItem(key),
};

/**
 * Keep progress in `next` from now on, copying over what this browser already has. Keys in one group belong
 * together (the two career slots): a group is copied only if `next` holds none of it. If `next` cannot be used
 * (the Data module switched off for the upload), the browser's storage stays.
 */
export function useCloudProgress(next: KeyValueStorage, groups: readonly (readonly string[])[], local: KeyValueStorage = localStorage): void {
  try {
    const empty = groups.filter((group) => group.every((key) => next.getItem(key) === null));
    if (!local.getItem(COPIED_KEY)) {
      for (const group of empty) for (const key of group) {
        const value = local.getItem(key);
        if (value !== null) next.setItem(key, value);
      }
      local.setItem(COPIED_KEY, '1');
    }
    cloud = next;
  } catch (e) {
    console.warn('Cloud saving unavailable:', e);
  }
}
