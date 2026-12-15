import type { ReworkDesign29, ReworkPhaseName29, ReworkTrack29 } from './lt-rework-tracks-29';
import { reworkTrackValue29 } from './lt-rework-tracks-29';
import type { PaintPose29, PaintTrack29 } from './lower-third-template-types-29';

/*
 * Compiles a rework's authored part tracks onto the template painter's EXISTING channels, and says plainly what it
 * cannot. Mapped: opacity, scaleX, scaleY (same name) and drawProgress -> strokeProgress, eraseProgress ->
 * strokeProgress (1 - value). Every other authored property with a pure painter (lt-rework-painters-29.ts) is
 * returned in `channels` with its keys normalised to phase progress; a property with no painter is returned in
 * `unmapped`, never approximated. Easing is LINEAR here (the JSON names none); rw4 used lowerThirdFadeEase. Word tracks (name, role,
 * from.words, to.words) belong to the words clock and are returned in `words`. Pure data in, pure data out.
 */
export interface ReworkChannelTrack29 {
  readonly target: string;
  /** The authored property, mapped to the painter in lt-rework-painters-29.ts (or a pose channel on an instanced/takeover target). */
  readonly property: string;
  readonly painter: string;
  /** Keys with p = atMs / phase duration, value as authored. */
  readonly keys: readonly { readonly p: number; readonly value: number }[];
}
export interface ReworkCompiled29 {
  readonly tracks: readonly PaintTrack29[];
  /** Tracks for the channels painted by lt-rework-painters-29.ts (and pose channels on non-part targets). */
  readonly channels: readonly ReworkChannelTrack29[];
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
/** Authored property -> painter function in lt-rework-painters-29.ts. */
export const REWORK_PAINTERS_29: Readonly<Record<string, string>> = {
  pathMorph: 'pathMorph29',
  curveFlatten: 'curveFlatten29',
  dashProgress: 'dashPaint29',
  dashOpacity: 'channelOpacity29',
  highlightProgress: 'highlightProgressPaint29',
  highlightOpacity: 'channelOpacity29',
  relayProgress: 'relayChain29/relayTravel29',
  drainToBottom: 'drainToBottom29',
  maxOpacity: 'channelOpacity29',
  spacingMorph: 'spacingMorph29',
  arcProgress: 'arcPath29',
  radiusScale: 'radiusScale29',
  centreMorph: 'centreMorph29',
  depositProgress: 'depositClip29',
  wordBoundaryProgress: 'wordBoundaryPoint29',
  mergeToRibbon: 'mergeToRibbon29',
  boundaryMapMorph: 'boundaryMapMorph29',
  opacity: 'pose.opacity',
  scaleX: 'pose.scaleX',
  scaleY: 'pose.scaleY',
};
const isWords = (target: string) => /^(name|role|line)$|(^|\.)words$/u.test(target);
const isPart = (target: string) => /^p\d+$/u.test(target);

export function compileReworkPhase29(design: ReworkDesign29, phase: ReworkPhaseName29): ReworkCompiled29 {
  const plan = design[phase];
  const unmapped: ReworkTrack29[] = [],
    words: ReworkTrack29[] = [],
    channels: ReworkChannelTrack29[] = [],
    byTarget = new Map<string, ReworkTrack29[]>();
  for (const track of plan.tracks) {
    if (isWords(track.target)) words.push(track);
    else if (isPart(track.target) && DIRECT[track.property]) {
      const list = byTarget.get(track.target) ?? [];
      list.push(track);
      byTarget.set(track.target, list);
    } else if (REWORK_PAINTERS_29[track.property]) {
      channels.push({
        target: track.target,
        property: track.property,
        painter: REWORK_PAINTERS_29[track.property] ?? '',
        keys: track.keys.map((key) => ({ p: key.atMs / plan.durationMs, value: key.value })),
      });
    } else unmapped.push(track);
  }
  const tracks: PaintTrack29[] = [];
  for (const [target, list] of byTarget) {
    const times = [...new Set(list.flatMap((track) => track.keys.map((key) => key.atMs)))].sort(
      (a, b) => a - b,
    );
    const keyframes = times.map((atMs) => {
      const pose: Partial<Record<Channel, number>> = {};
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
  return { tracks, channels, unmapped, words };
}
