import type { Size } from '../../../../../shared/screens/scaling';
import { watchNativeParts } from '../../lower-third/max/native-parts-watch';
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

/** One binding per native pair. It follows visibility/layout events; only the existing show clock requests a frame. */
export function bindTransitionRework(
  options: ReworkBindingOptions,
  factory: (options: ReworkSurfaceOptions) => ReworkSurface | null = createTransitionReworkSurface,
): ReworkBinding | null {
  if (options.scope === 'operator' || !options.active) return null;
  bindings.get(options.host)?.dispose();
  const doc = options.host.ownerDocument;
  let disposed = false,
    failed = false,
    dirty = true;
  let surface: ReworkSurface | null = null;
  let reading: ReworkReadingRect[] = [],
    measuredWidth = 0,
    measuredHeight = 0;
  const invalidate = () => {
    dirty = true;
    for (const root of options.words()) invalidateReworkWordLayout(root);
  };
  const release = () => {
    surface?.dispose();
    surface = null;
  };
  const failure = () => {
    if (failed || disposed) return;
    failed = true;
    options.onFailure?.();
  };
  const visibility = () => {
    if (disposed || failed) return;
    if (doc.hidden || !options.visible) {
      release();
      return;
    }
    if (!surface)
      try {
        surface = factory({ ...options, visible: true, onFailure: failure });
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
  const unwatch = watchNativeParts(options.host, options.words(), invalidate);
  doc.addEventListener('visibilitychange', visibility);
  const binding: ReworkBinding = {
    paint(frame, progress, size) {
      if (disposed) return 'inactive';
      if (failed) return 'fallback';
      if (!surface || doc.hidden || !options.visible) return 'inactive';
      try {
        if (surface.paint(frame, progress, size, measure(size))) return 'painted';
      } catch {
        /* Native Fade survives a paint or browser-resource failure. */
      }
      failure();
      release();
      return 'fallback';
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      release();
      unwatch();
      doc.removeEventListener('visibilitychange', visibility);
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
