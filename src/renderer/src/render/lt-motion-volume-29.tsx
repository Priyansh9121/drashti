import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import type { LowerThirdTier } from '../../../shared/lower-third-choreographies';
import type { Movement } from '../../../shared/looks';
import {
  ltBandVolumes29,
  ltVolumeReplacedNodes29,
  ltVolumeRoute29,
  type LtBandVolumes29,
} from '../../../shared/lt-max-volumes-29';
import type { LtBox29, LtMotion29, LtMotionPhase29, LtNode29 } from '../../../shared/lt-motion-29/contract';
import type { LtMotionTargets29 } from './lt-motion-overlay-29';
import { maxEffectsAllowed } from './capability';
import { createLtMotionVolumeHost29, type MaxVolumeFactory29 } from './max-template-volume-29';
import type { OutputEffectOptions } from './output-effect-session';
import { loadThreeBackends, threeBackendsNow, type ThreeBackends } from './three-effects';

/*
 * A reviewed-48 Max item's GPU volumes (an LtMotion29 with `gpu`) on the band, for LowerThirdView: maxk's reviewed host
 * (max-template-volume-29.tsx) on the ONE shared output-effect session and trans-b's kernel, its volumes placed on the
 * measured band (shared/lt-max-volumes-29.ts). Drawn behind every reading ground (the contract's rule for `gpu`), so
 * under the panel and the item's overlay; painted only from the view's existing frame loop (no scheduler of its own).
 * While the volumes draw, the flat-twin nodes they stand in for are hidden (their dots and lights keep drawing); the
 * Pro flat twin, with the same words, is everything else: no chip, a failure, reduced or held, Calm, the operator
 * window, a hidden window.
 */

export interface LtVolumePaint29 {
  /** The item's phase and ms now; null where it draws none (the reviewed item's own pose then, no volumes). */
  readonly owned: { readonly phase: LtMotionPhase29; readonly ms: number } | null;
  /** The item's overlay, whose flat-twin nodes the volumes stand in for while they draw. */
  readonly overlay: LtMotionTargets29 | null;
  /** The overlay's own opacity and move (a takeover's plate): the volumes go with them. */
  readonly alpha: number;
  readonly transform: string;
}

export interface LtVolumeLayer29 {
  /** Draws this moment on the GPU; 'pro' once it cannot (its flat twin shows from then on). */
  paint(at: LtVolumePaint29): 'max' | 'pro';
  /** Frames actually drawn. */
  readonly drawn: number;
  /** Frees the GPU and shows the flat twin again. */
  dispose(): void;
}

/** What hides a flat-twin node while its volume draws (an attribute: the frame loop writes only paint). */
export const LT_VOLUME_SOURCE_29 = 'data-lt29-max-source';

interface Hideable {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}
const hideable = (element: unknown): element is Hideable =>
  typeof (element as Partial<Hideable> | null)?.removeAttribute === 'function';

/**
 * The imperative layer: one host for one item on one band, its canvas's paint and the flat-twin nodes it hides. Null
 * where the host is not made (no chip, Calm, reduced, the operator, hidden, or volumes the kernel refuses).
 */
export function createLtVolumeLayer29(
  options: Pick<OutputEffectOptions, 'canvas' | 'scope' | 'visible' | 'gpu'> & {
    motion: LtMotion29;
    band: LtBandVolumes29;
    /** The band in its own px (the canvas's drawing size). */
    size: { width: number; height: number };
    /** The flat-twin node ids the volumes stand in for (ltVolumeReplacedNodes29). */
    replaced: readonly string[];
    accent: string;
    movement: Movement;
    reduced: boolean;
    onPro?: () => void;
  },
  factory?: MaxVolumeFactory29,
): LtVolumeLayer29 | null {
  const { motion, band, canvas } = options;
  const host = createLtMotionVolumeHost29(
    {
      canvas,
      scope: options.scope,
      visible: options.visible,
      gpu: options.gpu,
      id: motion.id,
      volumes: band.volumes,
      reference: band.reference,
      accent: options.accent,
      movement: options.movement,
      reduced: options.reduced,
      ...(options.onPro ? { onPro: options.onPro } : {}),
    },
    factory,
  );
  if (!host) return null;
  const lengths = { inMs: motion.inMs, outMs: motion.outMs, takeoverMs: motion.takeoverMs };
  let mode: 'max' | 'pro' = 'max';
  let seen: LtMotionTargets29 | null = null;
  const show = (overlay: LtMotionTargets29 | null, hide: boolean) => {
    if (!overlay) return;
    for (const id of options.replaced) {
      const element = overlay.nodes.get(id);
      if (!hideable(element)) continue;
      if (hide && element.getAttribute(LT_VOLUME_SOURCE_29) === null) {
        element.setAttribute('visibility', 'hidden');
        element.setAttribute(LT_VOLUME_SOURCE_29, '');
      } else if (!hide && element.getAttribute(LT_VOLUME_SOURCE_29) !== null) {
        element.removeAttribute('visibility');
        element.removeAttribute(LT_VOLUME_SOURCE_29);
      }
    }
  };
  const style = (opacity: string, transform: string) => {
    if (canvas.style.opacity !== opacity) canvas.style.opacity = opacity;
    if (canvas.style.transform !== transform) canvas.style.transform = transform;
  };
  return {
    paint({ owned, overlay, alpha, transform }) {
      if (overlay !== seen) {
        show(seen, false);
        seen = overlay;
      }
      if (owned && mode === 'max') mode = host.paint(owned.phase, owned.ms, lengths, options.size);
      const drawing = mode === 'max' && owned !== null;
      style(drawing ? (alpha >= 1 ? '' : String(Math.max(0, alpha))) : '0', drawing ? transform : '');
      // Hidden only while the volumes stand in for them: before the first owned frame, and after a failure, they show.
      show(overlay, drawing);
      return mode;
    },
    get drawn() {
      return host.drawn;
    },
    dispose() {
      host.dispose();
      show(seen, false);
      seen = null;
    },
  };
}

