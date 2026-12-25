import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import type { LowerThirdTier } from '../../../../../shared/lower-thirds/designs/lower-third-choreographies';
import type { Movement } from '../../../../../shared/controls/looks';
import type { TemplateVolume29 } from '../../../../../shared/lower-thirds/templates/lower-third-template-types';
import {
  ltBandVolumes29,
  ltFromInkColours29,
  ltHasVolumes29,
  ltPreviousVolumes29,
  ltVolumeColours29,
  ltVolumeInks29,
  ltVolumeInkSources29,
  ltVolumeReplacedNodes29,
  ltVolumeRoute29,
  type LtBandVolumes29,
  type LtVolumeColours29,
  type LtVolumeInkSource29,
} from '../../../../../shared/lower-thirds/volumes/lt-max-volumes';
import type {
  LtBox29,
  LtMotion29,
  LtMotionPhase29,
  LtNode29,
  LtNodeFrame29,
} from '../../../../../shared/lower-thirds/motion/kit/contract';
import { ltTakeoverContext29, type LtMotionTargets29, type LtTakeoverShare29 } from './lt-motion-overlay-29';
import { maxEffectsAllowed } from '../../warm-up/capability';
import { leaveThenRelease } from '../max/gpu-release';
import { createLtMotionVolumeHost29, type MaxVolumeFactory29 } from '../max/max-template-volume';
import type { OutputEffectOptions } from '../../transition/big-moments/output-effect-session';
import {
  loadThreeBackends,
  threeBackendsNow,
  type ThreeBackends,
} from '../../transition/big-moments/three-effects';

/*
 * A reviewed-48 Max item's GPU volumes (an LtMotion29 with `gpu`) on the band, for LowerThirdView: maxk's reviewed host
 * (max-template-volume.tsx) on the ONE shared output-effect session and trans-b's kernel, its volumes placed on the
 * measured band (shared/lower-thirds/volumes/lt-max-volumes.ts). Drawn behind every reading ground (the contract's rule for `gpu`), so
 * under the panel and the item's overlay; painted only from the view's existing frame loop (no scheduler of its own).
 * While the volumes draw, the flat-twin nodes they stand in for are hidden (a part's dots and lights too where its
 * volume draws them: a point field, a light block); the Pro flat twin, with the same words, is everything else: no
 * chip, a failure, reduced or held, Calm, the operator window, a hidden window. The item's volumes are its own
 * gpuFor(box) (or its placed static gpu), in the look's accent, text and ground colours; a takeover remaps them from
 * the outgoing item's, moved into this band.
 */

export interface LtVolumePaint29 {
  /** The item's phase and ms now; null where it draws none (the reviewed item's own pose then, no volumes). */
  readonly owned: { readonly phase: LtMotionPhase29; readonly ms: number } | null;
  /** The item's overlay, whose flat-twin nodes the volumes stand in for while they draw. */
  readonly overlay: LtMotionTargets29 | null;
  /** The overlay's own opacity and move (a takeover's plate): the volumes go with them. */
  readonly alpha: number;
  readonly transform: string;
  /** The item's node paint this frame (its frame's nodes): a takeover's outgoing-look shares (fromInk) are read here. */
  readonly nodes?: readonly LtNodeFrame29[] | null | undefined;
}

export interface LtVolumeLayer29 {
  /** Draws this moment on the GPU; 'pro' once it cannot (its flat twin shows from then on). */
  paint(at: LtVolumePaint29): 'max' | 'pro';
  /** Frames actually drawn. */
  readonly drawn: number;
  /** Shows the flat twin again at once; the GPU stays until dispose (a layer leaving the page, gpu-release.ts). */
  leave(): void;
  /** Frees the GPU and shows the flat twin again. */
  dispose(): void;
}

/** What hides a flat-twin node while its volume draws (an attribute: the frame loop writes only paint). */
export const LT_VOLUME_SOURCE_29 = 'data-lt29-max-source';

/**
 * Each takeover's outgoing item, said by the outgoing picture (role 'from'), which knows it; the incoming picture's
 * layer reads it at its takeover's first frame, with the outgoing band the share has measured by then.
 */
const OUTGOING = new WeakMap<
  LtTakeoverShare29,
  { readonly motion: LtMotion29 | null; readonly colours: LtVolumeColours29 }
>();

