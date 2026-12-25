import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { LowerThirdLayer } from '../../../../../shared/engine/state';
import type { LowerThirdLiveOptions } from '../../../../../shared/lower-thirds/lifecycle/lower-third-live';
import type { TemplatePhase29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-clock';
import {
  templateSceneFrame29,
  type TemplateSceneFrame29,
} from '../../../../../shared/lower-thirds/templates/lower-third-template-scene-frame';
import type { Size } from '../../../../../shared/screens/scaling';
import { AuthoredLowerThirdScene29 } from '../fit/authored-lower-third-scene';
import { MaxTemplateVolumeLayer29 } from '../max/max-template-volume';
import { loadedTemplateDesign29, loadTemplateDesigns29 } from './template-designs';

/** The template's phase for the view's: held while still, or its takeover while it replaces another. */
export function templatePhase29(phase: 'in' | 'still' | 'out', replacing: boolean): TemplatePhase29 {
  return phase === 'still' ? (replacing ? 'takeover' : 'hold') : phase;
}

/** A loaded template's frame at the engine's time into its phase; null until its design has loaded, or for others. */
export function templateFrameAt29(
  style: unknown,
  phase: TemplatePhase29,
  elapsedMs: number,
  options: LowerThirdLiveOptions,
): TemplateSceneFrame29 | null {
  const design = loadedTemplateDesign29(style);
  return design ? templateSceneFrame29(design, phase, elapsedMs, options) : null;
}

/*
 * An alpha.29 template on a screen (HANDOVER-FINAL-alpha29 §10b, step C): its own authored scene, at the engine's
 * time, in place of the band and words. Nothing is drawn until its design has loaded (never a stand-in box).
 */
export function TemplateLowerThird29({
  shown,
  viewPhase,
  phase,
  elapsedMs,
  canvas,
  options,
  userLogo,
  onPainter,
}: {
  shown: LowerThirdLayer;
  /** The screen's own phase, as every lower third reports it (data-lt-phase). */
  viewPhase: 'in' | 'still' | 'out';
  /** The template's phase for its scene (data-lt-template-phase). */
  phase: TemplatePhase29;
  /** The engine's time into this phase (ms). */
  elapsedMs: number;
  canvas: Size;
  options: LowerThirdLiveOptions;
  userLogo?: ReactNode;
  onPainter?: (paint: ((frame: TemplateSceneFrame29) => boolean) | null) => void;
}) {
  const [, loaded] = useState(0);
  const design = loadedTemplateDesign29(shown.look.style);
  // A Max template's GPU volumes are painted inside the same per-frame paint as its scene (no second scheduler).
  const volumePaint = useRef<((frame: TemplateSceneFrame29) => void) | null>(null);
  const registerVolume = useCallback((paint: ((frame: TemplateSceneFrame29) => void) | null) => {
    volumePaint.current = paint;
  }, []);
  const onScenePainter = useCallback(
    (paint: ((frame: TemplateSceneFrame29) => boolean) | null) => {
      onPainter?.(
        paint
          ? (next) => {
              const changed = paint(next);
              volumePaint.current?.(next);
              return changed;
            }
          : null,
      );
    },
    [onPainter],
  );
  const frame = design ? templateSceneFrame29(design, phase, elapsedMs, options) : null;
  useLayoutEffect(() => {
    if (frame) volumePaint.current?.(frame);
  });
  useEffect(() => {
    if (design) return;
    let live = true;
    void loadTemplateDesigns29().then(() => {
      if (live) loaded((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [design]);
  if (!design || !frame) return null;
  // The volumes' colour role is the accent: the layer's own, else its design's.
  const accent =
    [shown.look.accent, design.template.input.look.accent].find(
      (colour): colour is string => colour !== undefined && /^#[\da-f]{6}$/iu.test(colour),
    ) ?? '#ffffff';
  const gpuLayer =
    design.gpu && options.tier === 'max' ? (
      <MaxTemplateVolumeLayer29
        design={design}
        accent={accent}
        options={options}
        phase={phase}
        frame={frame}
        canvas={canvas}
        register={registerVolume}
      />
    ) : undefined;
  return (
    <div
      data-testid="lower-third-layer"
      data-lt-id={shown.id}
      data-lt-phase={viewPhase}
      data-lt-template={design.id}
      data-lt-template-phase={phase}
      data-lt-animation={shown.animation}
      data-lt-style={shown.look.style}
      data-lt-motion={shown.look.motion}
      data-lt-font={shown.look.font}
      data-lt-live-tier={options.tier}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      <AuthoredLowerThirdScene29
        design={design}
        input={{ ...shown, look: { ...shown.look, style: shown.look.style ?? '' } }}
        canvas={canvas}
        frame={frame}
        userLogo={userLogo}
        gpuLayer={gpuLayer}
        onPainter={onScenePainter}
      />
    </div>
  );
}