const FILL: CSSProperties = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  pointerEvents: 'none',
};

/**
 * The view's Max volume layer for the shown item: its element (put it in the band BEFORE every reading ground) and
 * the layer the frame loop paints. The wrapper says which version draws (data-lt29-max-volume max | pro) and why
 * (data-lt29-max-reason); the canvas is made fresh for each host (a disposed WebGL context is never reused).
 */
export function useLtMotionVolume29(input: {
  motion: LtMotion29 | null;
  tier: LowerThirdTier;
  box: LtBox29 | null;
  scene: readonly LtNode29[] | null;
  scope: OutputEffectOptions['scope'];
  visible: boolean;
  /** The screen draws with a graphics chip (useReviewedEnvironment().gpu). */
  chip: boolean;
  movement: Movement;
  /** Reduced motion, a held preview, or a thumbnail: a still, so the flat twin. */
  reduced: boolean;
  accent: string;
}): { element: ReactElement | null; layer: { readonly current: LtVolumeLayer29 | null } } {
  const { motion, tier, box, scene, scope, visible, chip, movement, reduced, accent } = input;
  const layer = useRef<LtVolumeLayer29 | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  // A kernel failure (construction, shader, a lost context) keeps this item on its flat twin for this picture.
  const [failedFor, setFailedFor] = useState<string | null>(null);
  // three.js, loaded the first time a page needs it (three-effects.ts, sc-pstart): until then no host is made, so the
  // flat twin shows, as before the first host; a failed load is a kernel failure.
  const [three, setThree] = useState<ThreeBackends | null>(threeBackendsNow);
  const band = useMemo(() => (motion && box ? ltBandVolumes29(motion, box) : null), [motion, box]);
  // By content: the view draws its scene again each render, and a new list must not make a new host.
  const replaced = band && scene ? ltVolumeReplacedNodes29(scene, band.volumes).join(' ') : '';
  const route = ltVolumeRoute29({
    volumes: (motion?.gpu?.length ?? 0) > 0,
    tier,
    movement,
    reduced,
    chip,
    scope,
    visible,
    failed: motion !== null && failedFor === motion.id,
  });
  const drawable = route.mode === 'max' && band !== null;
  const width = box?.width ?? 0;
  const height = box?.height ?? 0;
  useLayoutEffect(() => {
    const holder = stage.current;
    if (!drawable || !holder || !motion) return;
    // Where the session refuses every Max effect (capability.ts) the host fails before any backend, as it always did:
    // nothing is loaded for it.
    if (!three && maxEffectsAllowed()) {
      const id = motion.id;
      let waiting = true;
      loadThreeBackends().then(
        (backends) => {
          if (waiting) setThree(backends);
        },
        () => {
          if (waiting) setFailedFor(id);
        },
      );
      return () => {
        waiting = false;
      };
    }
    const canvas = holder.ownerDocument.createElement('canvas');
    canvas.setAttribute('data-lt29-max-canvas', '');
    canvas.setAttribute('aria-hidden', 'true');
    Object.assign(canvas.style, { ...FILL, inset: '0', opacity: '0' });
    holder.appendChild(canvas);
    let live = true;
    const id = motion.id;
    const made = createLtVolumeLayer29({
      canvas,
      scope,
      visible,
      gpu: chip,
      motion,
      band,
      size: { width, height },
      replaced: replaced === '' ? [] : replaced.split(' '),
      accent,
      movement,
      reduced,
      onPro() {
        if (live) setFailedFor(id);
      },
    });
    if (!made) {
      canvas.remove();
      setFailedFor(id);
      return;
    }
    const counted: LtVolumeLayer29 = {
      paint(at) {
        const mode = made.paint(at);
        canvas.dataset['lt29MaxDrawn'] = String(made.drawn);
        return mode;
      },
      get drawn() {
        return made.drawn;
      },
      dispose() {
        made.dispose();
      },
    };
    layer.current = counted;
    return () => {
      live = false;
      if (layer.current === counted) layer.current = null;
      made.dispose();
      canvas.remove();
    };
  }, [
    drawable,
    motion,
    band,
    replaced,
    width,
    height,
    scope,
    visible,
    chip,
    accent,
    movement,
    reduced,
    three,
  ]);
  if (!motion?.gpu || motion.gpu.length === 0 || tier !== 'max') return { element: null, layer };
  const reason = route.mode === 'max' && !band ? 'no-volumes' : route.reason;
  return {
    element: (
      <div
        aria-hidden="true"
        data-lt29-max-volume={drawable ? 'max' : 'pro'}
        data-lt29-max-reason={reason}
        style={FILL}
      >
        {drawable ? <div ref={stage} style={FILL} /> : null}
      </div>
    ),
    layer,
  };
}
