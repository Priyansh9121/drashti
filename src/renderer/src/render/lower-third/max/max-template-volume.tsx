import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import type { LowerThirdLiveOptions } from '../../../../../shared/lower-thirds/lifecycle/lower-third-live';
import type { TemplatePhase29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-clock';
import type { TemplateSceneFrame29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-scene-frame';
import type {
  TemplateDesign29,
  TemplateVolume29,
} from '../../../../../shared/lower-thirds/templates/lower-third-template-types';
import type { LtMotionPhase29 } from '../../../../../shared/lower-thirds/motion/kit/contract';
import type { MaxOrnamentSpec, OrnamentFrame } from '../../../../../shared/lower-thirds/volumes/max-ornament';
import {
  maxVolumeFrame29,
  maxVolumeRoute29,
  maxVolumeSpec29,
  type MaxVolumeAt29,
  type MaxVolumeFrameOf29,
  type MaxVolumeRoute29,
} from '../../../../../shared/lower-thirds/volumes/max-template-volume';
import type { Size } from '../../../../../shared/screens/scaling';
import type { MaxOrnamentGPUFrame } from './max-ornament-surface';
import {
  createOutputEffectSession,
  type OutputEffectBackend,
  type OutputEffectOptions,
} from '../../transition/big-moments/output-effect-session';
import { TemplateVectorPlane29 } from '../template/template-vector';
import { useReviewedEnvironment } from '../lower-third-environment';
import { useEffectsChip } from '../../warm-up/capability';
import { leaveThenRelease } from './gpu-release';
import {
  loadThreeBackends,
  threeBackendsNow,
  type ThreeBackends,
} from '../../transition/big-moments/three-effects';

export type MaxVolumeFactory29 = (
  canvas: HTMLCanvasElement,
  spec: MaxOrnamentSpec,
) => OutputEffectBackend<MaxOrnamentGPUFrame>;

/**
 * The three.js backend, once three-effects.ts has loaded it (sc-pstart, alpha.29): MaxTemplateVolumeLayer29 loads it
 * before it makes a host. Asked before, it throws, and the host shows its Pro version, as on any construction failure.
 */
const loadedMaxVolume: MaxVolumeFactory29 = (canvas, spec) => {
  const backends = threeBackendsNow();
  if (!backends) throw new Error('The GPU backend has not loaded.');
  return backends.createMaxOrnamentBackend(canvas, spec);
};

export interface MaxVolumeHost29 {
  /** Draws one frame on the GPU; 'pro' once it cannot (the caller shows its Pro version from then on). */
  paint(frame: OrnamentFrame, size: Size): 'max' | 'pro';
  /** Frames actually drawn (an unchanged frame is not drawn again). */
  readonly drawn: number;
  dispose(): void;
}

/**
 * The imperative host on the ONE shared output-effect session (its gate: no operator scope, visible, a chip, one
 * active operator preview per document) and trans-b's kernel backend. Nothing GPU is made before the gate passes;
 * on any failure (construction, shader, lost context) it reports 'pro' and frees everything (disposeOnClose).
 */
export function createMaxVolumeHost29(
  options: Pick<OutputEffectOptions, 'canvas' | 'scope' | 'visible' | 'gpu'> & {
    spec: MaxOrnamentSpec;
    /** The size it will be painted at, where that is known now. */
    size?: Size;
    onPro?: () => void;
  },
  factory: MaxVolumeFactory29 = loadedMaxVolume,
): MaxVolumeHost29 {
  let pro = false;
  let drawn = 0;
  let last = '';
  const fail = () => {
    if (pro) return;
    pro = true;
    options.onPro?.();
  };
  const session = createOutputEffectSession<MaxOrnamentGPUFrame>(
    {
      canvas: options.canvas,
      scope: options.scope,
      active: true,
      visible: options.visible,
      gpu: options.gpu,
      onFailure: fail,
    },
    (canvas) => {
      const { size } = options;
      // Its size before its context: sized after, each side makes the page wait for the chip, busy with its programs.
      if (size) canvas.width = Math.max(1, Math.round(size.width));
      if (size) canvas.height = Math.max(1, Math.round(size.height));
      return factory(canvas, options.spec);
    },
  );
  if (!session) fail();
  return {
    paint(frame, size) {
      if (pro || !session) return 'pro';
      const key = JSON.stringify([frame, size.width, size.height]);
      if (key === last) return 'max';
      if (!session.draw('max-ornament', { progress: 0, size, current: frame })) {
        fail();
        return 'pro';
      }
      last = key;
      drawn++;
      return 'max';
    },
    get drawn() {
      return drawn;
    },
    dispose() {
      session?.dispose();
    },
  };
}

/** A template clock's moment for its volumes: the phase's progress, or its loop's progress while held. */
export function templateVolumeAt29(
  phase: TemplatePhase29,
  frame: TemplateSceneFrame29,
  reduced: boolean,
): MaxVolumeAt29 {
  const { clock } = frame;
  return {
    phase,
    p: phase === 'hold' ? (clock.loopProgress ?? 1) : clock.progress,
    alpha: clock.alpha,
    reduced,
  };
}

/**
 * A Max template's kernel spec: its volumes in its reference box, in the look's accent, each resting at its anchor's
 * own z, as an item's volumes do (the templates' layer drew every anchor at z 0 before, B143).
 */
export function templateVolumeSpec29(design: TemplateDesign29, accent: string): MaxOrnamentSpec | null {
  const gpu = design.gpu;
  return gpu
    ? maxVolumeSpec29(design.id, gpu.sceneGraph, {
        reference: { width: design.scene.width, height: design.scene.height },
        accent,
        anchorDepth: true,
        seed: gpu.fixedSeed,
        triangleBudget: gpu.triangleBudget,
      })
    : null;
}

/**
 * A Max template's volume frame at its clock's moment. Its alpha is applied once, by the scene root's CSS opacity
 * (template-paint.ts), which this layer's canvas is inside, as the flat paint is: multiplied into each volume's
 * opacity again, the volumes would fade as alpha squared (B158).
 */
export function templateVolumeFrame29(
  spec: MaxOrnamentSpec,
  volumes: readonly TemplateVolume29[],
  phase: TemplatePhase29,
  frame: TemplateSceneFrame29,
  reduced: boolean,
): OrnamentFrame {
  return maxVolumeFrame29(spec, volumes, { ...templateVolumeAt29(phase, frame, reduced), alpha: 1 });
}

/** The backend's largest drawing buffer side (max-ornament-backend.ts refuses a larger frame). */
const MOST_PX = 8192;

/**
 * The drawing buffer for a template's volume canvas. The canvas covers the template's reference box, which the scene
 * stretches to the output canvas (unevenly on a 4:3 output, a 1024 x 768 preset). The kernel's fixed orthographic
 * camera fills a buffer of the bounds' own aspect exactly, so a buffer of the reference's aspect keeps every volume on
 * its flat source node and the reading floors; the output's own size would letterbox the volumes off them. At least
 * the output's resolution along both axes (16:9 is unchanged), at most the backend's limit.
 */
export function templateVolumeDrawSize29(canvas: Size, reference: Size): Size {
  const scale = Math.min(
    Math.max(canvas.width / reference.width, canvas.height / reference.height),
    MOST_PX / reference.width,
    MOST_PX / reference.height,
  );
  return { width: Math.round(reference.width * scale), height: Math.round(reference.height * scale) };
}

const SOURCE = 'data-lt29-max-source';

/**
 * A Max template's GPU layer (the scene's gpuLayer): its volumes on a canvas plus the automatic Pro version (the
 * vector plane) under the same reading grounds. While the GPU draws, each volume's own flat source node is hidden;
 * the other structural paint, the grounds and the words are untouched. Painted from the existing frame loop only:
 * `register` hands the caller a paint for each later frame (no second scheduler).
 */
export function MaxTemplateVolumeLayer29({
  design,
  accent,
  options,
  phase,
  frame,
  canvas,
  register,
}: {
  design: TemplateDesign29;
  accent: string;
  options: LowerThirdLiveOptions;
  phase: TemplatePhase29;
  frame: TemplateSceneFrame29;
  canvas: Size;
  register: (paint: ((frame: TemplateSceneFrame29) => void) | null) => void;
}): ReactElement {
  const environment = useReviewedEnvironment(true, false, options.movement);
  const [failed, setFailed] = useState(false);
  // three.js, loaded the first time a page needs it (three-effects.ts, sc-pstart): until then, where a host could draw,
  // this layer shows its Pro version, as before its host is made.
  const [three, setThree] = useState<ThreeBackends | null>(threeBackendsNow);
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const gpu = design.gpu;
  const spec = useMemo(() => templateVolumeSpec29(design, accent), [design, accent]);
  // The screens' own word on a graphics chip (render/lower-third/chipless.ts, as the output-effect transitions read it), subscribed:
  // told 'no chip' once this layer is up, it shows its Pro version at once. And a capable computer
  // (render/warm-up/capability.ts): a weak one plays the Pro version, its reason 'no-gpu' as without a chip.
  const chip = useEffectsChip();
  const route: MaxVolumeRoute29 = maxVolumeRoute29({
    gpu,
    tier: options.tier,
    movement: options.movement,
    reduced: options.reduced === true || environment.frozen,
    chip,
    scope: environment.scope,
    visible: environment.visible,
    failed: failed || (gpu !== null && spec === null),
  });
  const size = templateVolumeDrawSize29(canvas, design.scene);
  const now = useRef({ phase, frame, reduced: options.reduced === true, size });
  // Kept for the next frame loop paint; a child's layout effect runs before its parent's paint call.
  useLayoutEffect(() => {
    now.current = { phase, frame, reduced: options.reduced === true, size };
  });
  const show = useCallback(
    (mode: 'max' | 'pro') => {
      const root = wrap.current;
      if (!root) return;
      root.dataset['lt29MaxVolume'] = mode;
      const sources = new Set(gpu?.sceneGraph.map((volume) => volume.sourceNode));
      for (const part of root.querySelectorAll<SVGElement>('[data-lt29-target]')) {
        const id = part.dataset['lt29Target'];
        if (id === undefined || !sources.has(id)) continue;
        if (mode === 'max') {
          part.setAttribute('visibility', 'hidden');
          part.setAttribute(SOURCE, '');
        } else if (part.hasAttribute(SOURCE)) {
          part.removeAttribute('visibility');
          part.removeAttribute(SOURCE);
        }
      }
    },
    [gpu],
  );
  useLayoutEffect(() => {
    const holder = stage.current;
    if (route.mode !== 'max' || !spec || !gpu || !holder) {
      show('pro');
      return;
    }
    if (!three && environment.scope !== 'operator' && environment.visible && chip) {
      show('pro');
      let waiting = true;
      loadThreeBackends().then(
        (backends) => {
          if (waiting) setThree(backends);
        },
        () => {
          if (!waiting) return;
          show('pro');
          setFailed(true);
        },
      );
      return () => {
        waiting = false;
      };
    }
    // One fresh canvas per host: a disposed WebGL context is never reused (nor by a remount).
    const element = holder.ownerDocument.createElement('canvas');
    element.setAttribute('data-lt29-max-canvas', '');
    element.setAttribute('aria-hidden', 'true');
    Object.assign(element.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
    });
    holder.appendChild(element);
    let live = true;
    const host = createMaxVolumeHost29({
      canvas: element,
      spec,
      size: now.current.size,
      scope: environment.scope,
      visible: environment.visible,
      gpu: chip,
      onPro() {
        if (!live) return;
        show('pro');
        setFailed(true);
      },
    });
    let shown: 'max' | 'pro' | null = null;
    const paint = (next: TemplateSceneFrame29) => {
      const at = now.current;
      const mode = host.paint(
        templateVolumeFrame29(spec, gpu.sceneGraph, at.phase, next, at.reduced),
        at.size,
      );
      element.dataset['lt29MaxDrawn'] = String(host.drawn);
      if (mode !== shown) show(mode);
      shown = mode;
    };
    paint(now.current.frame);
    register(paint);
    return () => {
      live = false;
      register(null);
      // Its GPU context goes once frames without the canvas are on screen: at once, the hall drew one white frame.
      leaveThenRelease(element, () => host.dispose());
    };
  }, [route.mode, spec, gpu, environment.scope, environment.visible, chip, register, show, three]);
  return (
    <div
      ref={wrap}
      data-lt29-max-volume="pro"
      data-lt29-max-reason={route.reason}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      <TemplateVectorPlane29 scene={design.scene} />
      {route.mode === 'max' ? (
        <div ref={stage} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
      ) : null}
    </div>
  );
}

/**
 * The reusable entry for the reviewed-48 Max reworks (an LtMotion29 item's `gpu` volumes): one canvas, the item's own
 * volumes, painted by the caller's existing frame loop with (phase, ms). `reference` is the frame the volumes were
 * authored in (100 px per unit, origin at its centre, y up), e.g. the band in authored 1080p px. Returns null when
 * the item must show its Pro flat twin (no chip, Calm, reduced, operator, hidden, or a volume the kernel refuses).
 */
export function createLtMotionVolumeHost29(
  options: Pick<OutputEffectOptions, 'canvas' | 'scope' | 'visible' | 'gpu'> & {
    id: string;
    volumes: readonly TemplateVolume29[];
    reference: MaxVolumeFrameOf29;
    size?: Size;
    accent: string;
    /** The text and ground roles' colours (#rrggbb), for volumes and lights of those roles (else the Pro twin). */
    text?: string;
    ground?: string;
    movement: LowerThirdLiveOptions['movement'];
    reduced: boolean;
    seed?: number;
    triangleBudget?: number;
    /** Takeover: the outgoing item's volumes, in this item's frame (ltGpuShift29), which these remap from. */
    previous?: readonly TemplateVolume29[];
    onPro?: () => void;
  },
  factory: MaxVolumeFactory29 = loadedMaxVolume,
): {
  paint(
    phase: LtMotionPhase29,
    ms: number,
    lengths: { inMs: number; outMs: number; takeoverMs: number },
    size: Size,
    frame?: {
      /** This frame's takeover remap, where it is known only once the outgoing band is measured (else options'). */
      readonly previous?: readonly TemplateVolume29[] | undefined;
      /** This frame's colours (#rrggbb) by volume id, for its surface and its light (absent: its own). */
      readonly inks?: ReadonlyMap<string, { readonly fill?: string; readonly glow?: string }> | undefined;
    },
  ): 'max' | 'pro';
  /** Frames actually drawn (an unchanged frame is not drawn again). */
  readonly drawn: number;
  dispose(): void;
} | null {
  if (
    options.scope === 'operator' ||
    !options.visible ||
    !options.gpu ||
    options.reduced ||
    options.movement !== 'bold'
  )
    return null;
  const spec = maxVolumeSpec29(options.id, options.volumes, {
    reference: options.reference,
    accent: options.accent,
    colours: {
      ...(options.text === undefined ? {} : { text: options.text }),
      ...(options.ground === undefined ? {} : { ground: options.ground }),
    },
    // An item's anchors rest at their own z, as the templates' do (templateVolumeSpec29).
    anchorDepth: true,
    seed: options.seed ?? 29,
    triangleBudget: options.triangleBudget ?? 18000,
  });
  if (!spec) return null;
  const host = createMaxVolumeHost29({ ...options, spec }, factory);
  const progress = (ms: number, length: number) => (length > 0 ? Math.min(1, Math.max(0, ms / length)) : 1);
  return {
    paint(phase, ms, lengths, size, frame) {
      const lengthMs = phase === 'in' ? lengths.inMs : phase === 'out' ? lengths.outMs : lengths.takeoverMs;
      const from = frame?.previous ?? options.previous;
      const at: MaxVolumeAt29 =
        phase === 'still'
          ? { phase: 'hold', p: 1, loopMs: ms }
          : {
              phase,
              ...(phase === 'takeover' && from ? { previous: from } : {}),
              p: progress(ms, lengthMs),
              ms: Math.min(Math.max(0, ms), Math.max(0, lengthMs)),
              lengthMs,
            };
      const drawn = maxVolumeFrame29(spec, options.volumes, at);
      const inks = frame?.inks;
      return host.paint(
        inks && inks.size > 0
          ? {
              ...drawn,
              nodes: drawn.nodes.map((pose) => {
                const own = inks.get(pose.id);
                return own ? { ...pose, ...own } : pose;
              }),
            }
          : drawn,
        size,
      );
    },
    get drawn() {
      return host.drawn;
    },
    dispose() {
      host.dispose();
    },
  };
}
