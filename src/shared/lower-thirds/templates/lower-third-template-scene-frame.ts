import type { LowerThirdLiveOptions } from '../lifecycle/lower-third-live';
import {
  templatePhaseClock29,
  type TemplatePhase29,
  type TemplatePhaseClock29,
} from './lower-third-template-clock';
import {
  sampleTemplatePaint29,
  TEMPLATE_PAINT_REST_29 as REST,
  type TemplatePaintPose29,
} from './lower-third-template-frame';
import type { PaintTrack29, TemplateDesign29 } from './lower-third-template-types';

export interface TemplateSceneFrame29 {
  clock: TemplatePhaseClock29;
  poses: ReadonlyMap<string, TemplatePaintPose29>;
}

/** Pure phase projection. The renderer keeps its existing engine clock and resource lifecycle. */
export function templateSceneFrame29(
  design: TemplateDesign29,
  phase: TemplatePhase29,
  elapsedMs: number,
  options: LowerThirdLiveOptions,
): TemplateSceneFrame29 | null {
  const clock = templatePhaseClock29(design.motion, phase, elapsedMs, options);
  if (!clock) return null;
  const nodes = new Map(design.scene.nodes.map((node) => [node.id, node]));
  if (nodes.size !== design.scene.nodes.length || nodes.has('')) return null;
  const poses = new Map<string, TemplatePaintPose29>(design.scene.nodes.map((node) => [node.id, REST]));
  const result = { clock, poses };
  if (options.reduced || options.tier === 'standard' || (options.movement === 'calm' && phase !== 'hold'))
    return result;
  let tracks: readonly PaintTrack29[];
  if (phase === 'hold') {
    if (clock.loopMode !== 'paint' || clock.loopProgress === null || clock.loopProgress === 1) return result;
    tracks = design.motion.plan.loop?.tracks ?? [];
  } else if (phase === 'takeover') tracks = design.motion.plan.takeover?.tracks ?? [];
  else {
    const plan = design.motion.plan[phase];
    tracks = plan.kind === 'custom-tracks' ? plan.tracks : [];
  }
  const seen = new Set<string>();
  for (const track of tracks) {
    const node = nodes.get(track.target);
    if (!node || seen.has(track.target)) return null;
    seen.add(track.target);
    const protectedFace = node.role !== 'integrated-structural-paint';
    if (phase === 'hold' && protectedFace) return null;
    const progress =
      phase === 'hold'
        ? clock.loopProgress
        : protectedFace && (phase === 'in' || phase === 'takeover')
          ? clock.wordProgress
          : clock.progress;
    if (progress === null) return null;
    const sampled = sampleTemplatePaint29(track, progress);
    if (!sampled) return null;
    poses.set(
      track.target,
      protectedFace ? { ...REST, opacity: Math.max(0, Math.min(1, sampled.opacity)) } : sampled,
    );
  }
  for (const node of nodes.values()) {
    if (node.kind !== 'text') continue;
    const ground = nodes.get(node.ground);
    if (ground?.role !== 'opaque-reading-ground') return null;
    const words = poses.get(node.id),
      floor = poses.get(node.ground);
    if (!words || !floor) return null;
    // Keep every native word face behind at least its own opaque reading-ground alpha.
    if (floor.opacity < words.opacity) poses.set(node.ground, { ...REST, opacity: words.opacity });
  }
  return result;
}
