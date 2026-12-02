import { describe, expect, it } from 'vitest';
import { slowVideoIn, type OutputReport } from './screens';

/*
 * s60-video4k3: a screen's page says a large background loses frames there. Main checks what the page says (a page is
 * never trusted): five keys, numbers and a media id of the library's own form, each bounded; anything else is none.
 */

const SLOW = { mediaId: 'media-1', width: 3840, height: 2160, fps: 59.7, shown: 0.597 };

describe('a page’s slow-video report as checked', () => {
  it('is kept as it is when it is a slow video', () => {
    expect(slowVideoIn(SLOW)).toEqual(SLOW);
    expect(slowVideoIn({ ...SLOW, width: 7680, height: 4320, fps: 24, shown: 0 })).toEqual({
      ...SLOW,
      width: 7680,
      height: 4320,
      fps: 24,
      shown: 0,
    });
    expect(slowVideoIn({ ...SLOW, mediaId: 'A_b-9'.repeat(25).slice(0, 128) })).not.toBe(null);
  });
  it('is none for a report without one: an older page’s, or one with nothing to say', () => {
    expect(slowVideoIn(undefined)).toBe(null);
    expect(slowVideoIn(null)).toBe(null);
    // An older page's report, as it was, still checks (Main reads its other fields as before).
    const older: OutputReport = { droppedFrames: 0, paintedRev: 3, warming: false, missingFonts: [] };
    expect(slowVideoIn((older as { slowVideo?: unknown }).slowVideo)).toBe(null);
  });
  it('is none with a key more or a key less: never words, a path or a name beside it', () => {
    expect(slowVideoIn({ ...SLOW, name: 'Sabha opening 4K' })).toBe(null);
    expect(slowVideoIn({ ...SLOW, path: '/Users/someone/Movies/a.mp4' })).toBe(null);
    expect(slowVideoIn({ ...SLOW, text: 'Click here' })).toBe(null);
    const { shown: _, ...fewer } = SLOW;
    expect(slowVideoIn(fewer)).toBe(null);
    expect(slowVideoIn({})).toBe(null);
  });
  it('is none for a media id not of the library’s form', () => {
    for (const mediaId of ['', '../../etc/passwd', 'a b', 'a/b', 'é', 'x'.repeat(129), 7, null])
      expect(slowVideoIn({ ...SLOW, mediaId }), String(mediaId)).toBe(null);
  });
  it('is none for sizes, frame rates or shares out of bounds or not numbers', () => {
    for (const width of [0, -3840, 3840.5, 16385, Number.NaN, Number.POSITIVE_INFINITY, '3840', true])
      expect(slowVideoIn({ ...SLOW, width }), `width ${String(width)}`).toBe(null);
    for (const height of [0, 16385, '2160', false]) expect(slowVideoIn({ ...SLOW, height })).toBe(null);
    for (const fps of [0, 0.5, 240.1, Number.NaN, Number.POSITIVE_INFINITY, '60'])
      expect(slowVideoIn({ ...SLOW, fps }), `fps ${String(fps)}`).toBe(null);
    for (const shown of [-0.01, 1.01, Number.NaN, Number.NEGATIVE_INFINITY, '0.5'])
      expect(slowVideoIn({ ...SLOW, shown }), `shown ${String(shown)}`).toBe(null);
  });
  it('is none for anything not a plain record', () => {
    for (const raw of ['media-1', 42, true, [SLOW], [], () => SLOW]) expect(slowVideoIn(raw)).toBe(null);
  });
});
