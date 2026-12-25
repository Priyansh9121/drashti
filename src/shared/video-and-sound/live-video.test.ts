import { describe, expect, it } from 'vitest';
import { type BackgroundLayer, type EngineState, initialEngineState } from '../engine/state';
import { liveVideoOf } from './live-video';

/*
 * The video a phone or tablet may play from its own file (alpha.28, a28-phone-4k): the one on the screens, and nothing
 * else. Made-up ids only.
 */

const withBackground = (background: BackgroundLayer | null): EngineState => {
  const state = initialEngineState();
  return { ...state, layers: { ...state.layers, background } };
};

const video = (mediaId: string): Extract<BackgroundLayer, { kind: 'media' }> => ({
  kind: 'media',
  mediaId,
  media: 'video',
  fit: 'fit',
  loop: false,
  startedAt: 1_000,
});

describe('the video on the screens a phone plays from its own file (alpha.28, a28-phone-4k)', () => {
  it('is the background’s video while it is up, paused or moved on the time bar alike', () => {
    expect(liveVideoOf(withBackground(video('m-video-4k')))).toBe('m-video-4k');
    const paused: BackgroundLayer = {
      ...video('m-video-4k'),
      seek: { at: 2_000, toMs: 5_000, paused: true },
    };
    expect(liveVideoOf(withBackground(paused))).toBe('m-video-4k');
  });

  it('is none while Black-out or the Wallpaper hides it (the owner, 11 Dec, Q2): nothing is sent then', () => {
    expect(liveVideoOf({ ...withBackground(video('m-video-4k')), blackout: true })).toBeNull();
    expect(liveVideoOf({ ...withBackground(video('m-video-4k')), wallpaper: true })).toBeNull();
  });

  it('is none for a picture, a colour, a video input, nothing up, or no state yet', () => {
    expect(liveVideoOf(withBackground({ ...video('m-picture'), media: 'image' }))).toBeNull();
    expect(liveVideoOf(withBackground({ kind: 'color', color: '#000000' }))).toBeNull();
    expect(
      liveVideoOf(
        withBackground({
          kind: 'input',
          inputId: 'i-1',
          name: 'Input 1',
          device: 'Placeholder camera',
          fit: 'fit',
          startedAt: 1_000,
        }),
      ),
    ).toBeNull();
    expect(liveVideoOf(withBackground(null))).toBeNull();
    expect(liveVideoOf(null)).toBeNull();
    expect(liveVideoOf(undefined)).toBeNull();
  });
});
