import type { ScreenRole, ScreensSnapshot } from '../../../../shared/screens/screens';
import { isCueShown } from './start/cue-started';

/*
 * One full decode of a large picture, not two (s60-video4k2, owner item 6's follow-up, n-video4k.md line 29): every
 * Scene draws a background video with its own <video> of the original file, so a 4K background with one projector was
 * two full 4K decodes (the screen and the operator window's LIVE preview) and three with the Screens panel's projector
 * card open. On CI, with no seek at all, one VP9 2160p60 decoder showed 98.5 % (Windows) and 99.4 % (Mac) of its
 * frames, two of them 50–68 % each (run 46837598112). So while one of this computer's screens shows such a picture,
 * the operator window's copies of it show its frame where it was put up and decode no further (render/video/playback.ts
 * `still`), and play again by themselves when no screen here shows it.
 */

/** A picture this large or larger (its width times its height): 3840 × 2160, 4K UHD (DCI 4K, upright 4K and 8K too). */
export const LARGE_PICTURE_PIXELS = 3840 * 2160;

/** Whether a video's picture is large (3840 × 2160 pixels or more); false while its size is not known (0 × 0). */
export function isLargePicture(width: number, height: number): boolean {
  return width > 0 && height > 0 && width * height >= LARGE_PICTURE_PIXELS;
}

/**
 * Groups whose screens draw no background (hardening N1): a stage screen shows no pictures (output/main.tsx
 * StageScreen; a stage layout's audience picture is left out too, so it plays as before), and a key and fill pair draws
 * its words and messages alone (shared/controls/looks.ts roleLook).
 */
const DRAWS_NO_BACKGROUND: readonly ScreenRole[] = ['stage', 'keyfill'];

/**
 * Whether one of this computer's own screens (not a paired computer's) that draws the background has its output window
 * open on its display now: then the operator window's preview of a background is a second decode of it.
 */
export function screenShowingHere(snapshot: ScreensSnapshot | null | undefined): boolean {
  if (!snapshot) return false;
  const here = new Set(
    snapshot.groups
      .filter((group) => !DRAWS_NO_BACKGROUND.includes(group.role))
      .flatMap((group) => group.screens.filter((s) => s.nodeId === null).map((s) => s.id)),
  );
  return snapshot.status.some((status) => status.state === 'showing' && here.has(status.screenId));
}

/** Told by the operator window's screen setup (screens/screens-store.ts) as it changes; false on every other page. */
let showingHere = false;

/** The operator window's screens store only: whether one of this computer's screens shows the show now. */
export function setScreenShowingHere(on: boolean): void {
  showingHere = on;
}

/**
 * Whether a background put up by cue `cueId` is still a cued picture to holdsStill (B1, backlog27 V01): until its
 * start at Go has been shown on this page (render/video/start/cue-started.ts, its 'shown' sign). LIVE's cued picture says when it
 * started at Go (QA23-CUELIVE-1), so it plays until then. Once shown, the window's Go work has run, and the copy is
 * held like one put up directly: a 4K started with Cue then Go is no longer a second decode for its whole length. A
 * start never shown (its wait gave up) stays a cued picture and plays, as before. No cue: false.
 */
export const cueStillPending = (cueId: string | undefined): boolean =>
  cueId !== undefined && !isCueShown(cueId);

/**
 * Whether an operator window preview's copy of a background video (LIVE, a Screens card: `preview`) is held still now:
 * a picture of 3840 × 2160 pixels or more (`width`, `height`: the element's own), not a cued video until its start was
 * shown (`cued`: cueStillPending), while one of this computer's screens shows it: a screen here is up and
 * the show's own background is this file (`onScreens`: the engine's, so never a practice show's that only LIVE draws).
 * Every other copy and every screen play as before. On a slow computer a Screens card's copy is held whatever its size
 * (`slowCard`, alpha.33): each was one more decoder, and had the graphics chip draw the whole list of screens anew for
 * every frame of the video. LIVE's own goes on.
 *
 * A copy held as its picture begins to leave (`leaving`: a dissolve or a crossfade to the next background, which the
 * screens draw out too; `held`: as its last check found) stays held until it is gone (mount S1): let go then, it would
 * make a 4K jump, or with a crossfade's limits play on from its stale frame, a second decode at the busiest moment. One
 * not held as it began to leave never begins to be.
 */
export function holdsStill(copy: {
  preview: boolean;
  cued: boolean;
  onScreens: boolean;
  width: number;
  height: number;
  showingHere?: boolean;
  leaving?: boolean;
  held?: boolean;
  slowCard?: boolean;
}): boolean {
  if (copy.leaving === true) return copy.preview && copy.held === true;
  return (
    copy.preview &&
    !copy.cued &&
    copy.onScreens &&
    (copy.showingHere ?? showingHere) &&
    (isLargePicture(copy.width, copy.height) || (copy.slowCard === true && copy.width > 0))
  );
}