/** A takeover's previous volumes: the outgoing item's on the outgoing band, moved into the incoming band (or null). */
export function ltTakeoverPrevious29(share: LtTakeoverShare29): readonly TemplateVolume29[] | null {
  const outgoing = OUTGOING.get(share)?.motion;
  const ctx = ltTakeoverContext29(share);
  return outgoing && ctx?.from ? ltPreviousVolumes29(outgoing, ctx.from, ctx.box) : null;
}

/**
 * A takeover's outgoing look's colours (accent, text, ground): the share's own (sc-ltv2's fromInks, the outgoing look
 * the view made the takeover with), the same the flat twin's outgoing parts fade from; else, for a share made without
 * one, what the outgoing picture said; null before either.
 */
export function ltTakeoverColours29(share: LtTakeoverShare29): LtVolumeColours29 | null {
  return ltFromInkColours29(share.fromInks) ?? OUTGOING.get(share)?.colours ?? null;
}

/** Says what a takeover's outgoing picture draws: its item (any) and its look's colours (the 'from' picture). */
export function ltSayTakeoverOutgoing29(
  share: LtTakeoverShare29,
  motion: LtMotion29 | null,
  colours: LtVolumeColours29,
): void {
  OUTGOING.set(share, { motion, colours });
}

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
    /** The text and ground roles' colours (#rrggbb): a volume or light of a role without one keeps the Pro twin. */
    colours?: LtVolumeColours29;
    movement: Movement;
    reduced: boolean;
    /** A takeover's previous volumes (ltTakeoverPrevious29), asked for at its frames until it has them. */
    previous?: () => readonly TemplateVolume29[] | null;
    /** A takeover's outgoing look's colours (ltTakeoverColours29), and where each volume's share of them is read. */
    outgoing?: () => LtVolumeColours29 | null;
    inks?: { readonly sources: readonly LtVolumeInkSource29[]; readonly outgoing: ReadonlySet<string> };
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
      size: options.size,
      accent: options.accent,
      ...(options.colours?.text === undefined ? {} : { text: options.colours.text }),
      ...(options.colours?.ground === undefined ? {} : { ground: options.colours.ground }),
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
  // Asked for at the takeover's frames until known (the outgoing band is measured by its own picture's commit).
  let previous: readonly TemplateVolume29[] | null = null;
  // The takeover's outgoing look, and each twin node's last said share of it (an absent node keeps its last paint).
  let outgoing: LtVolumeColours29 | null = null;
  const shares = new Map<string, number>();
  const own: LtVolumeColours29 = { accent: options.accent, ...options.colours };
  const inks = (nodes: readonly LtNodeFrame29[] | null | undefined) => {
    const sources = options.inks;
    outgoing ??= options.outgoing?.() ?? null;
    if (!sources || !outgoing) return undefined;
    for (const node of nodes ?? []) if (node.fromInk !== undefined) shares.set(node.id, node.fromInk);
    const from = outgoing;
    return ltVolumeInks29(
      sources.sources,
      (id) => shares.get(id) ?? (sources.outgoing.has(id) ? 1 : 0),
      own,
      from,
    );
  };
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
    paint({ owned, overlay, alpha, transform, nodes }) {
      if (overlay !== seen) {
        show(seen, false);
        seen = overlay;
      }
      const taking = owned?.phase === 'takeover';
      if (taking && !previous) previous = options.previous?.() ?? null;
      if (!taking) {
        // Asked afresh at a later takeover's frames: a host lives on across its picture's roles.
        previous = null;
        outgoing = null;
        shares.clear();
      }
      if (owned && mode === 'max')
        mode = host.paint(owned.phase, owned.ms, lengths, options.size, {
          previous: previous ?? undefined,
          inks: taking ? inks(nodes) : undefined,
        });
      const drawing = mode === 'max' && owned !== null;
      style(drawing ? (alpha >= 1 ? '' : String(Math.max(0, alpha))) : '0', drawing ? transform : '');
      // Hidden only while the volumes stand in for them: before the first owned frame, and after a failure, they show.
      show(overlay, drawing);
      return mode;
    },
    get drawn() {
      return host.drawn;
    },
    leave() {
      show(seen, false);
      seen = null;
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
  /** The shown look, for its text and ground colours (the accent above is its accent or the default). */
  look?: { readonly accent?: string | undefined; readonly text: string; readonly band: string } | null;
  /** In a takeover: this picture's role and the takeover's share. */
  takeover?: { readonly role: 'from' | 'to'; readonly share: LtTakeoverShare29 } | null;
}): { element: ReactElement | null; layer: { readonly current: LtVolumeLayer29 | null } } {
  const { motion, tier, box, scene, scope, visible, chip, movement, reduced, accent, look, takeover } = input;
  const layer = useRef<LtVolumeLayer29 | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  // A kernel failure (construction, shader, a lost context) keeps this item on its flat twin for this picture.
  const [failedFor, setFailedFor] = useState<string | null>(null);
  // three.js, loaded the first time a page needs it (three-effects.ts, sc-pstart): until then no host is made, so the
  // flat twin shows, as before the first host; a failed load is a kernel failure.
  const [three, setThree] = useState<ThreeBackends | null>(threeBackendsNow);
  const band = useMemo(() => (motion && box ? ltBandVolumes29(motion, box) : null), [motion, box]);
  // By content, like the nodes below: the look is a new object whenever the layer is.
  const colours = look ? ltVolumeColours29(look, accent) : {};
  const ink = colours.accent ?? accent;
  const text = colours.text ?? '';
  const ground = colours.ground ?? '';
  const share = takeover?.share ?? null;
  const role = takeover?.role ?? null;
  // The outgoing picture says what it draws, for the incoming one's takeover remap.
  useLayoutEffect(() => {
    if (share && role === 'from')
      ltSayTakeoverOutgoing29(share, motion, {
        accent: ink,
        ...(text === '' ? {} : { text }),
        ...(ground === '' ? {} : { ground }),
      });
  }, [share, role, motion, ink, text, ground]);
  // By content: the view draws its scene again each render, and a new list must not make a new host.
  const replaced = band && scene ? ltVolumeReplacedNodes29(scene, band.volumes).join(' ') : '';
  // The latest scene, for a takeover's ink sources when the host is made (its node ids are `replaced`'s, by content).
  const latestScene = useRef(scene);
  // The picture's takeover now (its role and share), read at the host's frames: a role that changes (this picture
  // taken off: 'from') never makes the host again, so the picture keeps one GPU context and its linked programs for
  // its whole life (sc-takeover's GL probe: taken off, it made a new context and linked four programs in the Take's own
  // task, only to play its exit).
  const latestTakeover = useRef({ share, role });
  useLayoutEffect(() => {
    latestScene.current = scene;
    latestTakeover.current = { share, role };
  });
  const route = ltVolumeRoute29({
    volumes: ltHasVolumes29(motion),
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
      accent: ink,
      colours: {
        ...(text === '' ? {} : { text }),
        ...(ground === '' ? {} : { ground }),
      },
      movement,
      reduced,
      // Asked only at the takeover's frames, which only the incoming picture ('to') plays.
      previous: () => {
        const now = latestTakeover.current;
        return now.share && now.role === 'to' ? ltTakeoverPrevious29(now.share) : null;
      },
      outgoing: () => {
        const now = latestTakeover.current;
        return now.share && now.role === 'to' ? ltTakeoverColours29(now.share) : null;
      },
      ...(latestScene.current ? { inks: ltVolumeInkSources29(latestScene.current, band.volumes) } : {}),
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
      leave() {
        made.leave();
      },
      dispose() {
        made.dispose();
      },
    };
    layer.current = counted;
    return () => {
      live = false;
      if (layer.current === counted) layer.current = null;
      // The flat twin back at once; the GPU context once frames without the canvas are on screen (gpu-release.ts).
      made.leave();
      leaveThenRelease(canvas, () => made.dispose());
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
    ink,
    text,
    ground,
    movement,
    reduced,
    three,
  ]);
  if (!ltHasVolumes29(motion) || tier !== 'max') return { element: null, layer };
  const reason = route.mode === 'max' && !band ? 'no-volumes' : route.reason;
  return {
    element: (
      <div
        aria-hidden="true"
        data-lt29-max-volume={drawable ? 'max' : 'pro'}
        data-lt29-max-reason={reason}
        data-lt29-max-volumes={band?.volumes.length ?? 0}
        style={FILL}
      >
        {drawable ? <div ref={stage} style={FILL} /> : null}
      </div>
    ),
    layer,
  };
}
