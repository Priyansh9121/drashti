import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  OPENING_DOORS_LIGHT,
  OPENING_FILM,
  OPENING_MS,
  openingFilmUrl,
  type OpeningPlan,
} from '../../../shared/wallpapers/opening';
import { openingFieldFor } from '../../../shared/wallpapers/opening-light';
import { letGoWhenGone } from '../render/lower-third/max/gpu-release';
import { cx } from '../ui/drawing/cx';
import { motionOff } from '../ui/movement/motion';
import { goesIn } from './opening-order';
import { openingSound } from './opening-sound';

/*
 * The opening as it plays (alpha.33, the owner's words of 29 Dec 2026: "no opening animations other than a photo"): the
 * photo, whole on its warm field, standing still for its second; then it is gone. With the mandir's photo, the pack's
 * sound plays gently beside it (opening-sound.ts), started as the photo is up.
 *
 * Drawn once, in one opaque layer: nothing under it is put together by the graphics chip meanwhile, and nothing of it is
 * drawn anew. As Drashti starts, the page has painted the same photo in the same place since its first frame
 * (preload/opening-start.ts), so it never goes and comes again.
 *
 * On a computer with the owner's films (shared/wallpapers/opening.ts), the one chosen plays in the photo's place, out of
 * its own dark, and fades into the window, the doors' with the light they let out; with motion off a picture of it stands
 * instead, and should it not play, the photo does.
 */

/** One of the window's easings (app.css). */
const ease = (name: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'ease';

/** The doors' light: it grows from between them over the whole window, and clears with their film. */
const doorsLight = (): Keyframe[] => [
  { transform: 'scale(0.35)', opacity: 0, easing: ease('--ease-in') },
  { offset: OPENING_DOORS_LIGHT.before / OPENING_DOORS_LIGHT.lasts, transform: 'scale(1.3)', opacity: 0.85 },
  { offset: 0.72, transform: 'scale(3)', opacity: 1, easing: ease('--ease-out') },
  { transform: 'scale(5)', opacity: 0 },
];

export function OpeningPlayer({
  plan,
  held = false,
  prepare = true,
  onUp,
  onDone,
  className,
  testId = 'opening',
}: {
  plan: OpeningPlan;
  /** It stands on, whatever its time: the window under it has not opened. */
  held?: boolean;
  /** Whether it may begin (at start: once the window is on screen). */
  prepare?: boolean;
  /** Its photo, or its film, is up: its time counts from here. */
  onUp?: () => void;
  /** It is over. */
  onDone: () => void;
  className?: string;
  testId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLDivElement>(null);
  const told = useRef({ onUp, onDone });
  useLayoutEffect(() => {
    told.current = { onUp, onDone };
  });
  const { film, photo, sound } = plan;
  const [shows, setShows] = useState<'photo' | 'film' | 'lit'>(() =>
    !film ? 'photo' : motionOff() ? 'lit' : 'film',
  );
  const playing = useRef<ReturnType<typeof openingSound>>(null);
  const [up, setUp] = useState<{ at: number; lasts: number } | null>(null);
  const picture = film && shows !== 'photo' ? openingFilmUrl(film, shows === 'film' ? 'dark' : 'lit') : photo;
  const begin = (lasts: number) => {
    setUp((was) => was ?? { at: performance.now(), lasts });
    told.current.onUp?.();
  };
  useEffect(() => {
    if (!prepare || shows === 'film') return;
    let here = true;
    const image = new Image();
    image.src = picture;
    image.decode().then(
      () => {
        if (here) begin(OPENING_MS);
      },
      () => {
        if (here) setShows('photo');
      },
    );
    return () => {
      here = false;
    };
  }, [prepare, shows, picture]);
  // Made as the photo decodes, so that both start together.
  useEffect(() => {
    if (!prepare || !sound) return;
    const made = openingSound(sound);
    playing.current = made;
    return () => {
      playing.current = null;
      made?.stop();
    };
  }, [prepare, sound]);
  useEffect(() => {
    if (up) playing.current?.start();
  }, [up]);
  useEffect(() => {
    const wait = prepare ? goesIn(held, up, performance.now()) : null;
    if (wait === null) return;
    let fade: Animation | undefined;
    let lit: Animation | undefined;
    const before = up && shows === 'film' && film === 'doors' ? OPENING_DOORS_LIGHT.before : 0;
    const timer = setTimeout(
      () => {
        if (shows !== 'film' || !up) {
          told.current.onDone();
          return;
        }
        fade = ref.current?.animate([{ opacity: 1 }, { opacity: 0 }], {
          delay: Math.min(wait, before),
          duration: OPENING_FILM.over,
          easing: ease('--ease-in-out'),
          fill: 'forwards',
        });
        lit = light.current?.animate(doorsLight(), {
          // Held past its beginning, it comes in where the film goes.
          delay: Math.min(wait, before) - before,
          duration: OPENING_DOORS_LIGHT.lasts,
        });
        if (fade) fade.onfinish = () => told.current.onDone();
      },
      Math.max(0, wait - before),
    );
    return () => {
      clearTimeout(timer);
      fade?.cancel();
      lit?.cancel();
    };
  }, [film, held, prepare, shows, up]);
  const covers = shows !== 'photo';
  return (
    <div
      ref={ref}
      data-testid={testId}
      data-opening-shows={shows}
      data-opening-held={held}
      data-opening-up={up !== null}
      aria-hidden="true"
      className={cx('overflow-hidden', className)}
      style={{
        backgroundColor: covers
          ? OPENING_FILM.field
          : openingFieldFor(document.documentElement.dataset['base']),
        // The whole photo, never cut to the window's shape; a film fills the window, with nobody in it to be cut.
        backgroundImage: `url("${picture}")`,
        backgroundPosition: 'center',
        backgroundSize: covers ? 'cover' : 'contain',
        backgroundRepeat: 'no-repeat',
      }}
    >
      {prepare && film && shows === 'film' && (
        <video
          ref={letGoWhenGone}
          src={openingFilmUrl(film, 'film')}
          autoPlay
          muted
          playsInline
          disablePictureInPicture
          className="absolute inset-0 size-full object-cover"
          onPlaying={() => {
            begin(OPENING_FILM.goes);
          }}
          onError={() => {
            setShows('photo');
          }}
        />
      )}
      {film === 'doors' && shows === 'film' && (
        <div
          ref={light}
          className="absolute left-1/2 top-1/2 aspect-square w-3/5 -translate-x-1/2 -translate-y-1/2 opacity-0 will-change-transform"
          style={{
            backgroundImage:
              'radial-gradient(circle closest-side, #ffcf7af2 0%, #d6973e8c 32%, #d6973e00 72%)',
          }}
        />
      )}
    </div>
  );
}
