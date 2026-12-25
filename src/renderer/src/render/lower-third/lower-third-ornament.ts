import type { Size } from '../../../../shared/screens/scaling';
import type { ReviewedShader } from '../../../../shared/lower-thirds/lower-third';
import {
  createOutputEffectSession,
  type OutputEffectBackend,
  type OutputEffectOptions,
  type OutputEffectSession,
} from '../transition/big-moments/output-effect-session';

export interface ReviewedOrnamentHost {
  draw(frame: { p: number; turn?: number } | undefined): boolean;
  resize(size: Size): void;
  dispose(): void;
}
type BackendFactory = (canvas: HTMLCanvasElement) => OutputEffectBackend;
export type ReviewedBackendLoader = () => Promise<BackendFactory>;
const loadBackend: ReviewedBackendLoader = async () =>
  (await import('../transition/big-moments/output-effect-three')).createOutputEffectBackend;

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
    (options.scope === 'preview' && options.reducedPreview) ||
    ![options.size.width, options.size.height].every((n) => Number.isFinite(n) && n > 0)
  )
    return null;
  let closed = false;
  const isClosed = () => closed;
  let session: OutputEffectSession | null = null;
  let backend: OutputEffectBackend | null = null;
  let size = { ...options.size };
  let last: { p: number; turn?: number } | undefined;
  options.canvas.style.opacity = '0';
  const draw = (frame: typeof last): boolean => {
    if (closed) return false;
    last = frame;
    const drawn =
      frame !== undefined &&
      backend !== null &&
      (session?.draw(shader, {
        progress: frame.p,
        size,
        ...(frame.turn !== undefined ? { turn: frame.turn } : {}),
      }) ??
        false);
    options.canvas.style.opacity = drawn ? '1' : '0';
    return drawn;
  };
  const release = () => {
    if (closed) return;
    closed = true;
    const actual = backend;
    backend = null;
    last = undefined;
    options.canvas.style.opacity = '0';
    actual?.dispose();
  };
  // Reserve the PRODUCER'S shared document lease now. The proxy owns no graphics context. If any newer preview
  // replaces it while import is pending, its disposal closes this host before a real backend can be constructed.
  session = createOutputEffectSession(options, () => ({
    draw: (key, frame) => backend?.draw(key, frame) ?? false,
    dispose: release,
  }));
  if (!session) {
    release();
    return null;
  }
  const dispose = () => {
    session?.dispose();
    session = null;
    release();
  };
  const resize = (next: Size) => {
    if (closed) return;
    if (![next.width, next.height].every((n) => Number.isFinite(n) && n > 0)) {
      dispose();
      return;
    }
    size = { ...next };
  };
  void load()
    .then((factory) => {
      if (isClosed()) return;
      const actual = factory(options.canvas);
      if (isClosed()) {
        actual.dispose();
        return;
      }
      backend = actual;
      draw(last);
    })
    .catch(() => {
      if (!closed) options.onFailure?.();
      dispose();
    });
  return { draw, resize, dispose };
}
