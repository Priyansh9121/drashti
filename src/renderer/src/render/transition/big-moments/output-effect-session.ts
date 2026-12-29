import type { Size } from '../../../../../shared/screens/scaling';
import { maxEffectsAllowed } from '../../warm-up/capability';

export interface OutputEffectFrame {
  /** The binding already drew these exact immutable native snapshots on this canvas. Lifecycle checks still run. */
  reuseSnapshot?: boolean;
  progress: number;
  /** The clock of a change of "Water, glass and light" (transitions-phase2.ts hallClock). */
  clock?: number;
  /** How long the whole change takes, where what is drawn goes by it: a short one has less in it. */
  durationMs?: number;
  size: Size;
  outgoing?: CanvasImageSource;
  incoming?: CanvasImageSource;
  /** Native outgoing words, only when a letter portal needs its actual glyph shape. */
  shape?: CanvasImageSource;
  outgoingBackground?: CanvasImageSource;
  incomingBackground?: CanvasImageSource;
  turn?: number;
}
export interface OutputEffectBackend<F extends OutputEffectFrame = OutputEffectFrame> {
  draw: (shader: string, frame: F) => boolean;
  /** Whether the chip has made this one's drawing: the first call asks for it, made beside the page (changes-ahead.ts). */
  ready?: (shader: string) => boolean;
  dispose: () => void;
}
export interface OutputEffectOptions {
  canvas: HTMLCanvasElement;
  scope: 'output' | 'preview' | 'operator';
  active: boolean;
  visible: boolean;
  gpu: boolean;
  reducedPreview?: boolean;
  onFailure?: () => void;
  onStop?: (reason: 'closed' | 'superseded' | 'failed') => void;
}
export interface OutputEffectSession<F extends OutputEffectFrame = OutputEffectFrame> {
  draw(shader: string, frame: F): boolean;
  dispose(): void;
}
type StopReason = 'closed' | 'superseded' | 'failed';
const previews = new WeakMap<Document, { stop: (reason: StopReason) => void }>();

/**
 * No backend is constructed until a permitted, visible effect is actually playing. Every one of them is a Max effect,
 * so none is made on a computer that is not capable (render/warm-up/capability.ts, sc-plow): its caller shows the Pro version
 * or the Fade, as it does without a graphics chip.
 */
export function createOutputEffectSession<F extends OutputEffectFrame = OutputEffectFrame>(
  options: OutputEffectOptions,
  factory: (canvas: HTMLCanvasElement) => OutputEffectBackend<F>,
): OutputEffectSession<F> | null {
  if (
    options.scope === 'operator' ||
    !options.active ||
    !options.visible ||
    !options.gpu ||
    (options.scope === 'preview' && options.reducedPreview) ||
    !maxEffectsAllowed()
  )
    return null;
  const doc = options.canvas.ownerDocument;
  if (options.scope === 'preview') previews.get(doc)?.stop('superseded');
  let backend: OutputEffectBackend<F>;
  try {
    backend = factory(options.canvas);
  } catch {
    options.onStop?.('failed');
    options.onFailure?.();
    return null;
  }
  let closed = false;
  const stop = (reason: StopReason) => {
    if (closed) return;
    closed = true;
    options.canvas.removeEventListener('webglcontextlost', lost);
    options.canvas.removeEventListener('contextlost', failed);
    if (options.scope === 'preview' && previews.get(doc)?.stop === stop) previews.delete(doc);
    try {
      backend.dispose();
    } catch {
      /* A lost context can fail during release; the caller must still switch to its native fallback. */
    }
    options.onStop?.(reason);
  };
  const failed = () => {
    stop('failed');
    options.onFailure?.();
  };
  const lost = (event: Event) => {
    event.preventDefault();
    failed();
  };
  const session: OutputEffectSession<F> = {
    draw(shader, frame) {
      if (closed) return false;
      if (
        !Number.isFinite(frame.progress) ||
        !Number.isFinite(frame.size.width) ||
        !Number.isFinite(frame.size.height) ||
        frame.size.width <= 0 ||
        frame.size.height <= 0
      ) {
        failed();
        return false;
      }
      try {
        if (backend.draw(shader, frame)) return true;
      } catch {
        /* The caller chooses the transition Fade or the Max LT's animated Pro version. */
      }
      failed();
      return false;
    },
    dispose() {
      stop('closed');
    },
  };
  options.canvas.addEventListener('webglcontextlost', lost);
  // With a 2D canvas the pictures it is drawn from are emptied too: given back, it would draw nothing over hidden slides.
  options.canvas.addEventListener('contextlost', failed);
  if (options.scope === 'preview') previews.set(doc, { stop });
  return session;
}
