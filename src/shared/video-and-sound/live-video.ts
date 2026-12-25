import type { EngineState } from '../engine/state';

/*
 * The video on the screens, as a phone or tablet plays it (alpha.28, a28-phone-4k; the owner, 11 Dec: "make sure that
 * the phone live isnt blurred, the video if 4k should show in 4k in phone"). Until now a phone drew a video on the
 * screens as one still frame. Now it plays the video's own file, a 4K video at 4K, in step with the hall's screens and
 * muted. Only the video that is on the screens now: never another file, and never once it has come off them (the
 * network's server checks every piece against this). A phone still cannot choose, play, put up or change a video
 * (shared/phones/phone-rule.ts, QA23-PHONE-1): this is "whats running in live", which it shows in both modes.
 */

/** How long a link to the video on the screens works before the phone asks for another (it stops sooner once off). */
export const LIVE_LINK_MS = 30 * 60 * 1000;

/** What a device is told when it asks for a video that is not the one on the screens (404). */
export const NOT_LIVE = 'That video is not on the screens now.';

/**
 * How many phones and tablets play it at once (the owner, 11 Dec, Q2: "Max 3 devices play it"): the first three; the
 * rest show its sharp still until one lets go (its page closed or out of sight, its connection dropped).
 */
export const LIVE_PLACES = 3;

/** What a fourth device is told while three play it (503): its page keeps the still and asks again. */
export const LIVE_FULL =
  'Three phones or tablets are playing the video now. This one shows its picture until one of them stops.';

/**
 * The media id of the video on the screens now that a phone or tablet may play from its own file; null for none, and
 * none while Black-out or the Wallpaper hides it (the owner, 11 Dec, Q2: nothing is sent then). The engine takes the
 * background's video off as either goes on (main/engine/show/one-at-a-time.ts); this holds even for a state that has both.
 */
export function liveVideoOf(state: EngineState | null | undefined): string | null {
  if (!state || state.blackout || state.wallpaper) return null;
  const background = state.layers.background;
  return background?.kind === 'media' && background.media === 'video' ? background.mediaId : null;
}
