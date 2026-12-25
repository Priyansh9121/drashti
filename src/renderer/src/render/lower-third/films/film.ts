import type { CSSProperties } from 'react';
import type { LowerThirdFont } from '../../../../../shared/lower-thirds/templates/lower-third-fonts';

/*
 * The lower thirds with a story of their own (alpha.31): each comes, holds and goes in its own way, drawn by the
 * graphics chip behind words that are always the page's own text (FilmLowerThird.tsx). Everything here is worked out
 * from the show's clock alone, so every screen, a key and its fill and the stream draw the same moment.
 *
 * Lengths are in units: a 1920 by 1080 picture's pixels, at the size a lower third starts with.
 */

export type FilmPhase = 'in' | 'rest' | 'out';

/** "#rrggbb": the plate, the words on it, and the light it is lit or edged by. */
export interface FilmColours {
  ground: string;
  ink: string;
  light: string;
}

/** A row of words as the page writes it, in units from the plate's top left. */
export interface FilmRow {
  text: string;
  /** Which of the three lines it belongs to. */
  line: number;
  /** The way its whole line is read: Hebrew and Arabic from the right, their full stop at the left. */
  direction: 'ltr' | 'rtl';
  /** For a canvas: its size is `size` units. */
  family: string;
  weight: number;
  size: number;
  spacing: number;
  x: number;
  baseline: number;
  width: number;
}

/** The rows, and the plate they were laid out on. */
export interface FilmWords {
  rows: readonly FilmRow[];
  w: number;
  h: number;
}

export interface FilmFrame {
  phase: FilmPhase;
  /** Milliseconds into it; at rest always 0: nothing moves while the words are read. */
  ms: number;
  inMs: number;
  outMs: number;
  /** The plate, from the top left of the place it is drawn in. */
  box: { x: number; y: number; w: number; h: number };
  /** From the plate's sides to the picture's own, in units. */
  margin: { left: number; right: number };
  colours: FilmColours;
  /** How solid the plate is (the look's own setting). */
  opacity: number;
  words: FilmWords;
  /** Whether a logo stands beside the words: in a design's lead, where it has one. */
  logo: boolean;
  /** How much of the words' own relief is there: 1, but for a change of name, where it goes and comes with them. */
  said: number;
}

/** Where a line of words is: how clear, moved by how much, and uncovered from `from` to `to` (0 to 1) of its width. */
export interface WordPose {
  opacity: number;
  x?: number;
  y?: number;
  from?: number;
  to?: number;
}

/** What a drawing may use of the one context the page has. */
export interface FilmKit {
  /**
   * A program, asked for in `make` and first used in `paint`: the chip makes it ready between the two, beside the page.
   * One that cannot be made leaves this design to its card.
   */
  program(vertex: string, fragment: string): WebGLProgram;
  /** Draws the bound program over the whole place. */
  fill(): void;
  /** 256 by 256, repeating: four smooth noises, one a channel. */
  readonly noise: WebGLTexture;
  /** This frame's words over its plate, white by their opacity, with smaller copies (for soft light round them). */
  words(frame: FilmFrame, pixels: number): WebGLTexture;
}

export interface FilmPlace {
  /** The place drawn in, in units, and how many of its pixels go to one. */
  w: number;
  h: number;
  pixels: number;
}

export interface FilmDrawing {
  /**
   * For one with several programs: whether all are ready. Asked before `paint` until it says so, each time it makes one
   * more ready with a drawing of nothing, for the chip makes the last of a program at its first drawing.
   */
  ready?(frame: FilmFrame, place: FilmPlace): boolean;
  /** Draws this moment into the viewport it is given. Every state it needs, it sets; nothing is left on after it. */
  paint(frame: FilmFrame, place: FilmPlace): void;
}

export interface Film {
  font: LowerThirdFont;
  /** The size, weight and letter spacing (em) of the first, second and third line. */
  type: readonly (readonly [size: number, weight: 400 | 700, spacing: number])[];
  /** Room round the words: top, right, bottom, left. */
  pad: readonly [number, number, number, number];
  /** Room before the words for something of its own beside them; a logo stands in it. */
  lead?: number;
  /** Room round the plate its coming and going need: top, right, bottom, left (never past the picture's own sides). */
  bleed: readonly [number, number, number, number];
  colours: FilmColours;
  /** A line's own look on its plate. */
  line(colours: FilmColours, line: number): CSSProperties;
  words(frame: FilmFrame, line: number): WordPose;
  /** The plate without a graphics chip. */
  card(colours: FilmColours, logo: boolean): CSSProperties;
  make(gl: WebGL2RenderingContext, kit: FilmKit): FilmDrawing;
}

export const clamp = (x: number, low = 0, high = 1): number => (x < low ? low : x > high ? high : x);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** How far `ms` is from `a` to `b`, 0 to 1. */
export const part = (ms: number, a: number, b: number): number => clamp((ms - a) / (b - a));
export const smooth = (t: number): number => t * t * (3 - 2 * t);
export const easeOut = (t: number, power = 3): number => 1 - (1 - t) ** power;
export const easeIn = (t: number, power = 3): number => t ** power;
export const easeInOut = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** "#rrggbb" as light, not as the screen's numbers: 0 to 1, linear. */
export function linear(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1, 7), 16);
  const one = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return [one(((n >> 16) & 255) / 255), one(((n >> 8) & 255) / 255), one((n & 255) / 255)];
}

/** Two "#rrggbb" mixed as the screen mixes them: `t` of the second. */
export function blend(a: string, b: string, t: number): string {
  const [from, to] = [a, b].map((hex) => Number.parseInt(hex.slice(1, 7), 16)) as [number, number];
  const one = (shift: number) => Math.round(mix((from >> shift) & 255, (to >> shift) & 255, t)) << shift;
  return `#${(one(16) | one(8) | one(0)).toString(16).padStart(6, '0')}`;
}

export const luminance = (hex: string): number => {
  const [r, g, b] = linear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
