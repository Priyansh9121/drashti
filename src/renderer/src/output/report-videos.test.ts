import { describe, expect, it } from 'vitest';
import { reportedVideos } from './report-videos';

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
