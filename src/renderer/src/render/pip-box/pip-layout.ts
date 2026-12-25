import type { PipLayer, PipPlace } from '../../../../shared/engine/state';
import {
  pipBoxPixels,
  pipLayoutBoxes,
  type PipLayout,
  type PipLayoutBoxKind,
} from '../../../../shared/pip/pip-layouts';
import type { Size } from '../../../../shared/screens/scaling';
import { seg } from '../transition/easing';
import { lerp } from '../../../../shared/lerp';
import {
  easeGlide,
  easeIn,
  easeOut,
  mixPose,
  pipAwayFrom,
  PIP_REST,
  type PipPose,
  type PipRect,
  pipRect,
  type PipRun,
} from './pip';

/*
 * The box up in its layout on a screen (alpha.28, P10; shared/pip/pip-layouts.ts), worked out as pure functions from the
 * engine's time so every screen draws the same. The slides (the show, as the main picture draws it) sit in their box,
 * made smaller whole; the box's own picture in its box. Going up, the slides glide from the whole screen into their
 * box as the box comes in by its motion (a fade, a scale or a slide); coming off, back. A Swap or another layout (into
 * one, out of one, or between two) glides both boxes from where they were to where they go, the one in front changing
 * halfway. Only transforms and opacity move, as the box always has (no blur, no filter). A box with no layout before
 * or after (Slides big, the box as it always was) has no frame here: render/pip-box/pip.ts draws it, untouched.
 */

/** Its border and corners. */
export interface PipBoxLook {
  border: boolean;
  rounded: boolean;
}

export interface PipLayoutFrame {
  /** Where the slides (the main picture) are drawn now, canvas pixels. */
  show: PipRect;
  showLook: PipBoxLook;
  /** Where the box is laid out (where it goes), and its pose from there now. */
  box: PipRect;
  boxPose: PipPose;
  boxLook: PipBoxLook;
  /** Which is in front. */
  front: PipLayoutBoxKind;
  /** The layout's colour behind both. */
  background: string;
}

interface Laid {
  show: PipRect;
  showLook: PipBoxLook;
  box: PipRect;
  boxLook: PipBoxLook;
  front: PipLayoutBoxKind;
  background: string;
}

const whole = (canvas: Size): PipRect => ({ x: 0, y: 0, width: canvas.width, height: canvas.height });

/** Both boxes as a layout lays them out, swapped or not; with none, the box at its place over the whole show. */
function laidOut(layout: PipLayout | undefined, swapped: boolean, place: PipPlace, canvas: Size): Laid {
  if (!layout)
    return {
      show: whole(canvas),
      showLook: { border: false, rounded: false },
      box: pipRect(place, canvas),
      boxLook: { border: place.border, rounded: place.rounded },
      front: 'speaker',
      background: '#000000',
    };
  const { slides, speaker, front } = pipLayoutBoxes(layout, swapped);
  return {
    show: pipBoxPixels(slides, canvas),
    showLook: { border: slides.border, rounded: slides.rounded },
    box: pipBoxPixels(speaker, canvas),
    boxLook: { border: speaker.border, rounded: speaker.rounded },
    front,
    background: layout.background,
  };
}

const lerpRect = (a: PipRect, b: PipRect, p: number): PipRect => ({
  x: Math.round(lerp(a.x, b.x, p)),
  y: Math.round(lerp(a.y, b.y, p)),
  width: Math.round(lerp(a.width, b.width, p)),
  height: Math.round(lerp(a.height, b.height, p)),
});

/** The box out of its place in a layout, from the screen's edges it is nearest. */
function away(layer: PipLayer, run: PipRun, box: PipRect, canvas: Size): PipPose {
  const right = box.x + box.width / 2 > canvas.width / 2;
  const bottom = box.y + box.height / 2 > canvas.height / 2;
  return pipAwayFrom(layer.place.motion, run.movement, box, right, bottom, canvas);
}

/** The box laid out at `to`, drawn where `from` is by its pose (a glide from there, from its top left). */
function glidePose(from: PipRect, to: PipRect, p: number): PipPose {
  return {
    opacity: 1,
    x: lerp(from.x - to.x, 0, p),
    y: lerp(from.y - to.y, 0, p),
    scaleX: lerp(to.width > 0 ? from.width / to.width : 1, 1, p),
    scaleY: lerp(to.height > 0 ? from.height / to.height : 1, 1, p),
    origin: 'top-left',
  };
}

/**
 * The box up's layout at `now` as `run` has it, or null when neither the box nor how it was has a layout (drawn as it
 * always was) or nothing is drawn.
 */
export function pipLayoutFrameAt(run: PipRun, now: number, canvas: Size): PipLayoutFrame | null {
  const { layer } = run;
  if (!layer || run.phase === 'gone') return null;
  if (layer.layout === undefined && run.from?.layout === undefined) return null;
  const end = laidOut(layer.layout, layer.swapped, layer.place, canvas);
  const t = now - run.start;
  const frame = (
    show: PipRect,
    boxPose: PipPose,
    front: PipLayoutBoxKind,
    box = end.box,
  ): PipLayoutFrame => ({
    show,
    showLook: end.showLook,
    box,
    boxPose,
    boxLook: end.boxLook,
    front,
    background: end.background,
  });
  switch (run.phase) {
    case 'still':
      return frame(end.show, PIP_REST, end.front);
    case 'in': {
      const p = seg(t, 0, run.length, easeIn(run.movement));
      return frame(
        lerpRect(whole(canvas), end.show, p),
        mixPose(away(layer, run, end.box, canvas), PIP_REST, p),
        end.front,
      );
    }
    case 'out': {
      const p = seg(t, 0, run.length, easeOut(run.movement));
      return frame(
        lerpRect(end.show, whole(canvas), p),
        mixPose(PIP_REST, away(layer, run, end.box, canvas), p),
        end.front,
      );
    }
    case 'swap':
    case 'move': {
      const was = run.from ? laidOut(run.from.layout, run.from.swapped, run.from.place, canvas) : end;
      const p = seg(t, 0, run.length, easeGlide(run.movement));
      const front = t < run.length / 2 ? was.front : end.front;
      return frame(lerpRect(was.show, end.show, p), glidePose(was.box, end.box, p), front);
    }
  }
}

/**
 * The slides (drawn at the canvas's size) made smaller whole into their box: one scale, in the middle of a box of
 * another shape, never cut; at its top left (canvas pixels).
 */
export function pipShowTransform(show: PipRect, canvas: Size): { x: number; y: number; scale: number } {
  const scale = Math.min(show.width / canvas.width, show.height / canvas.height);
  return {
    x: Math.round(show.x + (show.width - canvas.width * scale) / 2),
    y: Math.round(show.y + (show.height - canvas.height * scale) / 2),
    scale,
  };
}
