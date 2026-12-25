import { expect, it } from 'vitest';
import type { StepTiming } from '../../../../shared/decks/deck-show';
import { playbackAtMs, playbackPosition } from '../../../../shared/video-and-sound/media';
import { chooseAhead, firstClipStart, playingFrom, stepPhase } from './DeckStep';
import { caughtUpMs } from '../video/playback';

const directJump: StepTiming = {
  index: 0,
  shownAt: 1000,
  clipAt: 600,
  endsAt: 2100,
  still: false,
  drashti: null,
  step: { clipId: 'placeholder-clip', clipMs: 1500, transitionMs: 400, lastId: 'placeholder-last' },
};

it('keeps the first clip pending if the jump’s first frame has not decoded by the original end', () => {
  const loading = { hold: false, clipFailed: false, firstFrameDeadline: 4000 };
  expect(stepPhase(directJump, 2200, loading)).toBe('clip');
  expect(stepPhase(directJump, 4000, loading)).toBe('held');
  expect(stepPhase({ ...directJump, endsAt: 5000 }, 4000, loading)).toBe('held');
  expect(stepPhase(directJump, 2200, { ...loading, clipFailed: true })).toBe('held');
});

it('takes the clip loaded ahead waiting where the step starts it, else any of that file (C3, Session 58)', () => {
  const next = { url: 'media://placeholder-clip', fromMs: 0 };
  const pointed = { url: 'media://placeholder-clip', fromMs: 400 };
  const other = { url: 'media://another-clip', fromMs: 400 };
  expect(chooseAhead([next, pointed, other], 'media://placeholder-clip', 400)).toBe(pointed);
  expect(chooseAhead([next, pointed, other], 'media://placeholder-clip', 0)).toBe(next);
  // Only one there, at another frame: taken, and sought to the step's (FirstClip's cold path).
  expect(chooseAhead([next], 'media://placeholder-clip', 400)).toBe(next);
  expect(chooseAhead([other], 'media://placeholder-clip', 400)).toBeUndefined();
});

it('starts a slide’s first clip where its frame is: cold, it waits for it; loaded ahead there, at once, its clock from its step’s mounting, catching up for however late that was (C3, Session 58; macp9, 9 Dec 2026)', () => {
  const at = { deadline: 4000, shownAt: 1000, fromMs: 400 };
  // Cold: sought paused to the frame past the deck's own transition, from the slide's showing.
  expect(firstClipStart({ ...at, warmed: false, mountedAt: 1020 })).toEqual({
    seek: { at: 1000, toMs: 400, paused: true },
  });
  // Loaded ahead at that frame, the slide's step up at its showing: from that frame at once, nothing to catch up.
  expect(firstClipStart({ ...at, warmed: true, mountedAt: 1000 })).toEqual({ seek: { at: 1000, toMs: 400 } });
  // Up 30 ms late (a moment): from that frame at once all the same, its clock from then, catching up the 30 ms a tenth
  // faster at most. Before macp9 (9 Dec 2026) this was {}, by the engine's time from the showing, which playback could
  // find past its 0.05 s and seek (the test below).
  expect(firstClipStart({ ...at, warmed: true, mountedAt: 1030 })).toEqual({
    seek: { at: 1030, toMs: 400 },
    catchUp: { at: 1030, lateMs: 30, maxRate: 1.1 },
  });
  // 120 ms late: from that frame at once, catching up a tenth faster at most.
  expect(firstClipStart({ ...at, warmed: true, mountedAt: 1120 })).toEqual({
    seek: { at: 1120, toMs: 400 },
    catchUp: { at: 1120, lateMs: 120, maxRate: 1.1 },
  });
  // A screen joining a slide already up: by the engine's time, as before.
  expect(firstClipStart({ ...at, deadline: null, warmed: true, mountedAt: 3000 })).toEqual({});
  expect(firstClipStart({ ...at, deadline: null, warmed: false, mountedAt: 3000 })).toEqual({});
});

it('a slide’s first clip loaded ahead at its frame is found there by its playback however late its step mounts, never sought away from it (deck-show Q57-26, macp9, 9 Dec 2026)', () => {
  // playback.ts onMetadata, as the step's FirstClip starts it: a file more than 0.05 s from where its clock says is
  // sought, and its first frame waits for the seek ('seeked'), the slide going away held meanwhile. It reads the
  // engine's time after firstClipStart read it (mountedAt): the set-up between, up to 20 ms here on a slow computer,
  // must not carry the clip's clock past that (deck-show:1213 on CI's Mac, run 48226957565: one frame 'loading').
  // Where its clock has it, as playback.ts's clock() and expected() work it out (a late start's catch-up included).
  const shownAt = 1000;
  const fromMs = 400;
  const clipAt = shownAt - fromMs;
  for (const lateMs of [0, 1, 10, 30, 45, 49, 50, 51, 120]) {
    for (const setUpMs of [0, 1, 5, 10, 20]) {
      const mountedAt = shownAt + lateMs;
      const { seek, catchUp } = firstClipStart({ deadline: 4000, warmed: true, shownAt, mountedAt, fromMs });
      const now = mountedAt + setUpMs;
      const gained = catchUp && !seek?.paused ? caughtUpMs(catchUp, now) : 0;
      const clock = {
        startedAt: clipAt - gained,
        loop: false,
        ...(seek ? { seek: gained > 0 ? { ...seek, at: seek.at - gained } : seek } : {}),
      };
      const at = playbackPosition(clock, 10, now);
      expect(
        Math.abs(at - fromMs / 1000),
        `${String(lateMs)} ms late, ${String(setUpMs)} ms of set-up`,
      ).toBeLessThanOrEqual(0.05);
    }
  }
});

it('a slide’s first clip loaded ahead, its step mounted before the slide’s showing (a node’s clock a moment behind the engine’s): held at its frame until the showing, then on the engine’s time, never ahead (review11 §42; a28-into-a item 11)', () => {
  const shownAt = 1000;
  const fromMs = 400;
  for (const earlyMs of [1, 5, 10, 30]) {
    const mountedAt = shownAt - earlyMs;
    const start = firstClipStart({ deadline: 4000, warmed: true, shownAt, mountedAt, fromMs });
    // From its frame at the showing, nothing to catch up: before, its clock ran from the mounting, earlyMs ahead.
    expect(start, `${String(earlyMs)} ms early`).toEqual({ seek: { at: shownAt, toMs: fromMs } });
    const clock = { startedAt: shownAt - fromMs, loop: false, ...(start.seek ? { seek: start.seek } : {}) };
    for (const now of [mountedAt, shownAt, shownAt + 100]) {
      expect(playbackAtMs(clock, 10_000, now), `${String(earlyMs)} ms early, at ${String(now)}`).toBe(
        fromMs + Math.max(0, now - shownAt),
      );
    }
  }
});

it('plays a cold first clip from its frame by a clock started as it plays, never as its frame came (C3T-2)', () => {
  // The frame came in 120 ms after the slide's showing; the next frame played it, 137 ms after.
  expect(playingFrom(1000, 400, 1120)).toEqual({
    seek: { at: 1120, toMs: 400 },
    catchUp: { at: 1120, lateMs: 120, maxRate: 1.1 },
  });
  expect(playingFrom(1000, 400, 1137)).toEqual({
    seek: { at: 1137, toMs: 400 },
    catchUp: { at: 1137, lateMs: 137, maxRate: 1.1 },
  });
  // On time: nothing to make up.
  expect(playingFrom(1000, 0, 1000)).toEqual({ seek: { at: 1000, toMs: 0 } });
});
