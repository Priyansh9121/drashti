import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  OPENING_FILM_FIELD,
  OPENING_ZOOM,
  type OpeningPlan,
  openingTimesOf,
} from '../../../shared/wallpapers/opening';
import { letGoWhenGone } from '../render/lower-third/max/gpu-release';
import { cx } from '../ui/drawing/cx';
import { Art } from '../ui/drawing/Art';
import { LitLamp } from '../ui/drawing/Mark';
import type { OpeningFrame } from './opening-figures';
import { type OpeningClip, type OpeningPath, openingPath, wantsMotion } from './opening-path';
import { photoWait } from './opening-order';
import { openingSound, type OpeningSoundPlayer } from './opening-sound';
import { OPENING_REVEAL } from '../../../shared/wallpapers/opening-light';
import {
  FILM_GLOW,
  filmGlowFrames,
  glowAtRest,
  glowFrames,
  glowGradient,
  revealLight,
} from './opening-reveal';

/*
 * The opening as it plays (Session 55; alpha.16, the owner's words of 11 Nov 2026: shared/wallpapers/opening.ts): one photo for
 * two seconds, the mandir's or Drashti's default photo, shown whole: it comes in from the dark while zooming gently,
 * settling on the whole photo, and the whole goes smoothly into the window at the end; no words, no light passing over
 * it, no sparkles. With no photo at all (the default photo's file missing), Drashti's own lamp lights, alone. Still
 * (reduced motion, or Interface motion Off): the photo comes and goes with a plain fade, nothing moving. With the
 * mandir's photo, the pack's sound plays gently beside it (opening-sound.ts), started with it.
 *
 * The photo and sound prepare together after the hall screens' hold. They can prepare while the operator window
 * starts underneath (OpeningAtStart.tsx). Once visible, the compositor runs the opacity and transform tracks on one
 * frame. Changing the motion setting cancels the zoom without moving the end of the fade.
 *
 * With Drashti's default photo, its push-in (alpha.28, the owner's pick of 10 Dec 2026): a two-second clip made from
 * the photo (a 2.5D push-in, its first frame the photo exactly) plays in the photo's place, fading in and out as the
 * photo does, its own frames moving it. Asked for only with motion on as it prepares (opening-path.ts): still, it is
 * never asked for. It must be ready to play when the photo is, or it is today's still photo instead. Changing the
 * motion setting stops it on its first frame, the whole photo, as the zoom is cancelled.
 *
 * The lamp-light reveal (alpha.28, the owner's pick of 11 Dec 2026, shared/wallpapers/opening-light.ts; "a fade is not unique, i
 * dont want black at all"): never black. It stands on the reveal's warm field, with the glow's ember at its centre,
 * only until its photo is decoded. Then the photo (or its push-in) is up at once, and the glow blooms over it from the
 * centre and recedes, the photo zooming gently; the lamp alone comes up through it. As the two seconds end, the lamp's
 * light washes out over the whole as it goes into the window. Still: the photo under the glow, which fades from it,
 * nothing moving (opening-reveal.ts).
 *
 * It moves as soon as its photo is ready, never waiting for the window underneath nor for the hall's screens (the
 * owner, 11 Dec ~23:54, his third alpha.28 app: "startup is very slow and coulnt see the photo"). Only its hand-off
 * waits: while anything still holds it (`held`), every part stops at OPENING_TIMES.fadeOut.start, the photo whole and
 * the glow receded, and goes on into the window once nothing does.
 */

/** The longest an unreadable photo can hold up the opening, once nothing else holds it (opening-order.ts). */
const READY_WAIT = 600;
/**
 * How far before its hand-off a frame may stop it there (ms): a frame at 60 a second, so the frame just before stops it
 * rather than the one after, already going into the window.
 */
const HAND_OFF_EARLY = 17;
/** The most frames its figures are read from: ten seconds at 60 a second, far more than its two seconds draw. */
const FIGURE_FRAMES = 600;
/** The zoom is centred on the photo's upper middle, so its subject stays where it is. */
const ORIGIN = '50% 35%';

