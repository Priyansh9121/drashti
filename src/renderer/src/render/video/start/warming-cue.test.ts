import { describe, expect, it } from 'vitest';
import type { CuedVideo, VideoCue } from '../../../../../shared/video-and-sound/video-cue';
import { cueSaidWhileWarming, keyedCovered, streamCueWord } from './warming-cue';

/*
 * audm (alpha.29, 16 Dec; the owner: "don't remove quality, no bugs"): with no hall screen the stream's page warms its
 * GPU up itself (design.md, X21) and draws the show only after (program/main.tsx), black meanwhile. A cue waited for
 * this page's first frame all that while, so a playlist's crossfade was held for the whole warm-up (8 s capped on a busy
 * Mac, over 20 s on GitHub's). While it warms up, the page says the cue ready at once: it shows none of it yet, and
 * joins the show where the engine's clock is once warm (render/video/playback.ts). A hall screen opened mid-show warms up the
 * same way and says it the same way (bh-cue-main F2, output/main.tsx; e2e: cue-hall-warming.spec.ts).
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

/*
 * bh-video (alpha.29; the same in alpha.27 and .28): Main waits for the stream's page for every cue, and only a Scene
 * says a cue's first frame. In the Camera layout with nothing full frame (a slide's words, Blackout, the Wallpaper) the
 * page drew no Scene and never said it, so the cue held for good. Drawing none of it, the page says it ready at once.
 * U4 (review-2's window on 332cf1fc74): drawing it again before a Go, it takes that ready back, so Go waits for its own
 * first frame instead of cutting the stream in late by its priming time.
 */
describe('streamCueWord', () => {
  const waiting = cue();

  it('says a waiting cue ready at once while the page draws none of it, once', () => {
    const now = streamCueWord(null, waiting, true);
    expect(now).toEqual({ early: { cueId: 'cue-1', withdrawn: false }, say: true });
    expect(streamCueWord(now.early, waiting, true)).toEqual({ early: now.early, say: null });
  });

  it('takes that ready back once the page draws the cue, once', () => {
    const now = streamCueWord({ cueId: 'cue-1', withdrawn: false }, waiting, false);
    expect(now).toEqual({ early: { cueId: 'cue-1', withdrawn: true }, say: 'withdrawn' });
    expect(streamCueWord(now.early, waiting, false)).toEqual({ early: now.early, say: null });
  });

  it('says it ready again should the page stop drawing it, its own first frame not come', () => {
    expect(streamCueWord({ cueId: 'cue-1', withdrawn: true }, waiting, true)).toEqual({
      early: { cueId: 'cue-1', withdrawn: false },
      say: true,
    });
  });

  it('a page drawing the cue from the start says nothing here: its own first frame says it, as before', () => {
    expect(streamCueWord(null, waiting, false)).toEqual({ early: null, say: null });
  });

  it('forgets a cue gone (Go given), replaced or failed, and never says a failed cue ready', () => {
    const said = { cueId: 'cue-1', withdrawn: false };
    expect(streamCueWord(said, null, false)).toEqual({ early: null, say: null });
    expect(streamCueWord(said, cue({ id: 'cue-2' }), false)).toEqual({ early: null, say: null });
    expect(streamCueWord(said, cue({ error: 'Failed' }), true)).toEqual({ early: null, say: null });
    expect(streamCueWord(said, cue({ id: 'cue-2' }), true)).toEqual({
      early: { cueId: 'cue-2', withdrawn: false },
      say: true,
    });
  });
});

describe('keyedCovered (K27)', () => {
  it('a key and fill group’s screen under Blackout or the Wallpaper draws none of a cue', () => {
    expect(keyedCovered('keyfill', { blackout: true, wallpaper: false })).toBe(true);
    expect(keyedCovered('keyfill', { blackout: false, wallpaper: true })).toBe(true);
    expect(keyedCovered('keyfill', { blackout: true, wallpaper: true })).toBe(true);
  });

  it('fail-safe: no cover, or any other role, says a cue with its own first frame, as before', () => {
    expect(keyedCovered('keyfill', { blackout: false, wallpaper: false })).toBe(false);
    for (const role of ['audience', 'stage', 'stream', 'other', null, undefined] as const)
      expect(keyedCovered(role, { blackout: true, wallpaper: true }), String(role)).toBe(false);
    expect(keyedCovered('keyfill', null)).toBe(false);
    expect(keyedCovered('keyfill', undefined)).toBe(false);
  });
});
