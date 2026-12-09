import { useCallback, useEffect, useLayoutEffect } from 'react';
import type { RefObject } from 'react';
import { engineNow, onClockJump } from './clock';
import { EASE, seg } from './easing';

/*
 * alpha.27 (ui-output12): a lower third on air moves up out of the way of the standard messages' band as the band
 * comes in, in a quarter of a second, where before it jumped there while the band faded in. Timed by the engine's clock
 * from when the band went up (its first message's time up), so every screen, a key and fill pair and the stream draw
 * the same frame. Only a transform moves (it is laid out at its place from the start: nothing else moves for it). When
 * the band goes it moves back down the same way, from when the engine says the band went (`standardBandOff`, the A
 * wave). None under Black-out or the Logo, for one that went up after the band came or went (it comes in at its
 * place), or for a band put back after a restart. Reduced motion on the show computer never touches it: the audience
 * screens' motion is the show's own (docs/design.md, section 40).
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
 * and `down`, when the band went and where it was laid out while the band was up.
 */
export function liftGlideFor(o: {
  own: number;
  bottom: number;
  bandSince: number | undefined;
  shownAt: number;
  down?: { off: number; from: number } | null | undefined;
}): LiftGlide | null {
  // Clear of a band up: up from its own height as the band came in.
  if (o.bottom > o.own)
    return o.bandSince !== undefined && o.shownAt < o.bandSince
      ? { distance: o.bottom - o.own, start: o.bandSince }
      : null;
  // At its own height: down from where the band had it, as the band went.
  const down = o.down;
  if (!down || down.from <= o.bottom || o.shownAt >= down.off) return null;
  return { distance: o.bottom - down.from, start: down.off };
}

/** How far below its place (canvas px; above it: less than 0) it is drawn at `now`: all of it at first, 0 at the end. */
export function liftGlideOffset(glide: LiftGlide | null, now: number): number {
  if (!glide) return 0;
  const p = seg(now - glide.start, 0, LIFT_GLIDE_MS, EASE.out);
  return p >= 1 ? 0 : glide.distance * (1 - p);
}

/** The transform for that offset, to a hundredth of a pixel ('' at its place). */
export function liftGlideTransform(offset: number): string {
  const px = Math.round(offset * 100) / 100;
  return px === 0 ? '' : `translateY(${String(px)}px)`;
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
