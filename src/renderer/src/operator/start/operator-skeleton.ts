import { CONSOLE_MOTION30 } from '../../motion/console/console-motion';
/** How long the real thing takes to wipe in over its skeleton (operator-skeleton.css; alpha.31, the owner's twenty, 12). */
export const SKELETON_WIPE31 = 280;
export type SkeletonPhase30 = 'hidden' | 'shown' | 'leaving';
/** No guessed readiness: complete includes a native image error, whose existing missing-file UI remains visible. */
export const operatorImagesPending30 = (images: readonly { src: string; complete: boolean }[]): boolean =>
  images.some((image) => image.src !== '' && !image.complete);
export function createSkeletonDelay30(changed: (phase: SkeletonPhase30) => void, motion: boolean) {
  let phase: SkeletonPhase30 = 'hidden';
  let loading = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  const clear = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const show = (next: SkeletonPhase30) => {
    if (!disposed && phase !== next) {
      phase = next;
      changed(next);
    }
  };
  return {
    pending(next: boolean) {
      if (disposed || loading === next) return;
      loading = next;
      clear();
      if (next) {
        if (phase === 'leaving') show('shown');
        else if (phase !== 'shown') timer = setTimeout(() => show('shown'), CONSOLE_MOTION30.skeletonDelay);
      } else if (phase === 'shown' && motion) {
        show('leaving');
        timer = setTimeout(() => show('hidden'), SKELETON_WIPE31);
      } else show('hidden');
    },
    dispose() {
      disposed = true;
      clear();
    },
  };
}
