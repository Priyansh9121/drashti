import { describe, expect, it } from 'vitest';
import { initialEngineState, type EngineState } from '../../../shared/engine/state';
import { PLAIN_VIDEO_EDIT, type VideoEditSnapshot } from '../../../shared/video-and-sound/video-edit';
import { prepareVideoEdits } from './video-edit-ready';

const pending: VideoEditSnapshot = {
  mediaId: 'video',
  revision: 1,
  recipe: { ...PLAIN_VIDEO_EDIT, speed: 2 },
  state: 'preparing',
  readyMediaId: null,
  message: null,
};
function showing(at: number): EngineState {
  const state = initialEngineState();
  return {
    ...state,
    layers: {
      ...state.layers,
      background: { kind: 'media', mediaId: 'video', media: 'video', fit: 'fit', loop: false, startedAt: at },
    },
  };
}

describe('video edit preparation at a show change', () => {
  it('plays the original, with its trim, until the desired revision is ready (alpha.33: no press is refused)', () => {
    const next = showing(1000);
    const bg = next.layers.background;
    if (bg?.kind !== 'media') throw new Error('No video is up.');
    next.layers.background = { ...bg, clip: { startMs: 2000, endMs: 7000 } };
    const { state, message } = prepareVideoEdits(initialEngineState(), next, () => pending);
    expect(message).toBeUndefined();
    expect(state?.layers.background).toMatchObject({
      mediaId: 'video',
      startedAt: 1000,
      clip: { startMs: 2000, endMs: 7000 },
    });
  });
  it('keeps an existing showing through Save and ordinary state changes', () => {
    const before = showing(1000);
    const after = { ...before, revision: 10 };
    expect(prepareVideoEdits(before, after, () => pending)).toEqual({ state: after });
  });
  it('restores the file of the saved showing rather than the library’s newer desired recipe', () => {
    const restored = showing(1000);
    expect(prepareVideoEdits(initialEngineState(), restored, () => pending, true)).toEqual({
      state: restored,
    });
  });
});
