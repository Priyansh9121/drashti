import { describe, expect, it, vi } from 'vitest';
import { claimLiveVideo } from './live-video-claims';

/*
 * One video on the screens playing on a phone at a time (alpha.28, a28-phone-4k): Look closer drawn over LIVE plays
 * it, LIVE showing its still meanwhile, so the 4K file is fetched once.
 */

describe('the place playing the video on the screens on a phone (alpha.28, a28-phone-4k)', () => {
  it('is the one drawn last; the one before shows its still until it lets go, told each time', () => {
    const live = vi.fn();
    const closer = vi.fn();
    const a = claimLiveVideo(live);
    expect(a.plays()).toBe(true);
    const b = claimLiveVideo(closer);
    expect(b.plays()).toBe(true);
    expect(a.plays()).toBe(false);
    expect(live).toHaveBeenCalledTimes(1);
    b.release();
    expect(a.plays()).toBe(true);
    expect(live).toHaveBeenCalledTimes(2);
    // Let go twice: nothing more happens.
    b.release();
    expect(live).toHaveBeenCalledTimes(2);
    a.release();
    expect(a.plays()).toBe(false);
    expect(closer).not.toHaveBeenCalled();
  });

  it('lets one in the middle go without stopping the one playing', () => {
    const first = vi.fn();
    const second = vi.fn();
    const third = vi.fn();
    const a = claimLiveVideo(first);
    const b = claimLiveVideo(second);
    const c = claimLiveVideo(third);
    b.release();
    expect(c.plays()).toBe(true);
    expect(a.plays()).toBe(false);
    expect(third).not.toHaveBeenCalled();
    c.release();
    expect(a.plays()).toBe(true);
  });
});