/** One of the window's motion tokens (app.css), or plain `ease` should the page have none. */
const token = (name: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'ease';

/** Every part's Web Animation (the caller gives them all one start time, in the same task); the last ends it. */
function animate(root: HTMLElement, path: OpeningPath, still: boolean, film: OpeningPlan['film']) {
  const out: Animation[] = [];
  let zoom: Animation | undefined;
  // Each held at its first frame until it starts and at its last after.
  const run = (el: Element, frames: Keyframe[], delay: number, duration: number, easing = 'linear') => {
    const animation = el.animate(frames, { delay, duration: Math.max(1, duration), easing, fill: 'both' });
    out.push(animation);
    return animation;
  };
  const t = openingTimesOf({ film });
  const photo = root.querySelector<HTMLElement>('[data-opening-photo]');
  const clip = path === 'motion' ? root.querySelector<HTMLVideoElement>('[data-opening-clip]') : null;
  const lamp = root.querySelector<HTMLElement>('[data-opening-lamp]');
  const glow = root.querySelector<HTMLElement>('[data-opening-glow]');
  // The lamp-light: blooms from its ember and recedes as what it shows comes up through it, then washes out over the
  // whole as it settles; still, a crossfade to the photo (opening-reveal.ts).
  let lit: Animation | undefined;
  const ease = { out: token('--ease-out'), inOut: token('--ease-in-out'), in: token('--ease-in') };
  if (glow && film) {
    // The light the doors let out: over the whole as their film goes into the window. The others need none.
    if (!still && film === 'doors')
      lit = run(glow, filmGlowFrames(ease), t.fadeOut.start - FILM_GLOW.before, FILM_GLOW.length);
  } else if (glow) {
    const g = glowFrames(still, ease);
    lit = run(glow, g.frames, 0, g.duration);
  }
  // The lamp alone comes up through the glow as it recedes; still, a plain crossfade from the field.
  const through = still ? { start: 0, length: t.fadeIn } : OPENING_REVEAL.through;
  if (clip) {
    // The push-in, up at once: its own frames moving it, its first the photo exactly (the photo stays beneath it).
    clip.style.opacity = '1';
  } else if (photo) {
    // The photo, up at once under the glow (the owner, 11 Dec ~23:54); a film's stands in for it, out of its dark.
    if (film) run(photo, [{ opacity: 0 }, { opacity: 1 }], 0, t.fadeIn, token('--ease-out'));
    else photo.style.opacity = '1';
    // Zooming gently the whole two seconds: from the whole photo as the window painted it first, a little closer as
    // the glow blooms over it, and back to the whole photo as it ends (the owner, 5 Nov 2026).
    if (path === 'zoom') {
      photo.style.transformOrigin = ORIGIN;
      zoom = run(
        photo,
        [
          { transform: 'scale(1)', easing: token('--ease-in-out') },
          {
            transform: `scale(${String(OPENING_ZOOM)})`,
            offset: OPENING_REVEAL.bloom.at / t.end,
            easing: token('--ease-out'),
          },
          { transform: 'scale(1)' },
        ],
        0,
        t.end,
      );
    }
  }
  // The lamp lights (app.css, [data-lighting]) as the opening starts: set on its part just before the animations go.
  if (lamp && !still) lamp.setAttribute('data-lighting', '');
  // Drashti's Blender lamp, there already (alpha.28, ui29 P13): up through the glow as the photo would come.
  if (lamp?.querySelector('[data-art] img'))
    run(lamp, [{ opacity: 0 }, { opacity: 1 }], through.start, through.length, token('--ease-out'));
  // The whole goes into the window at its end.
  const fade = run(
    root,
    [{ opacity: 1 }, { opacity: 0 }],
    t.fadeOut.start,
    t.fadeOut.length,
    token('--ease-in-out'),
  );
  // Played from its first frame with the fades; should the window refuse to play it, it stays on that frame, the photo.
  if (clip && !film && clip.duration > 0) clip.playbackRate = Math.max(1, (clip.duration * 1000) / t.end);
  if (clip)
    void clip.play().catch(() => {
      clip.pause();
      clip.currentTime = 0;
    });
  return { out, fade, zoom, clip, glow: still ? undefined : lit };
}

export function OpeningPlayer({
  plan,
  still,
  held = false,
  prepare = true,
  onDone,
  coverWhilePreparing = false,
  onFrame,
  className,
  testId = 'opening',
}: {
  plan: OpeningPlan;
  /** Reduced motion, or Interface motion Off: still. */
  still: boolean;
  /** Waiting for the hall's screens to draw: its warm field and the glow's ember, nothing started. */
  held?: boolean;
  /** Whether the hall screens allow the photo and sound to load. */
  prepare?: boolean;
  /** It played to its end (its fade done). */
  onDone?: () => void;
  /** Its warm field while its photo prepares (at start, over the window starting underneath), else nothing shown till then. */
  coverWhilePreparing?: boolean;
  /** Each frame the window draws while it runs, until its end, for its figures (at start: opening-figures.ts). */
  onFrame?: (frame: OpeningFrame) => void;
  className?: string;
  testId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  const framed = useRef(onFrame);
  const motion = useRef(still);
  const zoom = useRef<Animation | undefined>(undefined);
  /** Whether anything still holds its hand-off (read at every frame while it plays). */
  const holding = useRef(held);
  /** The glow's bloom while it moves (none when still): cancelled, and the glow gone, should motion go off. */
  const bloom = useRef<Animation | undefined>(undefined);
  const playingClip = useRef<HTMLVideoElement | null>(null);
  const way = useRef<OpeningPath>('lamp');
  const { film, sound: soundUrl, motion: motionUrl } = plan;
  const [clipDone, setClipDone] = useState<{ url: string; ok: boolean } | null>(null);
  // A film with motion off as it comes, or one that cannot be read: one picture of it, standing still.
  const [stands] = useState(still);
  const photo = (stands || clipDone?.ok === false ? plan.still : undefined) ?? plan.photo;
  const times = openingTimesOf(plan);
  // The push-in clip is asked for, or not, once, as its photo starts to prepare: never with motion off then.
  const [asked, setAsked] = useState<{ photo: string | null; clip: boolean } | null>(null);
  if (prepare && asked?.photo !== photo) setAsked({ photo, clip: wantsMotion(plan, still) });
  const clipUrl = prepare && asked?.photo === photo && asked.clip ? motionUrl : undefined;
  /** Its push-in is asked for and not failed: the photo may show unzoomed before it moves (read as its photo decodes). */
  const clipComing = useRef(false);
  const clip: OpeningClip =
    clipUrl === undefined
      ? 'off'
      : clipDone?.url === clipUrl
        ? clipDone.ok
          ? 'ready'
          : 'failed'
        : 'loading';
  /** The pack's sound (main sends one with the mandir's photo only, never with Drashti's default photo). */
  const sound = useRef<OpeningSoundPlayer | null>(null);
  const [prepared, setPrepared] = useState<{ photo: string | null; decoded: boolean } | null>(null);
  const selected = prepared?.photo === photo ? prepared : null;
  const ready = prepare && selected !== null && clip !== 'loading';
  const showPhoto = prepare && photo !== null && selected?.decoded !== false;
  const path: OpeningPath = showPhoto ? openingPath(plan, still, clip) : 'lamp';
  // The reveal's colours, by the window's appearance (light or dark).
  const base = document.documentElement.dataset['base'];
  const light = revealLight(base);
  const glowSide = OPENING_REVEAL.glowWidth * 100;
  useLayoutEffect(() => {
    done.current = onDone;
    framed.current = onFrame;
    motion.current = still;
    holding.current = held;
    clipComing.current = clipUrl !== undefined && clip !== 'failed';
    way.current = path;
    if (still) {
      zoom.current?.cancel();
      // The glow stops moving and goes, leaving the photo (or the field) still.
      const glowing = bloom.current;
      if (glowing) {
        glowing.cancel();
        bloom.current = undefined;
        ref.current?.querySelector<HTMLElement>('[data-opening-glow]')?.style.setProperty('opacity', '0');
      }
      ref.current?.querySelector('[data-opening-lamp]')?.removeAttribute('data-lighting');
      // The push-in stops on its first frame, the whole photo, as the zoom is cancelled; a film, dark at its first,
      // where it is.
      const playing = playingClip.current;
      if (playing) {
        playing.pause();
        if (!film) playing.currentTime = 0;
      }
    }
  });

  // Keep the first result, including a fallback if the photo cannot be decoded in time.
  useLayoutEffect(() => {
    if (!prepare) return;
    const image = ref.current?.querySelector<HTMLImageElement>('[data-opening-photo]');
    const made = soundUrl ? openingSound(soundUrl) : null;
    sound.current = made;
    let cancelled = false;
    const decoding = image
      ? image.decode().then(
          () => true,
          () => false,
        )
      : Promise.resolve(false);
    void decoding.then((decoded) => {
      if (cancelled) return;
      // Its push-in still loading, the photo is up at once beneath it, unzoomed as the clip's first frame is (the
      // owner, 11 Dec ~23:54: "coulnt see the photo"); without one, it comes up as its zoom starts, a moment later.
      if (decoded && image && clipComing.current) image.style.opacity = '1';
      setPrepared((was) => (was?.photo === photo ? was : { photo, decoded }));
    });
    return () => {
      cancelled = true;
      made?.stop();
      if (sound.current === made) sound.current = null;
    };
  }, [photo, prepare, soundUrl]);
  // The push-in clip, once asked for: ready once it can play through, or failed if it cannot load or decode.
  useLayoutEffect(() => {
    const video = clipUrl ? ref.current?.querySelector<HTMLVideoElement>('[data-opening-clip]') : null;
    if (!clipUrl || !video) return;
    let cancelled = false;
    const settle = (ok: boolean) => () => {
      if (!cancelled) setClipDone((was) => (was?.url === clipUrl ? was : { url: clipUrl, ok }));
    };
    const onReady = settle(true);
    const onFail = settle(false);
    video.addEventListener('canplaythrough', onReady);
    video.addEventListener('error', onFail);
    return () => {
      cancelled = true;
      video.removeEventListener('canplaythrough', onReady);
      video.removeEventListener('error', onFail);
    };
  }, [clipUrl]);
  // Not ready, it waits READY_WAIT at most, counted once nothing else holds it: then the lamp lights in its place (a
  // clip not ready by then: today's still photo).
  useEffect(() => {
    const wait = photoWait(held, READY_WAIT);
    if (!prepare || ready || wait === null) return;
    const timer = setTimeout(() => {
      setPrepared((was) => (was?.photo === photo ? was : { photo, decoded: false }));
      if (clipUrl) setClipDone((was) => (was?.url === clipUrl ? was : { url: clipUrl, ok: false }));
    }, wait);
    return () => {
      clearTimeout(timer);
    };
  }, [clipUrl, held, photo, prepare, ready]);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !ready) return;
    const playing = animate(root, way.current, motion.current, film);
    zoom.current = playing.zoom;
    bloom.current = playing.glow;
    playingClip.current = playing.clip;
    let cancelled = false;
    // Its hand-off waits for what still holds it: every part stops where the whole would start going into the window,
    // and goes on once nothing holds it (a test that pauses it pauses each part itself, and is never resumed here).
    const handOff = times.fadeOut.start;
    let waiting = false;
    let endedHeld = false;
    // Once nothing holds it, it never waits again, should something hold for a moment after.
    let letGo = false;
    let handFrame = 0;
    // While it holds, no part can pass its hand-off however late a frame comes: each part's own timing ends there, and
    // the whole's fade, which starts there, stays on its first frame (its end time kept). A frame stops them there, but
    // a page busy across that point let the fade begin before that frame on the compositor, and a page busy longer let
    // it end while held (rehearsal 2, CI's Mac, 13 Dec). At any speed that frame comes in time, each part already where
    // its own timing ends, so it looks and times the same; let go, each part's own timing again, from where it waited.
    const kept = new Map<Animation, { iterations: number; endDelay: number }>();
    const keep = () => {
      for (const animation of playing.out) {
        const effect = animation.effect;
        if (!effect || kept.has(animation)) continue;
        const { delay = 0, duration, iterations = 1, endDelay = 0 } = effect.getTiming();
        const length = typeof duration === 'number' ? duration : 0;
        if (length <= 0 || delay + length * iterations <= handOff) continue;
        kept.set(animation, { iterations, endDelay });
        effect.updateTiming(
          delay >= handOff
            ? { iterations: 0, endDelay: endDelay + length * iterations }
            : { iterations: (handOff - delay) / length },
        );
      }
    };
    const unkeep = (at: number) => {
      for (const [animation, timing] of kept) animation.effect?.updateTiming(timing);
      kept.clear();
      // Let go after its hand-off without having waited (the page busy across it): its hand-off starts now.
      if (at > handOff)
        for (const animation of playing.out)
          if (animation.playState !== 'idle') animation.currentTime = handOff;
      if (endedHeld) {
        endedHeld = false;
        whenEnded();
      }
    };
    const watchHandOff = () => {
      const t = playing.fade.currentTime;
      const at = typeof t === 'number' ? t : 0;
      if (!holding.current) letGo = true;
      if (!letGo && kept.size === 0) keep();
      // A part cancelled meanwhile (its zoom and its glow's bloom, should motion go off) stays cancelled: pausing or
      // playing it would start it again (rehearsal 2's Mac: a transform in it with reduced motion, once let go).
      if (!waiting && !letGo && at >= handOff - HAND_OFF_EARLY) {
        waiting = true;
        for (const animation of playing.out) {
          if (animation.playState === 'idle') continue;
          animation.pause();
          animation.currentTime = handOff;
        }
        playing.clip?.pause();
      } else if (waiting && !holding.current) {
        waiting = false;
        unkeep(handOff);
        for (const animation of playing.out) if (animation.playState !== 'idle') animation.play();
        // Its push-in, stopped on its first frame should motion have gone off meanwhile, stays there.
        if (playing.clip && !motion.current) void playing.clip.play().catch(() => undefined);
      } else if (letGo && kept.size > 0) unkeep(at);
      if (waiting || (!letGo && at < handOff)) handFrame = requestAnimationFrame(watchHandOff);
    };
    if (holding.current) keep();
    handFrame = requestAnimationFrame(watchHandOff);
    // Its figures: at every frame from here, how far into its two seconds it is, until its end (a few seconds of
    // frames at most: a test that pauses it keeps it from its end).
    let frame = 0;
    if (framed.current) {
      let left = FIGURE_FRAMES;
      const tick = (at: number) => {
        const t = playing.fade.currentTime;
        const progress = typeof t === 'number' ? t : null;
        framed.current?.({ at, progress });
        // Counted from when nothing holds it: a long first start would else end them before it goes into the window.
        if (!holding.current) left -= 1;
        if (left > 0 && (progress === null || progress < times.end)) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }
    void playing.fade.ready
      .then(() => {
        if (!cancelled && showPhoto) sound.current?.start();
      })
      .catch(() => undefined);
    // Its end, once let go: should a page busy past its whole two seconds bring the fade to its end time while it holds
    // (staying on its first frame then), it ends only after its hand-off once let go.
    function whenEnded() {
      void playing.fade.finished
        .then(() => {
          if (cancelled) return;
          if (kept.size > 0) {
            endedHeld = true;
            return;
          }
          // The frame it ended at, for its figures: its end is said before that frame's own callbacks run.
          const at = document.timeline.currentTime;
          if (typeof at === 'number') framed.current?.({ at, progress: times.end });
          done.current?.();
        })
        .catch(() => undefined);
    }
    whenEnded();
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(handFrame);
      for (const animation of playing.out) animation.cancel();
      playing.clip?.pause();
      zoom.current = undefined;
      bloom.current = undefined;
      playingClip.current = null;
    };
  }, [film, photo, ready, showPhoto, times]);
  const fits = film ? 'object-cover' : 'object-contain';
  return (
    <div
      ref={ref}
      data-testid={testId}
      data-opening-motion={still ? 'still' : 'full'}
      data-opening-path={ready ? path : undefined}
      data-opening-held={held ? 'true' : 'false'}
      data-photos={showPhoto ? 1 : 0}
      aria-hidden="true"
      className={cx('isolate overflow-hidden', coverWhilePreparing && 'will-change-[opacity]', className)}
      style={{
        // The reveal's warm field, never black (shared/wallpapers/opening-light.ts): the window opened on it too, at start. With
        // its photo behind it, whole and centred as the window painted it from its first frame (preload/opening-start.ts)
        // and as its own image shows it, so the photo never goes while that image decodes.
        backgroundColor: film ? OPENING_FILM_FIELD : light.field,
        ...(showPhoto
          ? {
              backgroundImage: `url("${photo}")`,
              backgroundPosition: 'center',
              backgroundSize: film ? 'cover' : 'contain',
              backgroundRepeat: 'no-repeat',
            }
          : {}),
        visibility: !held && !ready && !coverWhilePreparing ? 'hidden' : undefined,
      }}
    >
      {prepare && showPhoto && (
        <img
          data-opening-photo={0}
          src={photo}
          alt=""
          draggable={false}
          decoding="async"
          // The whole photo, never cut to the window's shape (the warm field around it).
          className={cx(
            'absolute inset-0 size-full',
            fits,
            coverWhilePreparing && 'will-change-[opacity,transform]',
          )}
          style={{ opacity: 0 }}
        />
      )}
      {prepare && showPhoto && clipUrl !== undefined && clip !== 'failed' && (
        // The push-in clip over the photo (alpha.28): the photo's own box (both are 3:2, shown whole), silent.
        <video
          key={clipUrl}
          ref={letGoWhenGone}
          data-opening-clip=""
          src={clipUrl}
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          className={cx('absolute inset-0 size-full', fits, coverWhilePreparing && 'will-change-[opacity]')}
          style={{ opacity: 0 }}
        />
      )}
      {/* The lamp-light: over what it shows, which comes up through it (its ember while it holds). */}
      <div
        data-opening-glow=""
        className="pointer-events-none absolute will-change-transform"
        style={{
          left: `${String(50 - glowSide / 2)}%`,
          width: `${String(glowSide)}%`,
          aspectRatio: '1',
          top: '50%',
          // Its centre on the window's: half its height, which is a share of the width (margins count from it).
          marginTop: `${String(-glowSide / 2)}%`,
          backgroundImage: glowGradient(film ? 'dark' : base),
          ...(film ? { opacity: '0' } : glowAtRest(still)),
        }}
      />
      {prepare && !showPhoto && (
        <div
          data-opening-lamp=""
          className="absolute inset-0 flex items-center justify-center"
          style={{ visibility: held || !ready ? 'hidden' : undefined }}
        >
          {/* Drashti's Blender lamp, dark only (alpha.28, ui29 P13), once loaded; the drawn lamp first. */}
          <Art slot="emblem-opening" width={110} height={110}>
            <LitLamp size={110} />
          </Art>
        </div>
      )}
    </div>
  );
}
