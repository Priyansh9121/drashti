import { describe, expect, it } from 'vitest';
import type { DeviceInfo } from '../../../shared/phones/network';
import { NOT_USED_MS, notUsed, notUsedDevices } from './not-used';

/* NET-1 question 2, option A (alpha.27): which paired devices count as not used for 8 weeks. */

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-03T00:00:00.000Z');
const at = (msBefore: number) => new Date(NOW - msBefore).toISOString();

function device(over: Partial<DeviceInfo> = {}): DeviceInfo {
  return {
    id: 'placeholder-device',
    name: 'Placeholder phone',
    kind: 'remote',
    pairedAt: at(400 * DAY),
    lastSeenAt: at(1 * DAY),
    connected: false,
    ...over,
  };
}

describe('a device not used for 8 weeks (NET-1 question 2, option A)', () => {
  it('is 8 weeks', () => {
    expect(NOT_USED_MS).toBe(56 * DAY);
  });

  it('counts one last seen 8 weeks ago or more, and not one seen since', () => {
    expect(notUsed(device({ lastSeenAt: at(56 * DAY) }), NOW), 'seen exactly 8 weeks ago').toBe(true);
    expect(notUsed(device({ lastSeenAt: at(200 * DAY) }), NOW), 'seen 200 days ago').toBe(true);
    expect(notUsed(device({ lastSeenAt: at(56 * DAY - 1) }), NOW), 'seen just under 8 weeks ago').toBe(false);
    expect(notUsed(device({ lastSeenAt: at(1 * DAY) }), NOW), 'seen yesterday').toBe(false);
  });

  it('goes by when it was paired when it was never seen', () => {
    expect(notUsed(device({ lastSeenAt: null, pairedAt: at(60 * DAY) }), NOW), 'paired 60 days ago').toBe(
      true,
    );
    expect(notUsed(device({ lastSeenAt: null, pairedAt: at(3 * DAY) }), NOW), 'paired 3 days ago').toBe(
      false,
    );
  });

  it('never counts a connected device, whatever its stored time', () => {
    expect(notUsed(device({ connected: true, lastSeenAt: at(90 * DAY) }), NOW)).toBe(false);
    expect(notUsed(device({ connected: true, lastSeenAt: null, pairedAt: at(90 * DAY) }), NOW)).toBe(false);
  });

  it('never counts a time after now (the clock put back) or one that cannot be read', () => {
    expect(notUsed(device({ lastSeenAt: at(-1 * DAY) }), NOW), 'seen tomorrow').toBe(false);
    expect(notUsed(device({ lastSeenAt: null, pairedAt: at(-90 * DAY) }), NOW), 'paired in 90 days').toBe(
      false,
    );
    expect(notUsed(device({ lastSeenAt: 'not a time' }), NOW), 'an unreadable time').toBe(false);
    // A later last-seen time is the one that counts: a device seen yesterday is in use, however long ago it paired.
    expect(notUsed(device({ lastSeenAt: at(1 * DAY), pairedAt: at(400 * DAY) }), NOW)).toBe(false);
  });

  it('never counts a chat phone (they go by themselves each day)', () => {
    expect(notUsed(device({ kind: 'chat', lastSeenAt: at(90 * DAY) }), NOW)).toBe(false);
  });

  it('lists those not used, in the order given, Stage devices too', () => {
    const list = [
      device({ id: 'a', lastSeenAt: at(70 * DAY) }),
      device({ id: 'b', lastSeenAt: at(2 * DAY) }),
      device({ id: 'c', kind: 'stage', lastSeenAt: null, pairedAt: at(100 * DAY) }),
      device({ id: 'd', connected: true, lastSeenAt: at(100 * DAY) }),
    ];
    expect(notUsedDevices(list, NOW).map((d) => d.id)).toEqual(['a', 'c']);
  });
});
