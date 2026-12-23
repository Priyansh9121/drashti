import { nativeTextureSize30 } from './native-texture-size30';
import { isBigMoment30 } from '../../../shared/big-moments30';
import { createLineDrawingBackend30 } from './line-drawing30';
import { createLetterPortalBackend30 } from './letter-portal30';
import { createPhotoTunnelBackend30 } from './photo-tunnel30';
import { createGoldDustBackend30 } from './gold-dust30';
import { createWhirlwindBackend31, WHIRLWIND_WAITS31 } from './whirlwind31';
import type { Size } from '../../../shared/scaling';
import type {
  Phase2TransitionKind,
  TransitionTextureEffect,
} from '../../../shared/phase2-transition-registry';
import {
  createOutputEffectSession,
  type OutputEffectBackend,
  type OutputEffectOptions,
  type OutputEffectSession,
} from './output-effect-session';
import { loadThreeBackends, threeBackendsNow } from './three-effects';
import type { nativePartTexture as NativePartTextureCapture } from './native-part-texture';
const nativePartTexture: typeof NativePartTextureCapture = async (...args) =>
  (await import('./native-part-texture')).nativePartTexture(...args);

export interface ShaderBindingOptions extends OutputEffectOptions {
  host: HTMLDivElement;
  kind: Phase2TransitionKind;
  shader: TransitionTextureEffect;
  size: Size;
  incoming: () => readonly HTMLElement[];
  outgoing: () => readonly HTMLElement[];
  outgoingShape?: () => readonly HTMLElement[];
  incomingBackground?: () => readonly HTMLElement[];
  outgoingBackground?: () => readonly HTMLElement[];
  onCaptureFailure?: () => void;
  /**
   * Asked to draw again after it gave this canvas's context back (its words settled and it was sought back, or its page
   * was hidden and shown again mid-run). A released context never draws again, so the caller mounts a fresh canvas and
   * binds again; until then the Fade. Never a failure: only a real loss or a failed creation is.
   */
  onCanvasSpent?: () => void;
}
export interface TransitionShaderBinding {
  paint(
    progress: number,
    wordProgress: number,
    size: Size,
  ): 'painted' | 'pending' | 'inactive' | 'fallback' | 'settled';
  dispose(): void;
}
const bindings = new WeakMap<HTMLDivElement, TransitionShaderBinding>();
const withoutPaint = (value: string) =>
  value
    .split(';')
    .map((part) => part.trim())
    .filter(
      (part) => part && !/^(?:opacity|transform|transform-origin|clip-path|mask|z-index)\s*:/u.test(part),
    )
    .join(';');

/**
 * A native pair becomes two textures. The existing output clock is the only source of motion time. With no `factory`,
 * the three.js backend, loaded the first time a binding needs it (three-effects.ts, sc-pstart): until then the binding
 * is pending, as while its pictures are captured.
 */
