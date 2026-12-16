import type { VideoCue } from '../../../shared/video-cue';

/**
 * The cue a page says ready at once, while it draws its GPU warm-up in place of the show (audm, alpha.29, 16 Dec; the
 * owner: "don't remove quality, no bugs"): the waiting cue's id, or null. With no hall screen the stream's page warms
 * up itself (design.md, X21), black meanwhile, and a cue waited for its first frame all that while: a playlist's
 * crossfade held for the whole warm-up (8 s capped on a busy Mac, over 20 s on GitHub's). A hall screen opened mid-show
 * (a screen added, its display connected, its window made again: bh-cue-main F2) is one of the cue's pages at once
 * and warms up the same way, so Go waited for it too (up to its cap and settle, ~19 s on a slow computer). Neither
 * shows any of the cue before the show is drawn there, and once warm it joins the show where the engine's clock is, as
 * a page opened mid-video does (render/playback.ts). A page drawing the show (a hall screen warm already or loaded
 * again, a stream's page with a hall screen here warmed up first: no warm-up of its own) says it with its first frame,
 * as before; a cue that failed is never said ready.
 */
export function cueSaidWhileWarming(cue: VideoCue | null | undefined, warming: boolean): string | null {
  return warming && cue && !cue.error ? cue.id : null;
}
