import type { EngineState } from '../../../shared/engine/state';
import type { StreamStatus } from '../../../shared/stream/stream';
import { tellShow31 } from '../motion/showpieces/show-asked';
import { useStream } from '../stream/stream-store';
import { coverTook31 } from './cover-took';
import { useEngine } from './engine-store';
import { showUpNow31 } from './show-up';
import { somethingLive } from './something-live';

/** The stream on air, or a recording running. */
export const sent = (status: StreamStatus | null): boolean =>
  status !== null && (status.live.state !== 'off' || status.recording.state !== 'off');

/**
 * Whether the show is on, now: up (show-up.ts), or the stream on air, or a recording running. The operator window's one
 * answer for all that must be calm in a sabha: the moving lights (appearance/light-pace.ts), the showpieces and
 * flourishes (motion/showpieces/showpiece.ts, by motion/showpieces/show-asked.ts).
 */
export function showOn31(): boolean {
  return showUpNow31() || sent(useStream.getState().status);
}

/** Whether anything but a sound is up. What is not known yet is taken for a show. */
export const upBesideMusic = (state: EngineState | null): boolean =>
  state === null || state.blackout || coverTook31(state) || somethingLive({ ...state.layers, audio: null });

/**
 * The same as showOn31, followed, with the music left out: what plays before a sabha is no show by itself, so the music's
 * own player may turn (music/MusicPlayer.tsx) until anything is up beside it.
 */
export function useShowBesideMusic(): boolean {
  const up = useEngine((s) => upBesideMusic(s.state));
  const out = useStream((s) => sent(s.status));
  return up || out;
}

/** For the operator window, which alone knows the stream. */
export function tellShowOn31(): void {
  tellShow31(showOn31, (changed) => {
    useEngine.subscribe(changed);
    useStream.subscribe(changed);
  });
}
