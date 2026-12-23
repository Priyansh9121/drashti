import type { Layers } from '../../../shared/engine/state';

/**
 * Whether anything is on the audience screens, the stream or the hall's sound (topbar, the owner's delegate's A to the
 * a25 list's item 4): a slide, a background, the picture-in-picture box, a lower third (the stream's alone too), a
 * message, the audio or the audience's timer. Never the wallpaper shown with nothing up, nor Black-out alone
 * (its own badge says that), nor what only the stage screens show (their message and timers are for those on stage).
 */
export function somethingLive(layers: Layers): boolean {
  return (
    layers.slide !== null ||
    layers.background !== null ||
    layers.pip !== null ||
    layers.lowerThird !== null ||
    layers.messages.length > 0 ||
    layers.audio !== null ||
    (layers.timer ?? null) !== null
  );
}
