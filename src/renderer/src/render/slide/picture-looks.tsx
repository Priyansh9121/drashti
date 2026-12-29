import { createContext, Fragment, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { create } from 'zustand';
import {
  blurMediaId,
  blurredUrl,
  copyMediaId,
  sharpenedUrl,
  displayMediaId,
  displayUrl,
  mediaUrl,
} from '../../../../shared/video-and-sound/media';
import type { LiveZoom, PercentBox, PictureLook, PixelSize } from '../../../../shared/slides/picture-look';
import type { ShapeOverride } from '../../../../shared/video-and-sound/video-shape';
import {
  copyStep,
  cssFilter,
  editLayout,
  hasEdit,
  isPlain,
  leavesBars,
  liveZoomAt,
  shownSize,
  sharpenKernel,
  sharpenStep,
  ZOOM_GLIDE_MS,
} from '../../../../shared/slides/picture-look';
import { engineNow } from '../timer/clock';
import { useMediaAttempt } from '../video/media-attempts';
import { PreviewPicture, PreviewsContext } from './previews';
import { useElementSize } from './useElementSize';
import { decodeSlideImage } from './slide-image-decoding';
import { usePictureWanted } from '../../ui/Near';

/*
 * A picture drawn with its look (Session 26e, shared/slides/picture-look.ts): zoomed
 * and moved within its box, its brightness, contrast and colour by the
 * screens' own CSS filters, and on the screens the live zoom of its showing,
 * gliding there by the engine's clock so every screen is at the same point.
 * A picture with neither is drawn exactly as before.
 *
 * Its sharpness (Session 26f) is a sharpened copy of the picture, made once
 * by the main process (src/main/media/pictures/sharpened.ts): drawn in its place once
 * the copy is ready and loaded in this page, the picture itself, unsharpened,
 * until then, so it is never blank or late. No screen draws a filter for it;
 * only the Picture editor's own preview does (lookFilter).
 *
 * On the screens (a Scene) the looks come with the engine's state, so every
 * screen, node, phone and the stream draw them alike; in the operator
 * window's thumbnails they come from the library.
 */

/**
 * What a Scene's state says of its pictures: their looks, the live zoom, and which can draw no see-through pixel
 * (X11: a deck's moving slide over one is backed without a graphics chip, render/slide/slide-backing.ts).
 */
export const ScreenPictures = createContext<{
  pictures: Record<string, PictureLook>;
  liveZoom: LiveZoom | null;
  opaque?: readonly string[];
  /** Sound and picture…'s Shape (alpha.20, x55): the videos drawn in a shape of their own (render/video/video-shape.ts). */
  videoShapes?: Readonly<Record<string, ShapeOverride>>;
} | null>(null);

/** The library's looks, for the operator window's thumbnails (connectPictureLooks fills it). */
export const useLibraryLooks = create<{ looks: Record<string, PictureLook> }>(() => ({ looks: {} }));

let connected = false;

export function connectPictureLooks(): void {
  if (connected) return;
  connected = true;
  window.drashti.media.onLooks((looks) => {
    useLibraryLooks.setState({ looks });
  });
  void window.drashti.media.looks().then((looks) => {
    useLibraryLooks.setState({ looks });
  });
}

/**
 * The box a background picture is drawn in (Session 55, Part 5): the screen's canvas, given by the Scene, so a turned
 * or cropped picture is placed from the first frame, never after measuring.
 */
export const BackgroundBox = createContext<PixelSize | null>(null);

/** A picture's look: on the screens the state's, elsewhere the library's. */
export function usePictureLook(mediaId: string): PictureLook | null {
  const screen = useContext(ScreenPictures);
  const library = useLibraryLooks((s) => s.looks[mediaId] ?? null);
  return screen ? (screen.pictures[mediaId] ?? null) : library;
}

/**
 * Sharpened copies loaded in this page, by URL (Session 26f): held while anything draws them, and a few
 * seconds after (a picture going from up next to on the screens lets go and takes hold again at once).
 */
const COPY_GRACE_MS = 5000;
const loadedCopies = create<Record<string, PixelSize>>(() => ({}));
const heldCopies = new Map<
  string,
  { img: HTMLImageElement; users: number; drop: ReturnType<typeof setTimeout> | null }
>();

function holdCopy(url: string): () => void {
  let held = heldCopies.get(url);
  if (!held) {
    const img = new Image();
    const entry = { img, users: 0, drop: null as ReturnType<typeof setTimeout> | null };
    held = entry;
    heldCopies.set(url, entry);
    img.src = url;
    decodeSlideImage(img).then(
      () => {
        // Its size too: a blurred copy's shape is its picture's (Session 55), so a screen knows when it fills.
        if (heldCopies.get(url) === entry)
          loadedCopies.setState({ [url]: { width: img.naturalWidth, height: img.naturalHeight } });
      },
      () => {
        // Not there (a node still copying it, say): the picture stays as it is; a later try is a new URL.
      },
    );
  }
  const entry = held;
  entry.users++;
  if (entry.drop) clearTimeout(entry.drop);
  entry.drop = null;
  return () => {
    entry.users--;
    if (entry.users > 0) return;
    // eslint-disable-next-line no-restricted-syntax -- lets go of a copy no screen has drawn for a few seconds: memory, never a frame
    entry.drop = setTimeout(() => {
      if (heldCopies.get(url) !== entry || entry.users > 0) return;
      heldCopies.delete(url);
      loadedCopies.setState((s) => {
        const { [url]: _gone, ...rest } = s;
        return rest;
      }, true);
    }, COPY_GRACE_MS);
  };
}

/** A copy's URL once it is loaded in this page (null until then). */
function useLoadedCopy(url: string | null): string | null {
  const loaded = loadedCopies((s) => (url ? s[url] !== undefined : false));
  useEffect(() => (url ? holdCopy(url) : undefined), [url]);
  return url && loaded ? url : null;
}

/** On a phone: whether a copy's small preview has loaded (its id), so it is drawn only then. */
function usePreviewLoaded(id: string | null): boolean {
  const loader = useContext(PreviewsContext);
  const [loadedId, setLoadedId] = useState<string | null>(() => (id && loader?.cached(id) ? id : null));
  useEffect(() => {
    if (!id || !loader) return;
    let live = true;
    void loader.load(id).then((url) => {
      if (live && url) setLoadedId(id);
    });
    return () => {
      live = false;
    };
  }, [id, loader]);
  return id !== null && loadedId === id;
}

/** A picture's sharpened copy to draw in its place: its URL (its id on a phone), or null for the picture. */
export interface SharpCopy {
  url: string;
  id: string;
}

/**
 * On first mount a prepared rendition is the source immediately: the slide's own readiness guard decodes it.
 * A different rendition announced while visible is loaded/decoded alongside the old source before swapping.
 * Only that later replacement uses the shared loader; it must not start Next's first decode outside its gate.
 */
export function useDisplayCopy(mediaId: string, look: PictureLook | null): SharpCopy | null {
  const previews = useContext(PreviewsContext) !== null;
  const descriptor = look?.display;
  const id = descriptor ? displayMediaId(mediaId, descriptor.key) : mediaId;
  const attempt = useMediaAttempt(id);
  const desired = descriptor
    ? { id, url: displayUrl(mediaId, descriptor.key, attempt) }
    : { id: mediaId, url: mediaUrl(mediaId, attempt) };
  const [selection, setSelection] = useState(() => ({ mediaId, source: desired }));
  const current = selection.mediaId === mediaId ? selection.source : desired;
  if (selection.mediaId !== mediaId) setSelection({ mediaId, source: desired });
  const replacement = !previews && current.url !== desired.url ? desired.url : null;
  const loaded = useLoadedCopy(replacement);
  if (loaded && current.url !== desired.url) setSelection({ mediaId, source: desired });
  // A phone or tablet draws the original at its own width, up to the original and sharper zoomed (Session 54, D1):
  // the display copy is the screens' alone.
  if (previews) return null;
  const selected = loaded ? desired : current;
  return selected.id === mediaId ? null : selected;
}

/** The sharpened copy of a picture with this look, once it is ready and loaded here (Session 26f). */
export function useSharpCopy(mediaId: string, look: PictureLook | null): SharpCopy | null {
  const step = copyStep(look);
  const id = step > 0 ? copyMediaId(mediaId, step) : null;
  const previews = useContext(PreviewsContext) !== null;
  // On a node, a copy that landed after it was first asked for: asked again (a new URL).
  const attempt = useMediaAttempt(id ?? '');
  const wanted = usePictureWanted();
  const url = id && !previews && wanted ? sharpenedUrl(mediaId, step, attempt) : null;
  const loaded = useLoadedCopy(url);
  const previewLoaded = usePreviewLoaded(previews ? id : null);
  if (!id) return null;
  if (previews) return previewLoaded ? { url: '', id } : null;
  return loaded ? { url: loaded, id } : null;
}

/** Sharpening filters for the Picture editor's preview, made once per page (one for each step of 5 %), as SVG the CSS filter names. */
const made = new Set<number>();
export function sharpenFilter(percent: number): string {
  const id = `drashti-sharpen-${String(percent)}`;
  if (!made.has(percent) && typeof document !== 'undefined') {
    made.add(percent);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.position = 'absolute';
    // Built as elements, never markup from a string (Sessions 31–36, SEC-14).
    const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
    filter.setAttribute('id', id);
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    const matrix = document.createElementNS('http://www.w3.org/2000/svg', 'feConvolveMatrix');
    matrix.setAttribute('order', '3');
    matrix.setAttribute('preserveAlpha', 'true');
    matrix.setAttribute('edgeMode', 'duplicate');
    matrix.setAttribute('kernelMatrix', sharpenKernel(percent).join(' '));
    filter.appendChild(matrix);
    svg.appendChild(filter);
    document.body.appendChild(svg);
  }
  return `url(#${id})`;
}

/**
 * The filter the Picture editor's preview draws a look's enhancements with, sharpening as an SVG filter (''
 * for none). The screens draw cssFilter and the sharpened copy instead.
 */
export function lookFilter(look: PictureLook | null): string {
  if (!look) return '';
  const step = sharpenStep(look.sharpness);
  return [cssFilter(look), step > 0 ? sharpenFilter(step) : ''].filter((f) => f !== '').join(' ');
}

/** The CSS transform of a zoom and a move ('' for none). */
export const frameTransform = (f: { zoom: number; x: number; y: number }) =>
  f.zoom === 1 && f.x === 0 && f.y === 0
    ? ''
    : `translate(${String(f.x * 100)}%, ${String(f.y * 100)}%) scale(${String(f.zoom)})`;

/** The box's own parts of a picture's style (where it is, its turn, how see-through), not how it fits. */
function boxOf(style: CSSProperties): CSSProperties {
  const { objectFit: _fit, ...box } = style;
  return box;
}

/** How a picture fits its box, as editLayout knows it. */
const fitOf = (style: CSSProperties): 'contain' | 'cover' | 'fill' =>
  style.objectFit === 'cover' ? 'cover' : style.objectFit === 'fill' ? 'fill' : 'contain';

/** A part of a box, in percent, as a style. */
export const placed = (b: PercentBox): CSSProperties => ({
  position: 'absolute',
  left: `${String(b.left)}%`,
  top: `${String(b.top)}%`,
  width: `${String(b.width)}%`,
  height: `${String(b.height)}%`,
});

/**
 * A picture's blurred copy behind it (Session 55, Part 5, D), once Main says it is ready and it has loaded here: its
 * URL (on a phone, its preview's id), or null.
 */
function useBlurredFill(
  mediaId: string,
  look: PictureLook | null,
  wanted: boolean,
): (SharpCopy & { size: PixelSize | null }) | null {
  const previews = useContext(PreviewsContext) !== null;
  const on = wanted && look?.blurred === true;
  const id = on ? blurMediaId(mediaId) : null;
  // On a node, a copy that landed after it was first asked for: asked again (a new URL).
  const attempt = useMediaAttempt(id ?? '');
  const near = usePictureWanted();
  const url = on && !previews && near ? blurredUrl(mediaId, attempt) : null;
  const loaded = useLoadedCopy(url);
  // Its shape is the picture's (FFmpeg keeps it): where that is the box's, the picture fills it and needs none.
  const size = loadedCopies((s) => (url ? (s[url] ?? null) : null));
  const previewLoaded = usePreviewLoaded(previews ? id : null);
  if (!id) return null;
  if (previews) return previewLoaded ? { url: '', id, size: null } : null;
  return loaded ? { url: loaded, id, size } : null;
}

/**
 * A picture with its look. `style`: the box it is drawn in, as the plain picture had it; `showing`: which
 * showing it is on the screens (its live zoom), or null; `children`: the plain picture, given its style and
 * the sharpened copy to draw in its place (null: the picture itself).
 */
export function Looked({
  mediaId,
  showing,
  style,
  box,
  children,
  imageDecoding,
}: {
  mediaId: string;
  showing: string | null;
  style: CSSProperties;
  /**
   * The box's size in any one unit (Session 55): a turned or cropped picture is placed in it at once. Left out, the
   * background's (BackgroundBox) where the style is the whole screen, else the box as measured here.
   */
  box?: PixelSize;
  children: (style: CSSProperties, copy: SharpCopy | null) => ReactNode;
  imageDecoding?: 'sync';
}) {
  const look = usePictureLook(mediaId);
  const sharp = useSharpCopy(mediaId, look);
  const display = useDisplayCopy(mediaId, look);
  const copy = sharp ?? display;
  const screen = useContext(ScreenPictures);
  const background = useContext(BackgroundBox);
  const z = screen?.liveZoom ?? null;
  const live = z && showing !== null && z.mediaId === mediaId && z.showing === showing ? z : null;
  const inner = useRef<HTMLDivElement>(null);
  const outer = useRef<HTMLDivElement>(null);
  const measured = useElementSize(outer);
  const fit = fitOf(style);
  // Its blurred copy behind it where it is fitted in (Session 55, D): the screens only (the state says so).
  const blurredFill = useBlurredFill(mediaId, look, fit === 'contain');
  // Only where it would leave bars: its shape as it shows (turned or cropped: its look's), against its box's.
  const whole = style.inset === 0 && style.width === '100%' && style.height === '100%';
  const known = box ?? (whole ? background : null);
  const shape = look?.size && hasEdit(look) ? shownSize(look, look.size) : (blurredFill?.size ?? null);
  const fill =
    blurredFill && leavesBars(shape, known ?? (measured.width > 0 ? measured : null)) ? blurredFill : null;
  // A live zoom glides to where it is going, frame by frame, by the clock every screen shares.
  useLayoutEffect(() => {
    if (!live) return;
    let frame = 0;
    const tick = () => {
      const now = engineNow();
      if (inner.current) inner.current.style.transform = frameTransform(liveZoomAt(live, now));
      if (now < live.at + ZOOM_GLIDE_MS) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [live]);
  // The blurred fill alone (Session 55, D): behind the picture, which is drawn exactly as before (the same element,
  // kept by its key, so a fill that comes once its copy is ready never draws the picture anew).
  const fillOf = (s: CSSProperties) =>
    fill ? (
      fill.url ? (
        <img decoding={imageDecoding} src={fill.url} alt="" draggable={false} style={s} />
      ) : (
        <PreviewPicture mediaId={fill.id} style={s} />
      )
    ) : null;
  if (!live && (!look || isPlain(look)))
    return (
      <>
        {fill && (
          <div key="fill" data-blurred-fill={fill.id} style={{ ...boxOf(style), overflow: 'hidden' }}>
            {fillOf({ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' })}
          </div>
        )}
        <Fragment key="picture">{children(style, copy)}</Fragment>
      </>
    );
  const filter = cssFilter(look);
  const at = live ? liveZoomAt(live, engineNow()) : (look ?? { zoom: 1, x: 0, y: 0 });
  // Turned, flipped or cropped (Session 55): the part kept fitted in the box, the picture placed behind it, from its
  // size as the Picture editor read it and the box's (given, the background's, else measured here).
  const size = look?.size;
  // Measured only where it is not known (a thumbnail, a phone's page): the screens know their boxes.
  const frameBox: PixelSize | null = known ?? (measured.width > 0 && measured.height > 0 ? measured : null);
  const layout = look && size && hasEdit(look) ? editLayout(look, size, frameBox ?? size, fit) : null;
  const fillLayout =
    look && size && hasEdit(look) && fill ? editLayout(look, size, frameBox ?? size, 'cover') : null;
  const fillStyle: CSSProperties = fillLayout
    ? { ...placed(fillLayout.picture), transform: fillLayout.transform || undefined, objectFit: 'fill' }
    : { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' };
  return (
    <div
      ref={known ? undefined : outer}
      data-look=""
      data-media-id={mediaId}
      style={{ ...boxOf(style), overflow: 'hidden' }}
    >
      {fill && (
        // Behind the picture, never zoomed: the bars it would leave are its own picture, blurred and darker.
        <div
          data-blurred-fill={fill.id}
          style={fillLayout ? placed(fillLayout.frame) : { position: 'absolute', inset: 0 }}
        >
          {fillOf(fillStyle)}
        </div>
      )}
      <div
        ref={inner}
        data-look-picture=""
        data-sharpened={copy ? copy.id : undefined}
        data-edited={layout ? '' : undefined}
        style={{
          position: 'absolute',
          inset: 0,
          transformOrigin: '50% 50%',
          transform: frameTransform(at) || undefined,
          filter: filter || undefined,
        }}
      >
        {layout ? (
          <div data-look-frame="" style={{ ...placed(layout.frame), overflow: 'hidden' }}>
            {children(
              {
                ...placed(layout.picture),
                objectFit: 'fill',
                transformOrigin: '50% 50%',
                transform: layout.transform || undefined,
              },
              copy,
            )}
          </div>
        ) : (
          children(
            {
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: style.objectFit,
            },
            copy,
          )
        )}
      </div>
    </div>
  );
}
