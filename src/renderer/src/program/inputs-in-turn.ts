import type { CameraState, ProgramContext, SoundState } from '../../../shared/stream/stream';
import { REFUSED_RETRY_MS, RETRY_MS } from '../render/video/video-input-state';
import { listDevices } from './camera';

/**
 * How a page of the stream opens its input (the camera, or on the sound's own page the sound input), as each context asks:
 * in turn, never two at once, one overtaken by a newer context skipped, the first once the devices are listed.
 *
 * One that would not start (another app had it, or the computer did not let Drashti use it) or stopped is looked for and
 * opened again by itself, as soon as the hall's video inputs are (alpha.31): it came back only with a change of the devices
 * or of the stream. The page is open only while the stream is watched, on air or recording, so nothing is tried otherwise.
 */
export function inputsInTurn(
  open: (context: ProgramContext) => Promise<void>,
  state: () => CameraState | SoundState,
): (context: ProgramContext) => void {
  let done: Promise<void> = listDevices().catch(() => undefined);
  let newest: ProgramContext | null = null;
  let waiting = 0;
  const ask = (context: ProgramContext, look = false) => {
    newest = context;
    waiting++;
    done = done
      .then(async () => {
        if (look) await listDevices();
        if (newest === context) await open(context);
      })
      .catch(() => undefined)
      .finally(() => {
        waiting--;
      });
  };
  const againEach = (ms: number, gone: readonly (CameraState | SoundState)[]) => {
    // eslint-disable-next-line no-restricted-syntax -- an input that is gone looked for again: never a frame of the stream
    setInterval(() => {
      if (newest && waiting === 0 && gone.includes(state())) ask(newest, true);
    }, ms);
  };
  againEach(RETRY_MS, ['failed', 'missing']);
  againEach(REFUSED_RETRY_MS, ['blocked']);
  return ask;
}
