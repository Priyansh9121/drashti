import type { VideoCue } from '../../../shared/video-cue';

/**
 * The cue the stream's page says ready at once, while it draws its GPU warm-up in place of the show (audm, alpha.29,
 * 16 Dec; the owner: "don't remove quality, no bugs"): the waiting cue's id, or null. With no hall screen the page warms
 * up itself (design.md, X21), black meanwhile, and a cue waited for its first frame all that while: a playlist's
 * crossfade held for the whole warm-up (8 s capped on a busy Mac, over 20 s on GitHub's). It shows none of the cue
 * before the show is drawn here, and once warm it joins the show where the engine's clock is, as a page opened
 * mid-video does (render/playback.ts). A page drawing the show (a hall screen here warmed up first: no warm-up of its
 * own) says it with its first frame, as before; a cue that failed is never said ready.
 */
export function cueSaidWhileWarming(cue: VideoCue | null | undefined, warming: boolean): string | null {
  return warming && cue && !cue.error ? cue.id : null;
}
