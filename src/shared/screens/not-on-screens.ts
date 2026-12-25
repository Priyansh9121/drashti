import { stepTiming } from '../decks/deck-show';
import { playingNow } from '../engine/playing';
import type { EngineState } from '../engine/state';

/*
 * A video still up that one of this computer's screens could not play (alpha.23, a22-halldrop): a video on the slide or
 * in the picture-in-picture box that was not playing when the screen said so (paused, waiting for its click, or held at
 * its end), which Main has nothing to take off for (main/media/playing/cannot-play.ts heardOutcome), or one on the slide that it
 * paused there. Until then Main said nothing and logged nothing for the first, while LIVE showed the video and the
 * screen did not. Now the operator is told, the log has it, and LIVE says under its picture which screens could not
 * play it, or are still loading it (Q60-51), until each draws it after all, or the showing goes (main's HallWords). What
 * the screens show is not changed.
 */

/** A showing still up that a screen could not play: its file, when it went up, and what LIVE says of it. */
export interface NotOnScreen {
  mediaId: string;
  startedAt: number;
  /** LIVE's lines under its picture for it (notOnScreenLine, notOnScreenYetLine). */
  lines: string[];
  /** LIVE's line while screens wait for its first frame (the owner's QA23-HALLDROP-1 (a): startingLine). */
  starting?: string;
}

/** How many showings Main keeps, at most: the newest. */
export const NOT_ON_SCREENS_MAX = 20;

/** The showings of videos up now (the background, on the slide, in the box), each as `file@when it went up`. */
function upNow(state: EngineState | null | undefined): Set<string> {
  return new Set(
    playingNow(state)
      .filter((p) => p.ref.layer !== 'audio' && p.sound !== true)
      .map((p) => `${p.mediaId}@${String(p.clock.startedAt)}`),
  );
}

/** Whether that showing of a video (its file, when it went up) is still up: the background, on the slide or in the box. */
export function stillUp(state: EngineState | null | undefined, mediaId: string, startedAt: number): boolean {
  return upNow(state).has(`${mediaId}@${String(startedAt)}`);
}

/** Those of `list` still up in `state`, oldest first. */
export function notOnScreensNow(
  list: readonly NotOnScreen[],
  state: EngineState | null | undefined,
): NotOnScreen[] {
  if (list.length === 0) return [];
  const up = upNow(state);
  // The deck's step clip up now too (alpha.28): LIVE says while a screen has no first frame of it.
  const clip = deckClipUp(state);
  if (clip) up.add(`${clip.mediaId}@${String(clip.startedAt)}`);
  return list.filter((e) => up.has(`${e.mediaId}@${String(e.startedAt)}`));
}

/** What LIVE says for the screens that could not play it (`where`: "the screen “…”", "the screens “…” and “…”"). */
export const notOnScreenLine = (name: string, where: string): string =>
  `Not on ${where}: “${name}” could not play there.`;

/** What LIVE says for the screens still loading it (Q60-51: slow is not "cannot play"). */
export const notOnScreenYetLine = (name: string, where: string): string =>
  `Not on ${where} yet: “${name}” is still loading there.`;

/** What LIVE says while screens wait for a video's first frame (the owner's QA23-HALLDROP-1 (a)). */
export const startingLine = (where: string): string => `Starting on ${where}…`;

/**
 * The showings of videos on the slide or in the box that play now in `state` (not paused, not waiting for their click),
 * each as `file@when it went up`: what Play on one the hall said it could not play is followed by the take-off for.
 */
export function playingCannotNow(state: EngineState | null | undefined): Set<string> {
  return new Set(
    playingNow(state)
      .filter((p) => ((p.ref.layer === 'slide' && p.sound !== true) || p.ref.layer === 'pip') && !p.paused)
      .map((p) => `${p.mediaId}@${String(p.clock.startedAt)}`),
  );
}

/**
 * The clip of the deck's step up now as it plays (alpha.28, the owner's "Measure, then show"): its file, when its step
 * went up, and when the clip ends. Null when none plays: no deck, an editable one (its shapes move, no clip), one still
 * being made, or a step shown still (come back to). Its screens say how ready it is in their reports
 * (main/outputs/warm-up/deck-clip-starting.ts); a slide's own videos say so themselves (render/video/no-picture.ts).
 */
export function deckClipUp(
  state: EngineState | null | undefined,
): { mediaId: string; startedAt: number; endsAt: number } | null {
  const layer = state?.layers.slide;
  if (!layer || layer.slide.deck?.preparing === true) return null;
  const timing = stepTiming(layer);
  if (!timing || timing.still) return null;
  return { mediaId: timing.step.clipId, startedAt: timing.shownAt, endsAt: timing.endsAt };
}
