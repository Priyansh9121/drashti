import { describe, expect, it } from 'vitest';
import { DECK_CLIP_SELECTOR, deckClipWaiting, reportedDeckClips, reportedVideos } from './report-videos';

/* The videos an output's page names in its report (a-heartlog, measuring only): read, never changed. */

function element(
  readyState: number,
  paused: boolean,
  currentTime: number,
  decoded?: number,
): HTMLVideoElement {
  return {
    readyState,
    paused,
    currentTime,
    ...(decoded === undefined ? {} : { webkitDecodedFrameCount: decoded }),
  } as unknown as HTMLVideoElement;
}

describe('an output page’s videos in its report (a-heartlog)', () => {
  it('each one’s ready state, whether it plays, where it is to a tenth of a second, and the frames it has decoded', () => {
    expect(reportedVideos([element(1, true, 0, 0), element(4, false, 12.345, 370)])).toEqual([
      { readyState: 1, paused: true, at: 0, decoded: 0 },
      { readyState: 4, paused: false, at: 12.3, decoded: 370 },
    ]);
  });

  it('no videos: none; a count the page cannot read: 0; a place not known: 0 s', () => {
    expect(reportedVideos([])).toEqual([]);
    expect(reportedVideos([element(0, true, Number.NaN)])).toEqual([
      { readyState: 0, paused: true, at: 0, decoded: 0 },
    ]);
  });

  it('at most 4, in the page’s order', () => {
    const many = Array.from({ length: 6 }, (_, i) => element(4, false, i, i));
    expect(reportedVideos(many).map((v) => v.decoded)).toEqual([0, 1, 2, 3]);
  });
});

/** A deck step's clip element as DeckStep marks it (data-deck-video="clip", data-media-id). */
function deckClip(mediaId: string | undefined, readyState: number): HTMLVideoElement {
  return {
    readyState,
    dataset: mediaId === undefined ? { deckVideo: 'clip' } : { deckVideo: 'clip', mediaId },
  } as unknown as HTMLVideoElement;
}

describe('an output page’s deck clips in its report (alpha.28, the owner’s “Measure, then show”)', () => {
  it('the selector is the step’s playing clip only: not the next click’s clip waiting, its hold, or one loaded ahead', () => {
    expect(DECK_CLIP_SELECTOR).toBe('video[data-deck-video="clip"][data-media-id]');
  });

  it('each one’s file and ready state, in the page’s order, at most 2; one with no file named is left out', () => {
    expect(reportedDeckClips([deckClip('deck-clip-0', 4), deckClip('deck-clip-1', 1)])).toEqual([
      { mediaId: 'deck-clip-0', readyState: 4 },
      { mediaId: 'deck-clip-1', readyState: 1 },
    ]);
    expect(reportedDeckClips([deckClip(undefined, 1), deckClip('deck-clip-1', 0)])).toEqual([
      { mediaId: 'deck-clip-1', readyState: 0 },
    ]);
    expect(
      reportedDeckClips([deckClip('a', 1), deckClip('b', 1), deckClip('c', 1)]).map((c) => c.mediaId),
    ).toEqual(['a', 'b']);
    expect(reportedDeckClips([])).toEqual([]);
  });

  it('a clip with no first frame yet is waited on (the page then reports again as its first frame comes)', () => {
    expect(deckClipWaiting([{ mediaId: 'a', readyState: 1 }])).toBe(true);
    expect(
      deckClipWaiting([
        { mediaId: 'a', readyState: 2 },
        { mediaId: 'b', readyState: 4 },
      ]),
    ).toBe(false);
    expect(deckClipWaiting([])).toBe(false);
  });
});
