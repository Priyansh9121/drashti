import { describe, expect, it } from 'vitest';
import type { CuedVideo, VideoCue } from '../../../shared/video-cue';
import { cueSaidWhileWarming } from './warming-cue';

/*
 * audm (alpha.29, 16 Dec; the owner: "don't remove quality, no bugs"): with no hall screen the stream's page warms its
 * GPU up itself (design.md, X21) and draws the show only after (program/main.tsx), black meanwhile. A cue waited for
 * this page's first frame all that while, so a playlist's crossfade was held for the whole warm-up (8 s capped on a busy
 * Mac, over 20 s on GitHub's). While it warms up, the page says the cue ready at once: it shows none of it yet, and
 * joins the show where the engine's clock is once warm (render/playback.ts). A hall screen opened mid-show warms up the
 * same way and says it the same way (bh-cue-main F2, output/main.tsx; e2e: ui29-cue-hall-warming.spec.ts).
 */

const background = {
  kind: 'media',
  media: 'video',
  mediaId: 'clip',
  startedAt: 0,
  loop: false,
} as unknown as CuedVideo;

const cue = (over: Partial<VideoCue> = {}): VideoCue => ({
  id: 'cue-1',
  label: 'Clip',
  background,
  playlist: null,
  required: ['picture:6', 'sound:5'],
  ready: [],
  ...over,
});

describe('cueSaidWhileWarming', () => {
  it('says a waiting cue ready while the page draws its warm-up, not the show', () => {
    expect(cueSaidWhileWarming(cue(), true)).toBe('cue-1');
    expect(
      cueSaidWhileWarming(cue({ id: 'cue-2', automatic: { from: 'a', at: 5, durationMs: 2000 } }), true),
    ).toBe('cue-2');
  });

  it('says nothing once the page draws the show: its own first frame says it, as before', () => {
    expect(cueSaidWhileWarming(cue(), false)).toBeNull();
  });

  it('says nothing for a cue that failed, or with none waiting', () => {
    expect(
      cueSaidWhileWarming(cue({ error: 'The cued video could not load its first frame.' }), true),
    ).toBeNull();
    expect(cueSaidWhileWarming(null, true)).toBeNull();
    expect(cueSaidWhileWarming(undefined, true)).toBeNull();
  });
});
