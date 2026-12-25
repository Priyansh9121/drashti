import type { EngineState } from '../../../../shared/engine/state';
import { mediaInState } from '../../../../shared/nodes/node-media';
import {
  backgroundShowing,
  type LiveZoom,
  type PictureLook,
  slideShowing,
} from '../../../../shared/slides/picture-look';
import type { ShapeOverride } from '../../../../shared/video-and-sound/video-shape';

type Named<T> = Readonly<Record<string, T>>;

/**
 * What a screen knows of its pictures: their looks, which can draw no see-through pixel (slide-backing.ts), and its
 * videos' shapes.
 */
export interface KnownPictures {
  readonly pictures: Named<PictureLook>;
  readonly opaque: readonly string[];
  /** The live zoom: of the photo up, or of the one it last was on, gone since and maybe fading out still. */
  readonly zoom: LiveZoom | null;
  readonly shapes: Named<ShapeOverride>;
}

const NONE: readonly string[] = [];
const NO_SHAPES: Named<ShapeOverride> = {};
/** How many that have left are kept: more than can fade out at once, and an evening of a thousand photos adds none. */
const LEFT = 12;
/** The same words in the same order: the newest are last, so one gone back to is no longer among the oldest. */
const same = <T>(a: Named<T>, b: Named<T>) => {
  const ids = Object.keys(b);
  return (
    a === b ||
    (Object.keys(a).length === ids.length &&
      Object.entries(a).every(([id, word], i) => ids[i] === id && b[id] === word))
  );
};

/** What is said now, and what `was` said of those that have left: `was` itself while that is the same. */
const keep = <T>(was: Named<T>, said: Named<T>, left: (id: string) => boolean): Named<T> => {
  const gone = Object.entries(was)
    .filter(([id]) => !(id in said) && left(id))
    .slice(-LEFT);
  const all = gone.length > 0 ? { ...Object.fromEntries(gone), ...said } : said;
  return same(all, was) ? was : all;
};

/** Whether what a live zoom was on is up still: then the state alone says whether it is zoomed. */
const isUp = (zoom: LiveZoom, { slide, background }: EngineState['layers']): boolean =>
  (slide !== null && zoom.showing === slideShowing(slide.shownAt)) ||
  (background?.kind === 'media' && zoom.showing === backgroundShowing(background.startedAt));

/**
 * As the state says of the pictures up and coming next; of one that has just left it, as it last was (`was`). The state
 * names only what is up and next, while a slide or a background is still drawn as it fades out: a cropped or brightened
 * photo went back to how it was taken, and a video with a Shape of its own to its file's, at the first frame of the Fade
 * that took it off, and without a graphics chip no Fade from one photo to another could be painted once
 * (SlideLayerView.tsx, laidOver).
 */
export function knownPictures(was: KnownPictures | null, state: EngineState): KnownPictures {
  const opaque = state.opaquePictures ?? NONE;
  const said = state.videoShapes ?? NO_SHAPES;
  if (was === null) return { pictures: state.pictures, opaque, zoom: state.liveZoom, shapes: said };
  const zoom = state.liveZoom ?? (was.zoom !== null && !isUp(was.zoom, state.layers) ? was.zoom : null);
  let media: ReturnType<typeof mediaInState> | undefined;
  const left = (id: string) => {
    media ??= mediaInState(state);
    return !media.now.includes(id) && !media.next.includes(id);
  };
  const pictures = keep(was.pictures, state.pictures, left);
  const shapes = keep(was.shapes, said, left);
  const whole = [...was.opaque.filter((id) => !opaque.includes(id) && left(id)).slice(-LEFT), ...opaque];
  const sameWhole = whole.length === was.opaque.length && whole.every((id, i) => was.opaque[i] === id);
  if (sameWhole && zoom === was.zoom && pictures === was.pictures && shapes === was.shapes) return was;
  return { pictures, opaque: sameWhole ? was.opaque : whole, zoom, shapes };
}
