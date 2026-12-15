import type { PaintKeyframe29, PaintTrack29 } from './lower-third-template-types-29';
import { sampleReworkTrack29 } from './lower-third-rework-29-rw3';
import type { ReworkDesign29, ReworkPhase29, ReworkTrack29 } from './lower-third-rework-types-29-rw3';

/** The authored alpha28 ease-out as the template pipeline's per-segment cubic-bezier. */
export const REWORK_EASING_29 = 'cubic-bezier(0.23, 1, 0.32, 1)';

/** Rework properties the existing template painter already writes. translate px are 1080p px (scale at paint time). */
const PAINTED: Readonly<Record<string, 'opacity' | 'scaleX' | 'scaleY' | 'x' | 'y'>> = {
  opacity: 'opacity',
  scaleX: 'scaleX',
  scaleY: 'scaleY',
  translateXpx: 'x',
  translateYpx: 'y',
};

export interface ReworkPaintCompile29 {
  /** One PaintTrack29 per authored target, ready for templateSceneFrame29 once a scene names the targets. */
  readonly tracks: readonly PaintTrack29[];
  /** Tracks whose property the template painter lacks (named mechanisms, rotateXdeg...). Still to be built. */
  readonly unpainted: readonly ReworkTrack29[];
}

/** Compile the painted channels of a phase into PaintTrack29 (progress p = ms / phase length). Exact at each keyframe time. */
export function reworkPaintTracks29(design: ReworkDesign29, phase: ReworkPhase29): ReworkPaintCompile29 {
  const length = design[phase].durationMs;
  const byTarget = new Map<string, ReworkTrack29[]>();
  const unpainted: ReworkTrack29[] = [];
  for (const track of design[phase].tracks) {
    if (!(track.property in PAINTED)) {
      unpainted.push(track);
      continue;
    }
    byTarget.set(track.target, [...(byTarget.get(track.target) ?? []), track]);
  }
  const tracks: PaintTrack29[] = [];
  for (const [target, group] of byTarget) {
    const times = [...new Set(group.flatMap((track) => track.keyframes.map(([ms]) => ms)))].sort(
      (a, b) => a - b,
    );
    const keyframes: PaintKeyframe29[] = times.map((ms) => {
      const pose: Record<string, number> = {};
      for (const track of group) {
        const channel = PAINTED[track.property];
        if (channel) pose[channel] = sampleReworkTrack29(track, ms);
      }
      return { p: ms / length, pose: pose };
    });
    tracks.push({
      target,
      operation: group.map((track) => track.property).join('+'),
      easing: REWORK_EASING_29,
      keyframes,
    });
  }
  return { tracks, unpainted };
}
