import type { DeviceInfo } from '../../../shared/phones/network';

/*
 * A paired phone or tablet not used for 8 weeks (NET-1 question 2, the owner's option A, alpha.27): the Phones panel
 * marks it, and one button removes all such devices after asking. Nothing is ever removed by itself. Pure, so it is
 * tested apart (not-used.test.ts).
 */

/** How long a device goes unseen before it counts as not used: 8 weeks. */
export const NOT_USED_MS = 8 * 7 * 24 * 60 * 60 * 1000;

/**
 * Whether a paired device has not been used for 8 weeks at `now`: it is not connected, and the last time it asked
 * for anything (or, never seen, the time it was paired) is 8 weeks or more before `now`. A connected device is in
 * use, whatever its stored time says (a stage tablet left connected keeps its connect time). A time after `now` (the
 * computer's clock put back) or one that cannot be read never counts, so a wrong clock marks nothing. Chat phones go
 * by themselves each day, so they never count.
 */
export function notUsed(
  device: Pick<DeviceInfo, 'kind' | 'connected' | 'lastSeenAt' | 'pairedAt'>,
  now: number,
): boolean {
  if (device.connected || device.kind === 'chat') return false;
  // A time after `now`, or one that cannot be read (NaN), compares false: it never counts.
  return now - Date.parse(device.lastSeenAt ?? device.pairedAt) >= NOT_USED_MS;
}

/** The devices not used for 8 weeks at `now`, in the order given. */
export function notUsedDevices<T extends Pick<DeviceInfo, 'kind' | 'connected' | 'lastSeenAt' | 'pairedAt'>>(
  devices: readonly T[],
  now: number,
): T[] {
  return devices.filter((d) => notUsed(d, now));
}
