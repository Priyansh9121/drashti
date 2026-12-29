import { nativeTextureSize30 } from '../lower-third/max/native-texture-size';
import { bigMomentWait, WHIRLWIND_WAITS31 } from '../../../../shared/wallpapers/big-moments';
import { drawsWholeSlides, HALL_MOVES_WAIT, isHallMove } from '../../../../shared/slides/hall-moves';
import { bigMoments } from './big-moments/big-moments-load';
import { sizeCanvas } from '../lower-third/max/gpu-release';
import type { Size } from '../../../../shared/screens/scaling';
import type {
  Phase2TransitionKind,
  TransitionTextureEffect,
} from '../../../../shared/decks/phase2-transition-registry';
import {
  createOutputEffectSession,
  type OutputEffectBackend,
  type OutputEffectOptions,
  type OutputEffectSession,
} from './big-moments/output-effect-session';
import { watchNativeParts } from '../lower-third/max/native-parts-watch';
import { loadThreeBackends, threeBackendsNow } from './big-moments/three-effects';
import { laterPiece } from '../later-piece';
import type { nativePartTexture as NativePartTextureCapture } from '../lower-third/max/native-part-texture';
const capture = laterPiece(() => import('../lower-third/max/native-part-texture'));
const nativePartTexture: typeof NativePartTextureCapture = async (...args) =>
  (await capture.load()).nativePartTexture(...args);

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
  /** The warm-up's (warm-drawing.ts): nobody sees its fade, so what comes late is drawn all the same, for the chip. */
  unseen?: boolean;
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
    durationMs?: number,
  ): 'painted' | 'pending' | 'inactive' | 'fallback' | 'settled';
  dispose(): void;
}
const bindings = new WeakMap<HTMLDivElement, TransitionShaderBinding>();
const empty = (canvas: HTMLCanvasElement) => {
  canvas.width = canvas.height = 0;
};

/**
 * A native pair becomes two textures. The existing output clock is the only source of motion time. With no `factory`,
 * a Big moment's own backend (big-moments-load.ts) or the three.js one (three-effects.ts), loaded the first time a
 * binding needs it (sc-pstart): until then the binding is pending, as while its pictures are captured.
 */
