import { useCallback, useEffect, useLayoutEffect } from 'react';
import type { RefObject } from 'react';
import { engineNow, onClockJump } from './clock';
import { EASE, seg } from './easing';

/*
 * alpha.27 (ui-output12): a lower third on air moves up out of the way of the standard messages' band as the band
 * comes in, in a quarter of a second, where before it jumped there while the band faded in. Timed by the engine's clock
 * from when the band went up (its first message's time up), so every screen, a key and fill pair and the stream draw
 * the same frame. Only a transform moves (it is laid out at its place from the start: nothing else moves for it). It
 * goes down at once when the band goes, as the band goes at once. None with reduced motion, under Black-out or the
 * Logo, for one that went up after the band (it comes in at its place), or for a band put back after a restart.
 */

export const LIFT_GLIDE_MS = 250;

/** A lower third moving up to its place: how far below it it starts (canvas px), and when (the engine's clock). */
export interface LiftGlide {
  distance: number;
  start: number;
}

/** Whether this window's computer asks for reduced motion. */
export const reducedMotion = (): boolean =>
  (globalThis as { matchMedia?: (query: string) => { matches: boolean } }).matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  ).matches === true;

/**
 * The move a lower third makes, if any: `own` its own distance from the bottom, `bottom` where it is laid out (clear of
 * the band), `bandSince` when the band went up (left out: none up, or put back with no time), `shownAt` when it went up.
 */
export function liftGlideFor(o: {
  own: number;
  bottom: number;
  bandSince: number | undefined;
  shownAt: number;
  reduced: boolean;
}): LiftGlide | null {
  if (o.reduced || o.bandSince === undefined || o.bottom <= o.own || o.shownAt >= o.bandSince) return null;
  return { distance: o.bottom - o.own, start: o.bandSince };
}

/** How far below its place (canvas px) it is drawn at `now`: all the way at the start, 0 from its end on. */
export function liftGlideOffset(glide: LiftGlide | null, now: number): number {
  if (!glide) return 0;
  const p = seg(now - glide.start, 0, LIFT_GLIDE_MS, EASE.out);
  return p >= 1 ? 0 : glide.distance * (1 - p);
}

/** The transform for that offset ('' at its place). */
export const liftGlideTransform = (offset: number): string =>
  offset > 0 ? `translateY(${String(Math.round(offset * 100) / 100)}px)` : '';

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
    const offset = liftGlideOffset(distance > 0 ? { distance, start } : null, engineNow());
    const transform = liftGlideTransform(offset);
    if (el.style.transform !== transform) el.style.transform = transform;
    return offset > 0;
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
