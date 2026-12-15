import type { ReviewedPose, ReviewedPoseFrame } from './lower-third-29';
import { paintFacet29 } from './lower-third-rework-lt4-paint-29';

/**
 * The one interface a rework registers through. Keyed by the reviewed-48 id. `pose` is a pure seek:
 * phase 'in'/'out' with ms into that phase, or 'still' with ms since landing (looping inside).
 * Registering never touches the sha-pinned TEMPLATE_SOURCES_29.
 */
export interface ReworkProvider29 {
  readonly id: string;
  readonly inMs: number;
  readonly outMs: number;
  pose(phase: 'in' | 'out' | 'still', ms: number): ReviewedPoseFrame;
}

const REGISTRY = new Map<string, ReworkProvider29>();
export function registerRework29(provider: ReworkProvider29): void {
  if (REGISTRY.has(provider.id)) throw new Error(`Rework already registered: ${provider.id}`);
  REGISTRY.set(provider.id, provider);
}
export function reworkProvider29(id: string): ReworkProvider29 | undefined {
  return REGISTRY.get(id);
}
/** Test seam: remove a registration made by a test. */
export function unregisterRework29(id: string): void {
  REGISTRY.delete(id);
}

/** Authored property values of one target -> ReviewedPose. Channels a pose cannot express are skipped, never faked. */
export function reworkValuesToPose29(row: Readonly<Record<string, number>> | undefined): ReviewedPose {
  const pose: ReviewedPose = {};
  if (!row) return pose;
  const v = (k: string) => row[k];
  if (v('opacity') !== undefined) pose.op = v('opacity') ?? 1;
  if (v('scaleX') !== undefined) pose.sx = v('scaleX') ?? 1;
  if (v('scaleY') !== undefined) pose.sy = v('scaleY') ?? 1;
  if (v('flattenToEdges') !== undefined) pose.sy = 1 - (v('flattenToEdges') ?? 0);
  if (v('rotateZdeg') !== undefined) pose.r = v('rotateZdeg') ?? 0;
  if (v('translateYpx') !== undefined) pose.y = v('translateYpx') ?? 0;
  if (v('rotateXdeg') !== undefined) pose.rx = v('rotateXdeg') ?? 0;
  if (v('facetProgress') !== undefined) {
    const clip = paintFacet29(v('facetProgress') ?? 1).clipPath;
    if (clip) pose.cl = clip;
  }
  return pose;
}
