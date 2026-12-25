import { describe, expect, it } from 'vitest';
import { closeVerdict, frameOf, ghostFramesDrawn } from '../../e2e/helpers/opmo-ghost-guard';

/*
 * ui29-operator-motion-items' replay guard for a close's ghost (O66, the lead's ruling of 17 Dec 2026). A close is
 * timed from the frame it was called in (runsItsWholeClose), so its ghost is drawn only in the frames before that
 * frame plus its set length: in the frame the close ends, the ghost is gone before it is drawn. The guard counted the
 * runner's frames from the ghost's making through its making plus the set length, so on GA29i's Windows Black job
 * (153882085714, M1-07 Bold (white), frames about 62 ms apart) it counted that last frame too, judged a ghost drawn
 * once and failed it ("the ghost is drawn in more than one frame"), where it should have played it again.
 *
 * Times are in ms from the first frame each run recorded. Where the log has no madeAt (a judged run prints no
 * OPMO_REPLAY), it is one the old guard judged, as the log shows it did.
 */

const BOLD_CLOSE_MS = 90;

describe('the close replay guard (O66)', () => {
  it('Black, try 1: frames 0, +78.2, +140.7 with the press at +50.4: one frame drawn through the ghost, played again', () => {
    const frames = [0, 78.2, 140.7];
    const call = { startedAt: 50.4, durationMs: BOLD_CLOSE_MS };
    // Made after the press and no later than the next frame; at +50.7 or later the old guard counted two.
    for (const madeAt of [50.7, 60, 78.2]) {
      expect(ghostFramesDrawn({ madeAt }, call, frames)).toBe(1);
      expect(closeVerdict({ madeAt }, call, frames)).toBe('replay');
    }
  });

  it('Black, the retry again 1: frames 0, +62.4, +124.9 with the press at +7: one frame drawn, played again', () => {
    const frames = [0, 62.4, 124.9];
    const call = { startedAt: 7, durationMs: BOLD_CLOSE_MS };
    // Judged by the old guard (no second OPMO_REPLAY), so made at +34.9 or later.
    for (const madeAt of [34.9, 40, 62.4]) {
      expect(ghostFramesDrawn({ madeAt }, call, frames)).toBe(1);
      expect(closeVerdict({ madeAt }, call, frames)).toBe('replay');
    }
  });

  it('Black, the retry’s first close (replayed then too): frames 10.8 ms before the making, then +51.6 and +114.1', () => {
    const frames = [-10.8, 51.6, 114.1];
    const call = { startedAt: -13, durationMs: BOLD_CLOSE_MS };
    expect(ghostFramesDrawn({ madeAt: 0 }, call, frames)).toBe(1);
    expect(closeVerdict({ madeAt: 0 }, call, frames)).toBe('replay');
  });

  it('plain Windows, the pass (153882085972 again 1): frames 0, +62.4, +124.9 with the press 15.1 ms before: judged', () => {
    const frames = [0, 62.4, 124.9];
    // Called before the first frame recorded: its own moment is its frame.
    const call = { startedAt: -15.1, durationMs: BOLD_CLOSE_MS };
    expect(frameOf(call.startedAt, frames)).toBe(-15.1);
    for (const madeAt of [-15.1, -10, 0]) {
      expect(ghostFramesDrawn({ madeAt }, call, frames)).toBe(2);
      expect(closeVerdict({ madeAt }, call, frames)).toBe('judge');
    }
  });

  it('a runner at 60 frames a second: judged', () => {
    const frames = Array.from({ length: 13 }, (_, i) => Math.round(i * (1000 / 60) * 10) / 10);
    const call = { startedAt: 5, durationMs: BOLD_CLOSE_MS };
    expect(ghostFramesDrawn({ madeAt: 6 }, call, frames)).toBe(5);
    expect(closeVerdict({ madeAt: 6 }, call, frames)).toBe('judge');
  });

  it('counts from the frame the close was called in, not from the call: frames 50 ms apart, called at +20', () => {
    const frames = [0, 50, 100];
    const call = { startedAt: 20, durationMs: BOLD_CLOSE_MS };
    // The close ends at 0 + 90: the frame at 100 draws no ghost.
    expect(ghostFramesDrawn({ madeAt: 25 }, call, frames)).toBe(1);
    expect(closeVerdict({ madeAt: 25 }, call, frames)).toBe('replay');
  });

  it('a frame at the close’s very end draws no ghost: frames 45 ms apart', () => {
    const frames = [0, 45, 90, 135];
    const call = { startedAt: 10, durationMs: BOLD_CLOSE_MS };
    expect(ghostFramesDrawn({ madeAt: 20 }, call, frames)).toBe(1);
    expect(closeVerdict({ madeAt: 20 }, call, frames)).toBe('replay');
  });

  it('Off as the ghost runs needs one frame: none through it is played again, one is judged', () => {
    const call = { startedAt: -5, durationMs: BOLD_CLOSE_MS };
    // GA29i 153882085714's "no frame through the ghost": frames 39.1 and 23.4 ms before its making.
    expect(closeVerdict({ madeAt: 0 }, call, [-39.1, -23.4], 1)).toBe('replay');
    expect(closeVerdict({ madeAt: 0 }, call, [-23.4, 30], 1)).toBe('judge');
  });

  it('no ghost or no close: nothing to count, judged as it stands', () => {
    const frames = [0, 62.4, 124.9];
    expect(closeVerdict(undefined, { startedAt: 0, durationMs: BOLD_CLOSE_MS }, frames)).toBe('judge');
    expect(closeVerdict({ madeAt: 0 }, undefined, frames)).toBe('judge');
  });
});
