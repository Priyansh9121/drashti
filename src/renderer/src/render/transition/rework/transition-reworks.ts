import type { Size } from '../../../../../shared/screens/scaling';
import type { ReworkSnapshot, TransitionReworkPaint } from './transition-rework-types';
import type { TransitionPartsFrame } from '../transition-parts';
import { approvedReworkFrame, sampleApprovedRework } from './transition-rework-poses';

export interface ReworkTransitionFrame extends TransitionPartsFrame {
  rework: TransitionReworkPaint;
}
export function transitionReworkSnapshot(kind: string, progress: number): ReworkSnapshot | undefined {
  return sampleApprovedRework(kind, progress);
}
export function transitionReworkFrame(
  kind: string,
  progress: number,
  size: Size,
  durationMs?: number,
): ReworkTransitionFrame | undefined {
  return approvedReworkFrame(kind, progress, size, durationMs);
}
