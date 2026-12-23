import { describe, expect, it } from 'vitest';
import { portalDevice, readDevice, sdkReady } from '../src/platform/sdkReady';

const sdk = (type?: string) => ({ init: async () => {}, user: { systemInfo: { device: { type } } } });

describe('the portal says what the device is', () => {
  it('passes on the three answers CrazyGames gives', () => {
    for (const t of ['desktop', 'tablet', 'mobile']) expect(readDevice(sdk(t))).toBe(t);
  });
  it('leaves it to the browser when there is no answer', () => {
    expect(readDevice(undefined)).toBeNull();
    expect(readDevice({ init: async () => {} })).toBeNull();
    expect(readDevice(sdk('fridge'))).toBeNull();
    expect(readDevice({ init: async () => {}, get user(): never { throw new Error('not started'); } })).toBeNull();
  });
  it('does nothing in the other builds', () => {
    expect(sdkReady).toBeNull();
    expect(portalDevice).toBeNull();
  });
});
