import type { Box } from '../frame';
import type { OnTop, Pose } from './popcorn-cast';

/** Who is drawn: a number of their own, the same from frame to frame. */
export const WHO = {
  bather: 0,
  talker: 10,
  sleeper: 12,
  popper: 13,
  sunny: 14,
  trick: 20,
  canopy: 31,
  head: 40,
  brim: 50,
  piece: 100,
  crumb: 300,
} as const;

/** Where everybody is drawn, one after another, the farthest first; all of it in the points of the room's picture. */
export interface Stage {
  /**
   * Somebody at `x`, `y`: their foot, or (`pivot`, a share of their height above it) what they turn about. `squash` above
   * 0 makes them wider and lower at once. `kind`: free, in the pot, or so near that they are out of focus.
   */
  put(
    who: number,
    pose: Pose,
    x: number,
    y: number,
    size: number,
    turn: number,
    squash: number,
    there: number,
    lit: number,
    pivot: number,
    kind: number,
  ): void;
  /** The lid, so far from where it was rendered, turned about its hinge. */
  lid(pose: Pose, x: number, y: number, turn: number, there: number): void;
  /** What is no picture: shade, steam, the bubble, a glow; its middle and half its size. */
  spot(kind: number, x: number, y: number, wide: number, high: number, there: number, more?: number): void;
  /** The heap, all across what is seen. */
  heap(seen: Box, there: number): void;
}
/** Those who stand on the numbers: the page draws them, for they are before the numbers. */
export interface Tops {
  top(
    who: number,
    pose: OnTop,
    x: number,
    y: number,
    size: number,
    turn: number,
    squash: number,
    there: number,
  ): void;
}

/** What is told to the kitchen as a whole. */
export interface Kitchen {
  /** The part of the picture that is seen, and where the time stands in it. */
  seen: Box;
  time: Box;
  seconds: number;
  /** How hot it is, how strongly the fire burns, how deep the dusk behind the numbers is: 0 to 1. */
  heat: number;
  fire: number;
  dusk: number;
  /** How steeply the lid's front edge rises, and whether it hides who is under it. */
  steep: number;
  hides: number;
  /** How far the heap has welled up, 0 to 1. */
  grown: number;
}
