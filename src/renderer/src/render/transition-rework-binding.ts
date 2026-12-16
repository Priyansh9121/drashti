import type { Size } from '../../../shared/scaling';
import type { ReworkReadingRect, TransitionReworkPaint } from './transition-rework-types';
import { invalidateReworkWordLayout } from './transition-rework-word-paint';
import {
  createTransitionReworkSurface,
  type ReworkSurface,
  type ReworkSurfaceOptions,
} from './transition-rework-surface';

export interface ReworkBindingOptions extends ReworkSurfaceOptions {
  host: HTMLDivElement;
  size: Size;
  words: () => readonly HTMLElement[];
  /**
   * Called once when the binding must draw again after it gave its own surface back (its page hidden, a preview out of
   * view). A GPU scene's release loses that canvas's context for good (transition-rework-backend forces it lost), so
   * the caller mounts a fresh canvas and binds again, rather than the binding failing on the spent one.
   */
  onCanvasSpent?: () => void;
}
export interface ReworkBinding {
  paint(frame: TransitionReworkPaint, progress: number, size: Size): 'painted' | 'inactive' | 'fallback';
  dispose(): void;
}
const bindings = new WeakMap<HTMLDivElement, ReworkBinding>();
export function transitionEffectPageScope(doc: Document): 'output' | 'operator' {
  return doc.body.classList.contains('output') && !doc.body.classList.contains('stage-display')
    ? 'output'
    : 'operator';
}
const withoutPaint = (style: string) =>
  style
    .split(';')
    .map((declaration) => declaration.trim())
    .filter(
      (declaration) =>
        declaration &&
        !/^(?:opacity|transform|transform-origin|clip-path|mask|z-index)\s*:/u.test(declaration),
    )
    .join(';');

/** One binding per native pair. It follows visibility/layout events; only the existing show clock requests a frame. */
export function bindTransitionRework(
  options: ReworkBindingOptions,
  factory: (options: ReworkSurfaceOptions) => ReworkSurface | null = createTransitionReworkSurface,
): ReworkBinding | null {
  if (
    options.scope === 'operator' ||
    !options.active ||
    (options.scope === 'preview' && options.reducedPreview)
  )
    return null;
  bindings.get(options.host)?.dispose();
  const doc = options.host.ownerDocument;
  let disposed = false,
    failed = false,
    superseded = false,
    dirty = true,
    spent = false,
    asked = false;
  let intersecting = options.scope !== 'preview' || typeof IntersectionObserver === 'undefined';
  let surface: ReworkSurface | null = null;
  const isSuperseded = () => superseded;
  let reading: ReworkReadingRect[] = [],
    measuredWidth = 0,
    measuredHeight = 0;
  const invalidate = () => {
    dirty = true;
    for (const root of options.words()) invalidateReworkWordLayout(root);
  };
  const release = () => {
    const old = surface;
    surface = null;
    if (!old) return;
    // Its canvas never draws again: a GPU scene's backend forces that context lost.
    spent = true;
    old.dispose();
  };
  const failure = () => {
    if (failed || disposed) return;
    failed = true;
    options.onFailure?.();
  };
  const visibility = () => {
    if (disposed || failed || superseded) return;
    if (doc.hidden || !options.visible || !intersecting) {
      release();
      return;
    }
    if (!surface && spent && options.onCanvasSpent) {
      // Shown again after our own release: ask once for a fresh canvas. Only a real loss or a failed creation fails.
      if (!asked) {
        asked = true;
        options.onCanvasSpent();
      }
    } else if (!surface)
      try {
        surface = factory({
          ...options,
          visible: true,
          onFailure: failure,
          onStop(reason) {
            if (reason === 'superseded') {
              superseded = true;
              options.onStop?.(reason);
            }
          },
        });
      } catch {
        failure();
      }
    dirty = true;
  };
  const measure = (size: Size) => {
    if (!dirty && measuredWidth === size.width && measuredHeight === size.height) return reading;
    dirty = false;
    measuredWidth = size.width;
    measuredHeight = size.height;
    reading = [];
    const bounds = options.host.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return reading;
    const sx = size.width / bounds.width,
      sy = size.height / bounds.height;
    const range = doc.createRange();
    for (const root of options.words()) {
      const walker = doc.createTreeWalker(
        root,
        4 /* SHOW_TEXT: native glyph/run line boxes, never full container rectangles. */,
      );
      for (let text = walker.nextNode(); text; text = walker.nextNode()) {
        if (!text.textContent?.trim()) continue;
        range.selectNodeContents(text);
        for (const rect of range.getClientRects())
          if (rect.width > 0 && rect.height > 0)
            reading.push({
              x: (rect.left - bounds.left) * sx,
              y: (rect.top - bounds.top) * sy,
              width: rect.width * sx,
              height: rect.height * sy,
            });
      }
    }
    return reading;
  };
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(invalidate);
  resize?.observe(options.host);
  const mutations =
    typeof MutationObserver === 'undefined'
      ? null
      : new MutationObserver((records) => {
          if (
            records.some(
              (record) =>
                record.type !== 'attributes' ||
                record.attributeName !== 'style' ||
                withoutPaint(record.oldValue ?? '') !==
                  withoutPaint((record.target as Element).getAttribute('style') ?? ''),
            )
          )
            invalidate();
        });
  for (const root of options.words())
    mutations?.observe(root, {
      childList: true,
      characterData: true,
      subtree: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['style', 'class', 'data-fit'],
    });
  const intersection =
    options.scope === 'preview' && typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          const entry = entries.find((row) => row.target === options.host);
          if (entry) {
            intersecting = entry.isIntersecting;
            visibility();
          }
        })
      : null;
  intersection?.observe(options.host);
  doc.addEventListener('visibilitychange', visibility);
  doc.fonts.addEventListener('loadingdone', invalidate);
  const binding: ReworkBinding = {
    paint(frame, progress, size) {
      if (disposed || superseded) return 'inactive';
      if (failed) return 'fallback';
      if (!surface || doc.hidden || !options.visible || !intersecting) return 'inactive';
      try {
        const painted = surface.paint(frame, progress, size, measure(size));
        // A surface still loading its GPU backend (sc-pstart) draws nothing yet, as before there was one.
        if (painted === 'pending') return 'inactive';
        if (painted) return 'painted';
      } catch {
        /* Native Fade survives a paint or browser-resource failure. */
      }
      if (isSuperseded()) return 'inactive';
      failure();
      release();
      return 'fallback';
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      release();
      resize?.disconnect();
      mutations?.disconnect();
      intersection?.disconnect();
      doc.removeEventListener('visibilitychange', visibility);
      doc.fonts.removeEventListener('loadingdone', invalidate);
      if (bindings.get(options.host) === binding) bindings.delete(options.host);
    },
  };
  bindings.set(options.host, binding);
  visibility();
  return binding;
}
export function paintBoundTransitionRework(
  host: HTMLDivElement,
  frame: TransitionReworkPaint,
  progress: number,
  size: Size,
): 'painted' | 'inactive' | 'fallback' {
  return bindings.get(host)?.paint(frame, progress, size) ?? 'inactive';
}
