import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import type {
  TemplateDesign29,
  TemplateInput29,
} from '../../../../../shared/lower-thirds/templates/lower-third-template-types';
import type { TemplateSceneFrame29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-scene-frame';
import type { Size } from '../../../../../shared/screens/scaling';
import { MeasuredTemplateReading29 } from './measured-template-reading';
import { TemplateVectorPlane29 } from '../template/template-vector';
import {
  bindTemplatePaint29,
  paintTemplateParts29,
  type TemplatePaintBinding29,
} from '../template/template-paint';
export interface AuthoredSceneProps29 {
  design: TemplateDesign29;
  input: TemplateInput29;
  canvas: Size;
  /** The existing engine caller owns phase/time, cancellation and the single frame scheduler. */
  frame: TemplateSceneFrame29;
  userLogo?: ReactNode;
  /** Optional sole-kernel output. Without it, the authored animated Pro paint remains. */
  gpuLayer?: ReactNode;
  /**
   * The caller's paint for each later frame of the existing engine clock, with no React render per frame (pass a
   * stable callback); null once this drawing is gone. Painting returns whether any part changed.
   */
  onPainter?: (paint: ((frame: TemplateSceneFrame29) => boolean) | null) => void;
}
/** One source-coordinate stage keeps vector motion, native word fitting and all protected grounds in register. */
export function AuthoredLowerThirdScene29({
  design,
  input,
  canvas,
  frame,
  userLogo,
  gpuLayer,
  onPainter,
}: AuthoredSceneProps29) {
  const root = useRef<HTMLDivElement>(null);
  const binding = useRef<TemplatePaintBinding29 | null>(null);
  const reference = useMemo(
    () => ({ width: design.scene.width, height: design.scene.height }),
    [design.scene],
  );
  const hasLogo = Boolean(userLogo),
    hasGpu = Boolean(gpuLayer);
  useLayoutEffect(() => {
    const bound = root.current ? bindTemplatePaint29(root.current) : null;
    binding.current = bound;
    onPainter?.(bound ? (next) => paintTemplateParts29(bound, next.poses, next.clock) : null);
    return () => {
      binding.current = null;
      onPainter?.(null);
    };
  }, [design, input.lines, input.look, hasLogo, hasGpu, onPainter]);
  useLayoutEffect(() => {
    if (binding.current) paintTemplateParts29(binding.current, frame.poses, frame.clock);
  }, [frame, design, input.lines, input.look, hasLogo, hasGpu]);
  if (
    input.look.style !== design.template.input.look.style ||
    ![canvas.width, canvas.height, reference.width, reference.height].every(
      (value) => Number.isFinite(value) && value > 0,
    )
  )
    return null;
  return (
    <div data-lt-authored-scene={design.id} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <div
        ref={root}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: reference.width,
          height: reference.height,
          transformOrigin: '0 0',
          transform: `scale(${String(canvas.width / reference.width)}, ${String(canvas.height / reference.height)})`,
        }}
      >
        <div
          data-lt29-ornaments=""
          style={{ position: 'absolute', inset: 0, zIndex: 0, pointerEvents: 'none' }}
        >
          {gpuLayer ?? <TemplateVectorPlane29 scene={design.scene} />}
        </div>
        <MeasuredTemplateReading29
          scene={design.scene}
          lines={input.lines}
          look={input.look}
          originalLook={design.template.input.look}
          canvas={reference}
          reference={reference}
          userLogo={userLogo}
        />
      </div>
    </div>
  );
}
