import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';
import { engineNow, onClockJump } from '../timer/clock';
import { EASE, seg } from './easing';

/*
 * alpha.27 (ui-output12): a lower third on air moves up out of the way of the standard messages' band as the band
 * comes in, in a quarter of a second, where before it jumped there while the band faded in. Timed by the engine's clock
 * from when the band went up (its first message's time up), so every screen, a key and fill pair and the stream draw
 * the same frame. Only a transform moves (it is laid out at its place from the start: nothing else moves for it). When
 * the band goes it moves back down the same way, from when the engine says the band went (`standardBandOff`, the A
 * wave). A band that comes or goes while it is still moving moves it on from where it is drawn then, never from its
 * laid-out place (the A wave: it jumped first). None under Black-out or the Logo, for one that went up after the band
 * came or went (it comes in at its place), or for a band put back after a restart. Reduced motion on the show computer
 * never touches it: the audience screens' motion is the show's own (docs/design.md, section 40).
 */

export const LIFT_GLIDE_MS = 250;

/**
 * A lower third moving to its place: how far below it it starts (canvas px; less than 0: above it, moving down), and
 * when (the engine's clock).
 */
export interface LiftGlide {
  distance: number;
  start: number;
}

/**
 * The move a lower third makes, if any: `own` its own distance from the bottom, `bottom` where it is laid out (clear of
 * the band), `bandSince` when the band went up (left out: none up, or put back with no time), `shownAt` when it went up,
 * and `down`, when the band last went and where it was drawn then.
 */
export function liftGlideFor(o: {
  own: number;
  bottom: number;
  bandSince: number | undefined;
  shownAt: number;
  down?: { off: number; from: number } | null | undefined;
}): LiftGlide | null {
  const down = o.down;
  // Clear of a band up: up from its own height as the band came in, or from where it was drawn then, still on its way
  // down from a band that went just before (the A wave).
  if (o.bottom > o.own) {
    if (o.bandSince === undefined || o.shownAt >= o.bandSince) return null;
    const from =
      down && down.off <= o.bandSince && o.shownAt < down.off && down.from > o.own
        ? liftGlideHeight(o.own, { distance: o.own - down.from, start: down.off }, o.bandSince)
        : o.own;
    return { distance: o.bottom - from, start: o.bandSince };
  }
  // At its own height: down from where it was drawn as the band went.
  if (!down || down.from <= o.bottom || o.shownAt >= down.off) return null;
  return { distance: o.bottom - down.from, start: down.off };
}

/** How far below its place (canvas px; above it: less than 0) it is drawn at `now`: all of it at first, 0 at the end. */
export function liftGlideOffset(glide: LiftGlide | null, now: number): number {
  if (!glide) return 0;
  const p = seg(now - glide.start, 0, LIFT_GLIDE_MS, EASE.out);
  return p >= 1 ? 0 : glide.distance * (1 - p);
}

/** Where it is drawn at `at` (canvas px up from the bottom), laid out `bottom` up: less what it has still to move. */
export function liftGlideHeight(bottom: number, glide: LiftGlide | null, at: number): number {
  return bottom - liftGlideOffset(glide, at);
}

/** The transform for that offset, to a hundredth of a pixel ('' at its place). */
export function liftGlideTransform(offset: number): string {
  const px = Math.round(offset * 100) / 100;
  return px === 0 ? '' : `translateY(${String(px)}px)`;
}

/**
 * The move a lower third, or a box in a corner (alpha.28, render/pip-box/PipLayerView.tsx), makes at this drawing, as
 * liftGlideFor works it out (`shown`: whether it is up at all). Where it was drawn when the band went is kept from the
 * drawing before: where it was laid out and how it was moving (set while drawing, and only when one of those changed,
 * so a second drawing sets nothing).
 */
export function useBandGlide(o: {
  shown: boolean;
  own: number;
  bottom: number;
  shownAt: number;
  bandSince: number | undefined;
  bandOff: number | undefined;
}): LiftGlide | null {
  const { shown, own, bottom, shownAt, bandSince, bandOff } = o;
  const [was, setWas] = useState<{ bottom: number; bandOff: number | undefined; glide: LiftGlide | null }>({
    bottom,
    bandOff,
    glide: null,
  });
  const [down, setDown] = useState<{ off: number; from: number } | null>(null);
  const went = bandOff !== undefined && bandOff !== was.bandOff;
  const lastDown = went ? { off: bandOff, from: liftGlideHeight(was.bottom, was.glide, bandOff) } : down;
  const glide = shown ? liftGlideFor({ own, bottom, bandSince, shownAt, down: lastDown }) : null;
  if (
    was.bottom !== bottom ||
    was.bandOff !== bandOff ||
    was.glide?.distance !== glide?.distance ||
    was.glide?.start !== glide?.start
  ) {
    setWas({ bottom, bandOff, glide });
    if (went) setDown(lastDown);
  }
  return glide;
}

/**
 * Draw the move frame by frame from the engine's time on `ref`'s transform until it is at its place, and again when
 * the clock jumps (a test holding it). Each drawing also carries the frame for the moment it was worked out for.
 */
export function useLiftGlide(ref: RefObject<HTMLElement | null>, glide: LiftGlide | null): void {
  const distance = glide?.distance ?? 0;
  const start = glide?.start ?? 0;
  const paint = useCallback((): boolean => {
    const el = ref.current;
    if (!el) return false;
    const offset = liftGlideOffset(distance !== 0 ? { distance, start } : null, engineNow());
    const transform = liftGlideTransform(offset);
    if (el.style.transform !== transform) el.style.transform = transform;
    return transform !== '';
  }, [ref, distance, start]);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      cancelAnimationFrame(frame);
      if (paint()) frame = requestAnimationFrame(tick);
    };
    tick();
    const off = onClockJump(tick);
    return () => {
      off();
      cancelAnimationFrame(frame);
    };
  }, [paint]);
  // After every drawing, before it is shown.
  useLayoutEffect(() => {
    paint();
  });
}
