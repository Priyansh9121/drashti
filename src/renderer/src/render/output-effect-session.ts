import type { Size } from '../../../shared/scaling';

export interface OutputEffectFrame {
  progress: number;
  size: Size;
  outgoing?: CanvasImageSource;
  incoming?: CanvasImageSource;
  turn?: number;
}
export interface OutputEffectBackend {
  draw: (shader: string, frame: OutputEffectFrame) => boolean;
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
}
export interface OutputEffectSession {
  draw(shader: string, frame: OutputEffectFrame): boolean;
  dispose(): void;
}
const previews = new WeakMap<Document, OutputEffectSession>();

/** No backend is constructed until a permitted, visible effect is actually playing. */
export function createOutputEffectSession(
  options: OutputEffectOptions,
  factory: (canvas: HTMLCanvasElement) => OutputEffectBackend,
): OutputEffectSession | null {
  if (
    options.scope === 'operator' ||
    !options.active ||
    !options.visible ||
    !options.gpu ||
    (options.scope === 'preview' && options.reducedPreview)
  )
    return null;
  const doc = options.canvas.ownerDocument;
  if (options.scope === 'preview') previews.get(doc)?.dispose();
  let backend: OutputEffectBackend;
  try {
    backend = factory(options.canvas);
  } catch {
    options.onFailure?.();
    return null;
  }
  let closed = false;
  const failed = () => {
    session.dispose();
    options.onFailure?.();
  };
  const lost = (event: Event) => {
    event.preventDefault();
    failed();
  };
  const session: OutputEffectSession = {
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
        /* Restore the native Fade on every unavailable/failed renderer. */
      }
      failed();
      return false;
    },
    dispose() {
      if (closed) return;
      closed = true;
      options.canvas.removeEventListener('webglcontextlost', lost);
      if (options.scope === 'preview' && previews.get(doc) === session) previews.delete(doc);
      backend.dispose();
    },
  };
  options.canvas.addEventListener('webglcontextlost', lost);
  if (options.scope === 'preview') previews.set(doc, session);
  return session;
}
