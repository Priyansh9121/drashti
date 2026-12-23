import { tellShow31 } from '../motion/show-asked31';
import { useStream } from '../stream/stream-store';
import { useEngine } from './engine-store';
import { showUpNow31 } from './show-up31';

/**
 * Whether the show is on, now: up (show-up31.ts), or the stream on air, or a recording running. The operator window's one
 * answer for all that must be calm in a sabha: the moving lights (appearance/light-pace31.ts), the showpieces and
 * flourishes (motion/showpiece31.ts, by motion/show-asked31.ts).
 */
export function showOn31(): boolean {
  const stream = useStream.getState().status;
  return (
    showUpNow31() || (stream !== null && (stream.live.state !== 'off' || stream.recording.state !== 'off'))
  );
}

/** For the operator window, which alone knows the stream. */
export function tellShowOn31(): void {
  tellShow31(showOn31, (changed) => {
    useEngine.subscribe(changed);
    useStream.subscribe(changed);
  });
}