export function bindTransitionShader(
  options: ShaderBindingOptions,
  capture: typeof nativePartTexture = nativePartTexture,
  factory?: (canvas: HTMLCanvasElement) => OutputEffectBackend,
): TransitionShaderBinding | null {
  const nativeMoment = drawsWholeSlides(options.shader);
  const doc = options.host.ownerDocument;
  if (options.scope === 'operator' || !options.active || !options.visible || !options.gpu) return null;
  bindings.get(options.host)?.dispose();
  let disposed = false,
    failed = false,
    dirty = true,
    spent = false,
    asked = false,
    late = false;
  // Through the universes is drawn with worlds that are made beside its code: ahead, where Next comes with it.
  let made = factory !== undefined || options.shader !== 'universes';
  let letGo: (() => void) | null = null;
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
  /** The pictures taken: emptied as they are let go. Only dropped, a 4K hall's (33 MB each) stay until the page is tidied. */
  const taken: HTMLCanvasElement[] = [];
  const take: typeof nativePartTexture = (parts, of, signal, ...how) => {
    const picture = capture(parts, of, signal, ...how);
    void picture.then(
      (canvas) => {
        if (signal.aborted) empty(canvas);
        else taken.push(canvas);
      },
      () => undefined,
    );
    return picture;
  };
  let session: OutputEffectSession | null = null;
  /** Where its clock was as the fade in its place began to show. */
  let fadesFrom: number | null = null;
  let last: { progress: number; wordProgress: number; size: Size; durationMs?: number } | null = null;
  let first: number | null = null;
  const roots = () => [...options.incoming(), ...options.outgoing()];
  /** Draws the last supplied clock value once more. */
  const again = () => {
    if (last) binding.paint(last.progress, last.wordProgress, last.size, last.durationMs);
  };
  const restore = () => {
    options.canvas.style.display = 'none';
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
    taken.splice(0).forEach(empty);
  };
  const failure = (reason: 'capture' | 'gpu' = 'gpu') => {
    if (disposed || failed) return;
    failed = true;
    stopCapture();
    release();
    (reason === 'capture' ? (options.onCaptureFailure ?? options.onFailure) : options.onFailure)?.();
  };
  const invalidate = () => {
    // A Big moment flies the two pictures it took: a Timer's next second, or a font come for some other slide (a screen
    // just opened, or plugged in again, reads the studio's one by one), is not a reason to take them again, which held
    // every piece still until they came. Its digits are right again as the slide lands.
    if (nativeMoment && images) return;
    dirty = true;
  };
  const visible = () => !doc.hidden && options.visible;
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
      take(options.outgoing(), size, signal, false, nativeMoment ? pixels : 1),
      take(options.incoming(), size, signal, false, nativeMoment ? pixels : 1),
      options.outgoingShape
        ? take(
            options.outgoingShape(),
            size,
            signal,
            false,
            Math.min(4, 4096 / size.width, 2304 / size.height),
          )
        : Promise.resolve(undefined),
      options.incomingBackground
        ? take(options.incomingBackground(), size, signal, true, nativeMoment ? pixels : 1)
        : Promise.resolve(undefined),
      options.outgoingBackground
        ? take(options.outgoingBackground(), size, signal, true, nativeMoment ? pixels : 1)
        : Promise.resolve(undefined),
    ]).then(
      ([outgoing, incoming, shape, incomingBackground, outgoingBackground]) => {
        if (disposed || signal.aborted || requested !== generation || failed) return;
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
        again();
      },
      () => {
        if (!signal.aborted && requested === generation) failure('capture');
      },
    );
  };
  const unwatch = watchNativeParts(options.host, roots(), invalidate);
  doc.addEventListener('visibilitychange', visibility);
  const binding: TransitionShaderBinding = {
    paint(progress, wordProgress, size, durationMs) {
      last = { progress, wordProgress, size, ...(durationMs === undefined ? {} : { durationMs }) };
      first ??= progress;
      if (disposed || !visible()) return 'inactive';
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
      // A change of "Water, glass and light" that has waited so long that its fade is seen stays that fade.
      if (session || wordProgress <= 2 * HALL_MOVES_WAIT) fadesFrom = null;
      else fadesFrom ??= wordProgress;
      const stays =
        !options.unseen && isHallMove(options.shader) && fadesFrom !== null && wordProgress > fadesFrom + 0.1;
      if (!images) {
        // Taken again part-way (a Timer's next second, another size): the slides fade meanwhile, and what was drawn of
        // them before must not stand over that.
        options.canvas.style.display = 'none';
        return 'pending';
      }
      const make =
        factory ??
        (drawsWholeSlides(options.shader)
          ? bigMoments.now()?.BIG_MOMENT_BACKENDS[options.shader]
          : threeBackendsNow()?.createOutputEffectBackend);
      if (!make || !made || late || stays) return 'pending';
      if (!session) {
        const drawn = nativeMoment ? images.pixels : size;
        sizeCanvas(
          options.canvas,
          Math.max(1, Math.round(drawn.width)),
          Math.max(1, Math.round(drawn.height)),
        );
        session = createOutputEffectSession(
          {
            ...options,
            visible: true,
            onFailure: failure,
          },
          make,
        );
      }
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
          progress: nativeMoment ? progress : wordProgress,
          ...(durationMs === undefined ? {} : { durationMs }),
          ...(nativeMoment ? { reuseSnapshot, clock: wordProgress } : {}),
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
      for (const root of roots()) root.style.opacity = '0';
      return 'painted';
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stopCapture();
      release();
      letGo?.();
      unwatch();
      doc.removeEventListener('visibilitychange', visibility);
      options.canvas.removeEventListener('contextrestored', restored);
      if (bindings.get(options.host) === binding) bindings.delete(options.host);
    },
  };
  const restored = () => {
    nativePaintKey = null;
    again();
  };
  if (nativeMoment) options.canvas.addEventListener('contextrestored', restored);
  bindings.set(options.host, binding);
  // Its load ending may draw the last supplied clock value, as a capture's does.
  const drawLast = () => {
    if (images) again();
  };
  if (factory) return binding;
  const gone = () => disposed;
  if (!nativeMoment) {
    if (!threeBackendsNow()) loadThreeBackends().then(drawLast, () => failure());
  } else if (!made)
    bigMoments.load().then(
      async ({ holdUniverses, letGoUniverses }) => {
        if (disposed) return;
        letGo = letGoUniverses;
        const here = await holdUniverses();
        if (gone()) return;
        if (!here) {
          failure();
          return;
        }
        made = true;
        // Once the slide is fading in, it is left to that fade, as below. A clock that stands is not late.
        late =
          !options.unseen &&
          (last?.progress ?? 0) > 2 * bigMomentWait('universes') &&
          last?.progress !== first;
        drawLast();
      },
      () => undefined,
    );
  else if (!bigMoments.now())
    // A Big moment's that comes once the slide is fading in, or not at all (a node or a phone on the mandir's Wi-Fi),
    // leaves it to that fade: going back to the old slide would be seen. The next asks for it again.
    bigMoments.load().then(
      () => {
        late =
          !options.unseen && !isHallMove(options.shader) && (last?.progress ?? 0) > 2 * WHIRLWIND_WAITS31;
        drawLast();
      },
      () => undefined,
    );
  return binding;
}
export function paintBoundTransitionShader(
  host: HTMLDivElement,
  progress: number,
  wordProgress: number,
  size: Size,
  durationMs?: number,
): ReturnType<TransitionShaderBinding['paint']> {
  return bindings.get(host)?.paint(progress, wordProgress, size, durationMs) ?? 'inactive';
}
