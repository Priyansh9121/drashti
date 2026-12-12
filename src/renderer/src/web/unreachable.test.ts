import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from './device';

/*
 * The owner, 11 Dec 2026: "phone connection isnt easy. says unreachable. we on same wifi". When the page cannot reach
 * Drashti at all, it says what to do: be on the computer's network (its hotspot too), and scan its code again, since a
 * computer that moved to another network is at a new address.
 */
describe('a phone that cannot reach Drashti is told what to do', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says to join the computer’s Wi-Fi and scan its new code', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Load failed')));
    const answer = await api('/api/v1/me', { token: 'placeholder-token' });
    expect(answer).toEqual({
      ok: false,
      status: 0,
      message: 'Drashti cannot be reached. Join the same Wi-Fi as the computer, then scan its new code.',
    });
  });
});