export function bindTransitionShader(
  options: ShaderBindingOptions,
  capture: typeof nativePartTexture = nativePartTexture,
  factory?: (canvas: HTMLCanvasElement) => OutputEffectBackend,
): TransitionShaderBinding | null {
  const nativeMoment = isBigMoment30(options.shader);
  const doc = options.host.ownerDocument;
  if (
    options.scope === 'operator' ||
    !options.active ||
    !options.visible ||
    !options.gpu ||
    (options.scope === 'preview' && options.reducedPreview)
  )
    return null;
  bindings.get(options.host)?.dispose();
  let disposed = false,
    failed = false,
    superseded = false,
    dirty = true,
    spent = false,
    asked = false;
  let intersecting = options.scope !== 'preview' || typeof IntersectionObserver === 'undefined';
  let controller: AbortController | null = null;
  let generation = 0;
  let pending = false;
  let nativePaintKey: readonly unknown[] | null = null;
  let pendingSize: Size | null = null;
  let pendingPixels: Size | null = null;
  let pendingLayoutDensity: number | null = null;
  let images: {
    layoutDensity: number;
    pixels: Size;
    incoming: HTMLCanvasElement;
    outgoing: HTMLCanvasElement;
    size: Size;
    shape: HTMLCanvasElement | undefined;
    incomingBackground: HTMLCanvasElement | undefined;
    outgoingBackground: HTMLCanvasElement | undefined;
  } | null = null;
  let session: OutputEffectSession | null = null;
  let last: { progress: number; wordProgress: number; size: Size } | null = null;
  /** Where it was first asked to draw, and where Whirlwind began, if it had to wait for its pictures. */
  let first: number | null = null,
    from = 0;
  const roots = () => [...options.incoming(), ...options.outgoing()];
  const restore = () => {
    options.canvas.style.display = 'none';
    if (
      nativeMoment &&
      options.shader !== 'gold-dust' &&
      options.shader !== 'letter-portal' &&
      options.shader !== 'photo-tunnel' &&
      options.shader !== 'line-drawing' &&
      options.shader !== 'whirlwind'
    )
      return;
    const p = Math.min(1, Math.max(0, last?.progress ?? 0));
    const alpha = (last?.wordProgress ?? 0) >= 1 ? 1 : p * p * (3 - 2 * p);
    for (const root of options.incoming()) root.style.opacity = String(alpha);
    for (const root of options.outgoing()) root.style.opacity = String(1 - alpha);
  };
  const release = () => {
    nativePaintKey = null;
    const previous = session;
    session = null;
    if (previous) {
      previous.dispose();
      // Its backend's release loses this canvas's context for good (output-effect-three).
      spent = true;
    }
    restore();
  };
  const stopCapture = () => {
    nativePaintKey = null;
    generation++;
    controller?.abort();
    controller = null;
    pending = false;
    pendingSize = null;
    pendingLayoutDensity = null;
    images = null;
  };
  const failure = (reason: 'capture' | 'gpu' = 'gpu') => {
    if (disposed || failed || superseded) return;
    failed = true;
    stopCapture();
    release();
    (reason === 'capture' ? (options.onCaptureFailure ?? options.onFailure) : options.onFailure)?.();
  };
  const invalidate = () => {
    dirty = true;
  };
  const visible = () => !doc.hidden && options.visible && intersecting;
  const visibility = () => {
    if (!visible()) {
      stopCapture();
      release();
      dirty = true;
    }
  };
  const pixelsFor = (size: Size) =>
    nativeTextureSize30(size, options.host.getBoundingClientRect(), doc.defaultView?.devicePixelRatio ?? 1);
  const request = (size: Size, pixels: Size, layoutDensity: number) => {
    stopCapture();
    pending = true;
    pendingSize = size;
    pendingPixels = pixels;
    pendingLayoutDensity = layoutDensity;
    dirty = false;
    controller = new AbortController();
    const signal = controller.signal,
      requested = generation;
    Promise.all([
      capture(options.outgoing(), size, signal, false, nativeMoment ? pixels : 1),
      capture(options.incoming(), size, signal, false, nativeMoment ? pixels : 1),
      options.outgoingShape
        ? capture(
            options.outgoingShape(),
            size,
            signal,
            false,
            Math.min(4, 4096 / size.width, 2304 / size.height),
          )
        : Promise.resolve(undefined),
      options.incomingBackground
        ? capture(options.incomingBackground(), size, signal, true, nativeMoment ? pixels : 1)
        : Promise.resolve(undefined),
      options.outgoingBackground
        ? capture(options.outgoingBackground(), size, signal, true, nativeMoment ? pixels : 1)
        : Promise.resolve(undefined),
    ]).then(
      ([outgoing, incoming, shape, incomingBackground, outgoingBackground]) => {
        if (disposed || signal.aborted || requested !== generation || failed || superseded) return;
        pending = false;
        images = {
          outgoing,
          incoming,
          size,
          pixels,
          layoutDensity,
          shape,
          incomingBackground,
          outgoingBackground,
        };
        // Decode completion may draw the last supplied clock value; it never invents a time or schedules a loop.
        if (last) binding.paint(last.progress, last.wordProgress, last.size);
      },
      () => {
        if (!signal.aborted && requested === generation) failure('capture');
      },
    );
  };
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(invalidate);
  resize?.observe(options.host);
  const mutations =
    typeof MutationObserver === 'undefined'
      ? null
      : new MutationObserver((records) => {
          // A Big moment flies the two pictures it took: a Timer's next second is not a reason to take them again,
          // which held every piece still until they came. Its digits are right again as the slide lands.
          if (nativeMoment && images) return;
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
  for (const root of roots())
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
          const row = entries.find((entry) => entry.target === options.host);
          if (row) {
            intersecting = row.isIntersecting;
            visibility();
          }
        })
      : null;
  intersection?.observe(options.host);
  doc.addEventListener('visibilitychange', visibility);
  doc.fonts.addEventListener('loadingdone', invalidate);
  const binding: TransitionShaderBinding = {
    paint(progress, wordProgress, size) {
      last = { progress, wordProgress, size };
      first ??= progress;
      if (disposed || superseded || !visible()) return 'inactive';
      if (failed) return 'fallback';
      if ((nativeMoment ? progress : wordProgress) >= 1) {
        if (pending || progress >= 1) stopCapture();
        release();
        return 'settled';
      }
      if (spent) {
        if (!asked) {
          asked = true;
          options.onCanvasSpent?.();
        }
        return 'pending';
      }
      const ratio = doc.defaultView?.devicePixelRatio ?? 1;
      const layoutDensity = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
      const pixels = nativeMoment ? pixelsFor(size) : size;
      if (
        dirty ||
        (pending
          ? pendingSize?.width !== size.width || pendingSize.height !== size.height
          : images?.size.width !== size.width || images.size.height !== size.height) ||
        (nativeMoment &&
          (pending
            ? pendingPixels?.width !== pixels.width || pendingPixels.height !== pixels.height
            : images?.pixels.width !== pixels.width || images.pixels.height !== pixels.height)) ||
        (pending ? pendingLayoutDensity !== layoutDensity : images?.layoutDensity !== layoutDensity)
      )
        request(size, pixels, layoutDensity);
      if (!images) return 'pending';
      const make =
        factory ??
        (nativeMoment
          ? options.shader === 'photo-tunnel'
            ? createPhotoTunnelBackend30
            : options.shader === 'letter-portal'
              ? createLetterPortalBackend30
              : options.shader === 'line-drawing'
                ? createLineDrawingBackend30
                : options.shader === 'whirlwind'
                  ? createWhirlwindBackend31
                  : createGoldDustBackend30
          : threeBackendsNow()?.createOutputEffectBackend);
      if (!make) return 'pending';
      // Ready a little late, Whirlwind still begins at its beginning (the slide whole, then the crack), and ends when it
      // should. Sought back before that, it is on the clock's own time again.
      if (!session)
        from =
          options.shader === 'whirlwind' && progress > first && progress <= WHIRLWIND_WAITS31 ? progress : 0;
      else if (progress < from) from = 0;
      session ??= createOutputEffectSession(
        {
          ...options,
          visible: true,
          onFailure: failure,
          onStop(reason) {
            if (reason === 'superseded') {
              superseded = true;
              stopCapture();
              restore();
              options.onStop?.(reason);
            }
          },
        },
        make,
      );
      if (!session) {
        failure();
        return 'fallback';
      }
      // Only native captures are immutable. Legacy sources may be live video even when their
      // object identity is stable; they always draw. Keep session/backend lifecycle checks live.
      const nativeKey = nativeMoment
        ? [
            generation,
            progress,
            images.pixels.width,
            images.pixels.height,
            session,
            images.outgoing,
            images.incoming,
            images.shape,
            images.incomingBackground,
            images.outgoingBackground,
          ]
        : null;
      const reuseSnapshot =
        !!nativeKey &&
        options.canvas.width === images.pixels.width &&
        options.canvas.height === images.pixels.height &&
        nativePaintKey?.every((value, index) => value === nativeKey[index]) === true;
      if (
        !session.draw(options.shader, {
          progress: nativeMoment ? (progress - from) / (1 - from) : wordProgress,
          ...(nativeMoment ? { reuseSnapshot } : {}),
          size: nativeMoment ? images.pixels : size,
          outgoing: images.outgoing,
          incoming: images.incoming,
          ...(images.shape ? { shape: images.shape } : {}),
          incomingBackground: images.incomingBackground,
          outgoingBackground: images.outgoingBackground,
        })
      ) {
        failure();
        return 'fallback';
      }
      nativePaintKey = nativeKey;
      options.canvas.style.display = '';
      if (
        !nativeMoment ||
        options.shader === 'gold-dust' ||
        options.shader === 'letter-portal' ||
        options.shader === 'photo-tunnel' ||
        options.shader === 'line-drawing' ||
        options.shader === 'whirlwind'
      )
        for (const root of roots()) root.style.opacity = '0';
      return 'painted';
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stopCapture();
      release();
      resize?.disconnect();
      mutations?.disconnect();
      intersection?.disconnect();
      doc.removeEventListener('visibilitychange', visibility);
      doc.fonts.removeEventListener('loadingdone', invalidate);
      options.canvas.removeEventListener('contextrestored', restored);
      if (bindings.get(options.host) === binding) bindings.delete(options.host);
    },
  };
  const restored = () => {
    nativePaintKey = null;
    if (last) binding.paint(last.progress, last.wordProgress, last.size);
  };
  if (nativeMoment) options.canvas.addEventListener('contextrestored', restored);
  bindings.set(options.host, binding);
  // Its load ending may draw the last supplied clock value, as a capture's does; a failed load fails the effect.
  if (!factory && !nativeMoment && !threeBackendsNow())
    loadThreeBackends().then(
      () => {
        if (last && images) binding.paint(last.progress, last.wordProgress, last.size);
      },
      () => failure(),
    );
  return binding;
}
export function paintBoundTransitionShader(
  host: HTMLDivElement,
  progress: number,
  wordProgress: number,
  size: Size,
): ReturnType<TransitionShaderBinding['paint']> {
  return bindings.get(host)?.paint(progress, wordProgress, size) ?? 'inactive';
}
