import type { EngineState } from '../../../../../shared/engine/state';
import type { ScreenRole } from '../../../../../shared/screens/screens';
import type { VideoCue } from '../../../../../shared/video-and-sound/video-cue';

/**
 * The cue a page says ready at once, while it draws its GPU warm-up in place of the show (audm, alpha.29, 16 Dec; the
 * owner: "don't remove quality, no bugs"): the waiting cue's id, or null. With no hall screen the stream's page warms
 * up itself (design.md, X21), black meanwhile, and a cue waited for its first frame all that while: a playlist's
 * crossfade held for the whole warm-up (8 s capped on a busy Mac, over 20 s on GitHub's). A hall screen opened mid-show
 * (a screen added, its display connected, its window made again: bh-cue-main F2) is one of the cue's pages at once
 * and warms up the same way, so Go waited for it too (up to its cap and settle, ~19 s on a slow computer). Neither
 * shows any of the cue before the show is drawn there, and once warm it joins the show where the engine's clock is, as
 * a page opened mid-video does (render/video/playback.ts). A page drawing the show (a hall screen warm already or loaded
 * again, a stream's page with a hall screen here warmed up first: no warm-up of its own) says it with its first frame,
 * as before; a cue that failed is never said ready.
 */
export function cueSaidWhileWarming(cue: VideoCue | null | undefined, warming: boolean): string | null {
  return warming && cue && !cue.error ? cue.id : null;
}

/** A cue this page said ready while it drew none of it, and whether it has taken that back since (U4). */
export type EarlyReady = { cueId: string; withdrawn: boolean } | null;

/**
 * What the stream's page says now of the waiting cue, `undrawn` while it draws none of it: its warm-up (above), or the
 * Camera layout with no picture full frame (a slide's words over the camera, Blackout, the Wallpaper: shared/screens/program.ts
 * programPicture), or no picture wanted of it at all. Only a Scene's BackgroundMedia says a cue's first frame, and Main
 * waits for this page for every cue (index.ts videoCueParticipants), so a page that drew none of it held the cue for good:
 * a cued video's Go refused until Cancel (bh-video K19, alpha.29; the same in alpha.27 and alpha.28). Drawing none of
 * it, the page says it ready at once, the rule of its warm-up: it shows none of it, and joins the show where the
 * engine's clock is once it draws it.
 *
 * Drawing it again, before a Go (U4, review-2's window on 332cf1fc74), it takes that ready back: its BackgroundMedia,
 * mounted with the Scene in the same commit, says its own first frame once primed (never at once: a slot is new), so a
 * Go waits for the picture this page draws instead of cutting the stream in late by that priming time. Main keeps the
 * page counted ready meanwhile and holds the operator's Go for that first frame a bounded while (alpha.30, show-engine.ts
 * GO_WAITS_FOR_PRIMING_MS): in alpha.29 it was not ready, a Go then was refused (O43), and no page called this. Drawing
 * none of it again first, it says it ready again. A cue gone (a Go given), replaced or failed is forgotten.
 */
export function streamCueWord(
  early: EarlyReady,
  cue: VideoCue | null | undefined,
  undrawn: boolean,
): { early: EarlyReady; say: 'withdrawn' | true | null } {
  const waiting = cue && !cue.error ? cue.id : null;
  const mine = early !== null && early.cueId === waiting ? early : null;
  const said = cueSaidWhileWarming(cue, undrawn);
  if (said !== null)
    return mine === null || mine.withdrawn
      ? { early: { cueId: said, withdrawn: false }, say: true }
      : { early: mine, say: null };
  if (mine !== null && !mine.withdrawn)
    return { early: { cueId: mine.cueId, withdrawn: true }, say: 'withdrawn' };
  return { early: mine, say: null };
}

/**
 * A key and fill group's screen under Blackout or the Wallpaper (K27, alpha.29: K19's hall twin): render/Scene.tsx draws
 * nothing of the show there (`off`), so none of a cue, and its first frame never came: Go refused until Cancel. Such a
 * screen says a cue ready at once, as during its warm-up (output/main.tsx). Only that role and only under a cover: any
 * other screen, or this one with no cover, says it with its own first frame, as before. (A key and fill pair draws no
 * background unless its Look is changed, looks.ts roleLook: it primes a cued video unseen, only to say that frame.)
 */
export function keyedCovered(
  role: ScreenRole | null | undefined,
  state: Pick<EngineState, 'blackout' | 'wallpaper'> | null | undefined,
): boolean {
  return role === 'keyfill' && (state?.blackout === true || state?.wallpaper === true);
}
