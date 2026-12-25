import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FRAME_60, PLAYBACK_CHECK_MS, pastEndBound } from '../../e2e/playlists/markers-vm';

/*
 * markers.spec.ts :279, a file played once stopping at its end point (O68, the lead's ruling of 17 Dec 2026, class 2,
 * on the owner's list). The stop is a timer on the page's own thread (render/video/playback.ts armHold, aimed HOLD_EARLY
 * before the end point), with check() every CHECK_MS as its backstop; the video's frames are decoded and presented
 * off that thread. On CI's virtual Mac (GA29k 154031163914, Mac 3/5) the timer came at least 63 ms late: the first
 * screen showed the frame at 2.2 s (two frames past the end point's frame) before it was held at 2.150804 s. There
 * alone, "never plays past it" allows the backstop's own promise: a check period and two frames. Everywhere else, and
 * "held at the end point" everywhere, as before.
 */

const END = 2.137;

describe('the end point played once (O68)', () => {
  it('is checked against playback.ts’s own backstop period', () => {
    const source = readFileSync(join(process.cwd(), 'src/renderer/src/render/video/playback.ts'), 'utf8');
    expect(/^const CHECK_MS = (\d+);$/mu.exec(source)?.[1]).toBe(String(PLAYBACK_CHECK_MS));
  });

  it('GA29k’s first screen, furthest 2.2 s: past the strict bound, within the virtual Mac’s', () => {
    expect(2.2).toBeGreaterThan(pastEndBound(END, false));
    expect(2.2).toBeLessThanOrEqual(pastEndBound(END, true));
  });

  it('strict, as before: two frames at 60 Hz past the end point', () => {
    expect(pastEndBound(END, false)).toBeCloseTo(END + 2 * FRAME_60, 12);
    // The retry's second screen, 2.167 s (the end point's next frame): within it.
    expect(2.167).toBeLessThanOrEqual(pastEndBound(END, false));
  });

  it('on the virtual Mac: a check period and two frames, never more', () => {
    expect(pastEndBound(END, true)).toBeCloseTo(END + PLAYBACK_CHECK_MS / 1000 + 2 * FRAME_60, 12);
    expect(2.45).toBeGreaterThan(pastEndBound(END, true));
    // alpha.23's Mac (a23-review-phonelows.md §3): 2.42 s against its 2.17 s.
    expect(2.42).toBeLessThanOrEqual(pastEndBound(END, true));
  });
});
