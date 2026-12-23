import type { EngineState } from '../../../shared/engine/state';
import { mediaInState } from '../../../shared/node-media';
import {
  backgroundShowing,
  type LiveZoom,
  type PictureLook,
  slideShowing,
} from '../../../shared/picture-look';

/** What a screen knows of its pictures: their looks, and which can draw no see-through pixel (slide-backing.ts). */
export interface KnownPictures {
  readonly pictures: Record<string, PictureLook>;
  readonly opaque: readonly string[];
  /** The live zoom: of the photo up, or of the one it last was on, gone since and maybe fading out still. */
  readonly zoom: LiveZoom | null;
}

const NONE: readonly string[] = [];
/** How many that have left are kept: more than can fade out at once, and an evening of a thousand photos adds none. */
const LEFT = 12;
/** The same looks in the same order: the newest are last, so one gone back to is no longer among the oldest. */
const same = (a: Record<string, PictureLook>, b: Record<string, PictureLook>) => {
  const ids = Object.keys(b);
  return (
    a === b ||
    (Object.keys(a).length === ids.length &&
      Object.entries(a).every(([id, look], i) => ids[i] === id && b[id] === look))
  );
};

/** Whether what a live zoom was on is up still: then the state alone says whether it is zoomed. */
const isUp = (zoom: LiveZoom, { slide, background }: EngineState['layers']): boolean =>
  (slide !== null && zoom.showing === slideShowing(slide.shownAt)) ||
  (background?.kind === 'media' && zoom.showing === backgroundShowing(background.startedAt));

/**
 * As the state says of the pictures up and coming next; of one that has just left it, as it last was (`was`). The state
 * names only what is up and next, while a slide or a background is still drawn as it fades out: a cropped or brightened
 * photo went back to how it was taken at the first frame of the Fade that took it off, and without a graphics chip no
 * Fade from one photo to another could be painted once (SlideLayerView.tsx, laidOver).
 */
export function knownPictures(was: KnownPictures | null, state: EngineState): KnownPictures {
  const opaque = state.opaquePictures ?? NONE;
  if (was === null) return { pictures: state.pictures, opaque, zoom: state.liveZoom };
  const zoom = state.liveZoom ?? (was.zoom !== null && !isUp(was.zoom, state.layers) ? was.zoom : null);
  const gone = Object.keys(was.pictures).filter((id) => !(id in state.pictures));
  const unsaid = was.opaque.filter((id) => !opaque.includes(id));
  const { now, next } = gone.length + unsaid.length > 0 ? mediaInState(state) : { now: [], next: [] };
  const left = (id: string) => !now.includes(id) && !next.includes(id);
  const looks = Object.entries(was.pictures)
    .filter(([id]) => gone.includes(id) && left(id))
    .slice(-LEFT);
  const pictures = looks.length > 0 ? { ...Object.fromEntries(looks), ...state.pictures } : state.pictures;
  const whole = [...unsaid.filter(left).slice(-LEFT), ...opaque];
  const sameWhole = whole.length === was.opaque.length && whole.every((id, i) => was.opaque[i] === id);
  if (sameWhole && zoom === was.zoom && same(pictures, was.pictures)) return was;
  return { pictures, opaque: sameWhole ? was.opaque : whole, zoom };
}
