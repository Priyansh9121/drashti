import type { ReworkDesign29, ReworkPhaseName29, ReworkTrack29 } from './lt-rework-tracks-29';
import { reworkTrackValue29 } from './lt-rework-tracks-29';
import type { PaintPose29, PaintTrack29 } from './lower-third-template-types-29';

/*
 * Compiles a rework's authored part tracks onto the template painter's EXISTING channels, and says plainly what it
 * cannot. Mapped: opacity, scaleX, scaleY (same name) and drawProgress -> strokeProgress, eraseProgress ->
 * strokeProgress (1 - value). Everything else (relay/arc/deposit/drain/merge/flatten/radius/morph/highlight/dash
 * properties) has no painter yet and is returned in `unmapped`, never approximated. Word tracks (name, role,
 * from.words, to.words) belong to the words clock and are returned in `words`. Pure data in, pure data out.
 */
export interface ReworkCompiled29 {
  readonly tracks: readonly PaintTrack29[];
  readonly unmapped: readonly ReworkTrack29[];
  readonly words: readonly ReworkTrack29[];
}

type Channel = keyof PaintPose29;
const DIRECT: Readonly<Record<string, Channel>> = {
  opacity: 'opacity',
  scaleX: 'scaleX',
  scaleY: 'scaleY',
  drawProgress: 'strokeProgress',
  eraseProgress: 'strokeProgress',
};
const isWords = (target: string) => /^(name|role|line)$|(^|\.)words$/u.test(target);
const isPart = (target: string) => /^p\d+$/u.test(target);

export function compileReworkPhase29(design: ReworkDesign29, phase: ReworkPhaseName29): ReworkCompiled29 {
  const plan = design[phase];
  const unmapped: ReworkTrack29[] = [],
    words: ReworkTrack29[] = [],
    byTarget = new Map<string, ReworkTrack29[]>();
  for (const track of plan.tracks) {
    if (isWords(track.target)) words.push(track);
    else if (isPart(track.target) && DIRECT[track.property]) {
      const list = byTarget.get(track.target) ?? [];
      list.push(track);
      byTarget.set(track.target, list);
    } else unmapped.push(track);
  }
  const tracks: PaintTrack29[] = [];
  for (const [target, list] of byTarget) {
    const times = [...new Set(list.flatMap((track) => track.keys.map((key) => key.atMs)))].sort(
      (a, b) => a - b,
    );
    const keyframes = times.map((atMs) => {
      const pose: { -readonly [K in Channel]?: number } = {};
      for (const track of list) {
        const channel = DIRECT[track.property];
        const value = reworkTrackValue29(track.keys, atMs);
        if (channel && value !== undefined)
          pose[channel] = track.property === 'eraseProgress' ? 1 - value : value;
      }
      return { p: atMs / plan.durationMs, pose };
    });
    tracks.push({ target, operation: `rework-${design.id}-${phase}`, easing: 'linear', keyframes });
  }
  return { tracks, unmapped, words };
}
