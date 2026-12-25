import { useLayoutEffect, useRef, useState } from 'react';
import type { RenderSlide } from '../../../../shared/slides/model';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { followShow31 } from '../../motion/showpieces/show-asked';
import { flourish31 } from '../../motion/showpieces/showpiece';
import { MediaStill } from '../../render/video/MediaStill';
import { PlacedInParent } from '../../render/slide/Placed';
import { SlideView } from '../../render/slide/SlideView';
import { nextPictures31, type TodayPicture } from '../today/today-view';
import './card-fan.css';

/*
 * What comes next in a playlist, fanned out behind its picture like cards in a hand while the card is pointed at
 * (alpha.31, the owner's twenty, 9). The next rows' own pictures, or a lone presentation's next slides; read when the
 * card is first pointed at and never before, so Today opens with nothing more to do.
 */

/** A picture as read: a slide, or a media row's still. */
export type FanPicture31 = { kind: 'slide'; slide: RenderSlide } | Extract<TodayPicture, { kind: 'media' }>;
/** How many stand behind the picture. */
export const FAN31 = 2;

/** The pictures behind a card's own, by the same reads as its own (Today.tsx). */
async function readFan(playlistId: string, itemId: string | null): Promise<FanPicture31[]> {
  const items: PlaylistItemInfo[] = await window.drashti.playlists.items(playlistId);
  const { rows, deck } = nextPictures31(items, itemId, FAN31);
  const ids = rows.flatMap((row) => (row.kind === 'slide' ? [row.presentationId] : []));
  const first = ids.length > 0 ? await window.drashti.playlists.firstSlides(ids) : {};
  const next = rows.flatMap((row): FanPicture31[] => {
    if (row.kind === 'media') return [row];
    const slide = first[row.presentationId];
    return slide ? [{ kind: 'slide', slide }] : [];
  });
  if (next.length >= FAN31 || deck === null) return next;
  const doc = await window.drashti.library.getPresentation(deck);
  // Its first slide is the picture in front.
  const own = (doc?.groups ?? [])
    .flatMap((group) => group.slides)
    .sort((a, b) => a.index - b.index)
    .slice(1, 1 + FAN31 - next.length);
  return [...own.map(({ slide }): FanPicture31 => ({ kind: 'slide', slide })), ...next];
}

/** Open from behind the picture as it is first drawn (card-fan.css); closing until its pictures are back there. */
type Fan31 = { pictures: FanPicture31[]; phase: 'open' | 'closing' } | null;

/** How long the mouse rests on a card before its pictures are asked for: one that only crosses Today asks for none. */
export const FAN_WAIT31 = 120;
/** Reads once, as the mouse first rests there, and shows what was read each time it is there, if it still is. */
export function fanAsk31<T>(read: () => Promise<T>, show: (pictures: T) => void) {
  let got: Promise<T> | null = null;
  let on = false;
  let wait: ReturnType<typeof setTimeout> | undefined;
  const ask = () => {
    got ??= read();
    void got.then((pictures) => {
      if (on) show(pictures);
    });
  };
  return {
    enter: () => {
      on = true;
      clearTimeout(wait);
      if (got) ask();
      else wait = setTimeout(ask, FAN_WAIT31);
    },
    leave: () => {
      on = false;
      clearTimeout(wait);
    },
  };
}

type Placed31 = Pick<HTMLElement, 'offsetTop' | 'offsetHeight'>;
/**
 * Whether a card's words stand beside its picture, and so step aside for the fan, and not under it (a narrow middle).
 * Read from the first line of them: what holds the lines has no box of its own in the compact Console
 * (layout-today.css), and would seem to stand at the card's top wherever they are.
 */
export function wordsBeside31(card: { querySelector: (selector: string) => Placed31 | null }): boolean {
  const picture = card.querySelector('.today-thumb');
  const line = card.querySelector('.today-kicker');
  return !picture || !line || line.offsetTop < picture.offsetTop + picture.offsetHeight;
}

export function CardFan31({ playlistId, itemId }: { playlistId: string; itemId: string | null }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [fan, setFan] = useState<Fan31>(null);
  useLayoutEffect(() => {
    const card = ref.current?.parentElement;
    if (!card) return;
    const ask = fanAsk31(
      () => readFan(playlistId, itemId).catch((): FanPicture31[] => []),
      (pictures) => {
        if (pictures.length > 0 && flourish31()) setFan({ pictures, phase: 'open' });
      },
    );
    const enter = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && flourish31()) ask.enter();
    };
    const leave = () => {
      ask.leave();
      setFan((now) => now && { ...now, phase: 'closing' });
    };
    card.addEventListener('pointerenter', enter);
    card.addEventListener('pointerleave', leave);
    window.addEventListener('blur', leave);
    window.addEventListener('keydown', leave, true);
    return () => {
      ask.leave();
      card.removeEventListener('pointerenter', enter);
      card.removeEventListener('pointerleave', leave);
      window.removeEventListener('blur', leave);
      window.removeEventListener('keydown', leave, true);
    };
  }, [playlistId, itemId]);
  const phase = fan?.phase;
  useLayoutEffect(() => {
    const node = ref.current;
    const card = node?.parentElement;
    const picture = card?.querySelector<HTMLElement>('.today-thumb');
    if (!node || !card || !picture || phase === undefined) return;
    if (phase === 'open') {
      Object.assign(node.style, {
        left: `${String(picture.offsetLeft)}px`,
        top: `${String(picture.offsetTop)}px`,
        width: `${String(picture.offsetWidth)}px`,
        height: `${String(picture.offsetHeight)}px`,
      });
      card.toggleAttribute('data-beside31', wordsBeside31(card));
      // Something went up meanwhile (a clicker, a phone): it folds, as the card lies down.
      const stopShow = followShow31(() => {
        if (!flourish31()) setFan((now) => now && { ...now, phase: 'closing' });
      });
      return () => {
        card.removeAttribute('data-beside31');
        stopShow();
      };
    }
    let stay = false;
    void Promise.allSettled(node.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => {
      if (!stay) setFan(null);
    });
    return () => {
      stay = true;
    };
  }, [phase]);
  return (
    <span ref={ref} aria-hidden="true" data-card-fan31={phase ?? ''} className="card-fan31">
      {fan?.pictures.map((picture, i) => (
        <span key={i} data-side={i === 0 ? 'right' : 'left'} data-a11y-picture="">
          {picture.kind === 'slide' ? (
            <PlacedInParent content={picture.slide} mode="fit" className="absolute inset-0">
              <SlideView slide={picture.slide} media="still" />
            </PlacedInParent>
          ) : (
            <MediaStill mediaId={picture.mediaId} media={picture.media} />
          )}
        </span>
      ))}
    </span>
  );
}
