/**
 * The CrazyGames SDK, started before anything asks what kind of device this is. In every other build
 * there is no SDK: `sdkReady` is null and `portalDevice` gives null.
 */
export type PortalDevice = 'desktop' | 'tablet' | 'mobile';

interface PortalSdk { init(): Promise<void>; user?: { systemInfo?: { device?: { type?: string } } } }

const found = import.meta.env.MODE === 'crazygames' && typeof window !== 'undefined'
  ? (window as unknown as { CrazyGames?: { SDK?: PortalSdk } }).CrazyGames?.SDK : undefined;

/** Settles once, when the SDK has started; rejects when it cannot. Null without an SDK (blocked, offline, other builds). */
export const sdkReady: Promise<void> | null = found ? Promise.resolve().then(() => found.init()) : null;

/** The portal's word for the device; null when it does not say, and the browser decides. */
export function readDevice(sdk: PortalSdk | undefined): PortalDevice | null {
  try {
    const type = sdk?.user?.systemInfo?.device?.type;
    return type === 'desktop' || type === 'tablet' || type === 'mobile' ? type : null;
  } catch { return null; }
}

// The layout is chosen while the modules load, so the answer has to be here first. Never waits more than 3 seconds.
if (import.meta.env.MODE === 'crazygames' && sdkReady) {
  await Promise.race([sdkReady.catch(() => {}), new Promise<void>((resolve) => setTimeout(resolve, 3000))]);
}

export const portalDevice: PortalDevice | null = readDevice(found);
