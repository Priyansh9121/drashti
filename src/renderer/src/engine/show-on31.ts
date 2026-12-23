import type { EngineState } from '../../../shared/engine/state';
import { useStream } from '../stream/stream-store';
import { coverTook31 } from './cover-took31';
import { getCurrentEngineState, useEngine } from './engine-store';
import { somethingLive } from './something-live';

/**
 * Whether the show is up for the operator's eye (alpha.31): anything on the screens (somethingLive, which LIVE's badge
 * asks), Black-out, or a wallpaper pressed over a video or a camera. A wallpaper that stands there with nothing else, as
 * before a sabha, is no show.
 */
export const showUp31 = (state: EngineState): boolean =>
  state.blackout || coverTook31(state) || somethingLive(state.layers);

/**
 * Whether the show is on, now: up, or the stream on air, or a recording running. Not known yet, as a window starts, counts
 * as on. The one answer for all that must be calm in a sabha: the moving lights (appearance/light-pace31.ts), the
 * showpieces and flourishes (motion/showpiece31.ts). It reads the newest state, not the drawn one.
 */
export function showOn31(): boolean {
  const state = getCurrentEngineState();
  const stream = useStream.getState().status;
  return (
    state === null ||
    showUp31(state) ||
    (stream !== null && (stream.live.state !== 'off' || stream.recording.state !== 'off'))
  );
}

/** Calls `say` as soon as the show is on, whatever brings it on (and again while it is). Returns the end of it. */
export function whenShowOn31(say: () => void): () => void {
  const look = () => {
    if (showOn31()) say();
  };
  const stops = [useEngine.subscribe(look), useStream.subscribe(look)];
  return () => {
    for (const stop of stops) stop();
  };
}
