import type { WaveformData } from '../../../shared/video-and-sound/video-analysis';
import { WAVE_BOX } from '../ui/numbers/time-bar';
import { useAnalysis } from '../video-analysis/use-analysis';

/*
 * The playing song's own shape, for its time line (alpha.31). Main makes it once in the background, the way it makes a
 * video's for Edit Video, never while anything is up beside the music (convert-service.ts), and keeps it with the media;
 * the song after it is made ready too. Until then a plain line stands there.
 */

/** How many bars it is drawn in: 3 px or more to each at the panel's narrowest. */
export const WAVE_BARS = 48;
/** No bar is lower than this: a silence is still part of the line. */
const LOWEST = 0.1;

/** How loud each of `bars` parts is, 0 to 1 of the song's loudest: a quiet recording is as well seen as a loud one. */
export function waveBars(peaks: WaveformData['peaks'], bars = WAVE_BARS): number[] {
  const loud = Array.from({ length: bars }, (_, bar) => {
    const from = Math.floor((bar * peaks.length) / bars);
    const part = peaks.slice(from, Math.max(from + 1, Math.floor(((bar + 1) * peaks.length) / bars)));
    return part.reduce((sum, [low, high]) => sum + (high - low) / 2, 0) / Math.max(1, part.length);
  });
  const most = Math.max(...loud);
  return loud.map((one) => (most > 0 ? Math.max(LOWEST, one / most) : LOWEST));
}

/** The bars as one line drawn, each from its middle up and down. */
export function wavePath(peaks: WaveformData['peaks']): string {
  const { wide, high } = WAVE_BOX;
  return waveBars(peaks)
    .map((loud, bar) => {
      const half = (loud * (high - 2)) / 2;
      const x = ((bar + 0.5) * wide) / WAVE_BARS;
      return `M${String(x)} ${(high / 2 - half).toFixed(1)}V${(high / 2 + half).toFixed(1)}`;
    })
    .join('');
}

const waiting = (result: ReturnType<typeof useAnalysis>['result']) =>
  result === null || (result.ok && result.analysis.state !== 'ready' && result.analysis.state !== 'failed');

/** The shape of `mediaId`, null until it is there; then `next` is made ready. */
export function useSongWave(mediaId: string | null, next: string | null): string | null {
  const { result } = useAnalysis(mediaId ?? '', 0, mediaId !== null);
  useAnalysis(next ?? '', 0, next !== null && next !== mediaId && !waiting(result));
  const peaks = result?.ok ? result.analysis.waveform?.peaks : undefined;
  return peaks ? wavePath(peaks) : null;
}
