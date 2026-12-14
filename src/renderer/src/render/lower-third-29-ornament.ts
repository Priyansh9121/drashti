import type { Size } from '../../../shared/scaling';
import type { ReviewedShader } from '../../../shared/lower-third-29';
import {
  createOutputEffectSession,
  type OutputEffectBackend,
  type OutputEffectOptions,
  type OutputEffectSession,
} from './output-effect-session';

export interface ReviewedOrnamentHost {
  draw(frame: { p: number; turn?: number } | undefined): boolean;
  dispose(): void;
}
type BackendFactory = (canvas: HTMLCanvasElement) => OutputEffectBackend;
export type ReviewedBackendLoader = () => Promise<BackendFactory>;
const loadBackend: ReviewedBackendLoader = async () =>
  (await import('./output-effect-three')).createOutputEffectBackend;

/** A lazy, seeked ornament on the shared session; it owns no clock, frame loop or preview lease of its own. */
export function createReviewedOrnamentHost(
  options: OutputEffectOptions & { size: Size },
  shader: ReviewedShader,
  load: ReviewedBackendLoader = loadBackend,
): ReviewedOrnamentHost | null {
  if (
    options.scope === 'operator' ||
    !options.active ||
    !options.visible ||
    !options.gpu ||
    (options.scope === 'preview' && options.reducedPreview)
  )
    return null;
  let closed = false;
  let session: OutputEffectSession | null = null;
  let last: { p: number; turn?: number } | undefined;
  options.canvas.style.opacity = '0';
  const draw = (frame: typeof last): boolean => {
    if (closed) return false;
    last = frame;
    const drawn =
      frame !== undefined &&
      (session?.draw(shader, {
        progress: frame.p,
        size: options.size,
        ...(frame.turn !== undefined ? { turn: frame.turn } : {}),
      }) ??
        false);
    options.canvas.style.opacity = drawn ? '1' : '0';
    return drawn;
  };
  const dispose = () => {
    if (closed) return;
    closed = true;
    session?.dispose();
    session = null;
    last = undefined;
    options.canvas.style.opacity = '0';
  };
  void load()
    .then((factory) => {
      if (closed) return;
      session = createOutputEffectSession(options, factory);
      if (!session) {
        dispose();
        return;
      }
      draw(last);
    })
    .catch(() => {
      dispose();
    });
  return { draw, dispose };
}
