import { smoothedProgress } from './deck-motion';
import type { Outline, Rect, SlideElement, TextRun } from './model';

/*
 * PowerPoint's Morph (p159:morph), drawn by Drashti's own engine (alpha.28; the plan: assister/s59-notes/reports/
 * import28/morph-plan.md). Each shape of the slide going is paired with one of the slide coming, by PowerPoint's own
 * rules (morphPairs); a pair moves, grows, turns and changes colour from one to the other (morphElement); what is not
 * paired fades, the going slide's shapes out and the coming slide's in, while the two backgrounds blend (morphCurves).
 * The curves are PowerPoint's own, measured frame by frame on its movie of deck13 (11 Dec 2026: 750 and 800 ms Morphs).
 */

/** Which of a slide's parts Morph pairs: whole shapes (PowerPoint's default), or each word or letter of their text. */
export type MorphOption = 'object' | 'word' | 'char';

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/**
 * How far each part of a Morph is at `progress` (0 to 1) of it, as PowerPoint's own movie shows (deck13-timed.mp4,
 * fitted on its 750 and 800 ms Morphs, which scale with their length):
 * - `background`: how far the coming slide's background is blended over the going one's, PowerPoint's ramp with a
 *   3% start and an 88% end (within 1.6% every frame); paired shapes move on it too.
 * - `out`: how much of the going slide's unpaired shapes shows: evenly gone between 1% and 21% of the way (5.7% at one
 *   frame on its steepest part, 8 ms; 1.2% rms).
 * - `in`: how much of the coming slide's unpaired shapes shows: from 39% of the way, slowing to whole at 98% (2.6%).
 */
export function morphCurves(progress: number): { background: number; out: number; in: number } {
  const p = clamp(progress);
  return {
    background: smoothedProgress(p, 0.03, 0.88),
    // Written from its end, so the quiet middle is exactly nothing (1 - x left 1e-16 at 21%).
    out: clamp((0.21 - p) / 0.2),
    in: smoothedProgress((p - 0.39) / 0.59, 0, 1),
  };
}

/** One shape of the going slide paired with one of the coming slide, by their element ids. */
export interface MorphPair {
  from: string;
  to: string;
}

/** A name PowerPoint's Morph always pairs by (its "!!" names), whatever the shape. */
const forced = (el: SlideElement): string | undefined =>
  el.name?.startsWith('!!') === true ? el.name : undefined;

/** The words each source shape holds on a slide (a shape with words is drawn as a shape and its words). */
function wordsBySource(list: readonly SlideElement[]): Map<string, string> {
  const words = new Map<string, string>();
  for (const el of list)
    if (el.kind === 'text' && el.sourceShapeId !== undefined)
      words.set(
        el.sourceShapeId,
        [words.get(el.sourceShapeId), el.text].filter((t) => t !== undefined).join('\n'),
      );
  return words;
}

const NO_WORDS: ReadonlyMap<string, string> = new Map();

/**
 * What a shape shows, for pairing by content: its words, its picture or video, its outline and the words it holds
 * (`words`, by source shape), its timer.
 */
function content(el: SlideElement, words: ReadonlyMap<string, string>): string {
  switch (el.kind) {
    case 'text':
      return `text:${el.text}`;
    case 'image':
    case 'video':
      return `${el.kind}:${el.mediaId}`;
    case 'shape':
      return `shape:${el.shape ?? 'rectangle'}:${el.shape === 'path' ? JSON.stringify(el.path ?? null) : ''}:${
        (el.sourceShapeId === undefined ? undefined : words.get(el.sourceShapeId)) ?? ''
      }`;
    case 'timer':
      return `timer:${el.timerId}`;
  }
}

/**
 * Which shapes of the going slide (`from`) become which of the coming slide (`to`), as PowerPoint's Morph pairs them,
 * each used once, in this order: the same "!!" name, whatever the shapes; then the same content (the same words, picture,
 * video, outline with the same words in it, or timer). Never by an ordinary name alone: deck13's own movie (11 Dec 2026)
 * fades a "slide-title" out where it stood and the next slide's "slide-title", other words, in elsewhere. In the slides'
 * own drawing order within each rule. Hidden shapes are never paired.
 */
export function morphPairs(from: readonly SlideElement[], to: readonly SlideElement[]): MorphPair[] {
  const pairs: MorphPair[] = [];
  const usedFrom = new Set<string>();
  const usedTo = new Set<string>();
  const shown = (list: readonly SlideElement[]) => list.filter((el) => el.hidden !== true);
  const going = shown(from);
  const coming = shown(to);
  const pairBy = (key: (a: SlideElement, b: SlideElement) => boolean) => {
    for (const b of coming) {
      if (usedTo.has(b.id)) continue;
      const a = going.find((candidate) => !usedFrom.has(candidate.id) && key(candidate, b));
      if (!a) continue;
      usedFrom.add(a.id);
      usedTo.add(b.id);
      pairs.push({ from: a.id, to: b.id });
    }
  };
  const goingWords = wordsBySource(going);
  const comingWords = wordsBySource(coming);
  pairBy((a, b) => forced(b) !== undefined && forced(a) === forced(b));
  pairBy(
    (a, b) =>
      forced(a) === undefined &&
      forced(b) === undefined &&
      content(a, goingWords) === content(b, comingWords),
  );
  return pairs;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function lerpRect(a: Rect, b: Rect, t: number): Rect {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    width: lerp(a.width, b.width, t),
    height: lerp(a.height, b.height, t),
  };
}

/** "#rgb", "#rrggbb" or "#rrggbbaa" as 0-255 channels and alpha 0-1; null for anything else. */
function rgba(color: string): [number, number, number, number] | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/iu.exec(color.trim())?.[1];
  if (!hex) return null;
  const full = hex.length === 3 ? hex.replace(/[0-9a-f]/giu, (c) => c + c) : hex;
  const at = (i: number) => parseInt(full.slice(i, i + 2), 16);
  return [at(0), at(2), at(4), full.length === 8 ? at(6) / 255 : 1];
}

const hex2 = (v: number) =>
  Math.round(Math.min(255, Math.max(0, v)))
    .toString(16)
    .padStart(2, '0');

/**
 * A colour part-way from `a` to `b`, each channel and the alpha evenly (sRGB, as PowerPoint blends a Morph's fill),
 * written "#rrggbb", or "#rrggbbaa" when not opaque. One that is not a hex colour changes at half way.
 */
export function morphColor(a: string, b: string, t: number): string {
  const from = rgba(a);
  const to = rgba(b);
  if (!from || !to) return t < 0.5 ? a : b;
  const alpha = lerp(from[3], to[3], t);
  const rgb = `#${hex2(lerp(from[0], to[0], t))}${hex2(lerp(from[1], to[1], t))}${hex2(lerp(from[2], to[2], t))}`;
  return alpha >= 1 ? rgb : `${rgb}${hex2(alpha * 255)}`;
}

const morphOutline = (a: Outline | null | undefined, b: Outline | null | undefined, t: number) =>
  a && b ? { color: morphColor(a.color, b.color, t), width: lerp(a.width, b.width, t) } : t < 0.5 ? a : b;

/** Runs of the same words, each one's colour and size blended; any other runs are the coming slide's. */
function morphRuns(a: TextRun[] | undefined, b: TextRun[] | undefined, t: number): TextRun[] | undefined {
  if (!a || !b) return b;
  if (a.length !== b.length || a.some((run, i) => run.text !== b[i]?.text)) return b;
  return b.map((run, i) => {
    const was = a[i];
    if (!was) return run;
    return {
      ...run,
      ...(was.color !== undefined && run.color !== undefined
        ? { color: morphColor(was.color, run.color, t) }
        : {}),
      ...(was.size !== undefined && run.size !== undefined ? { size: lerp(was.size, run.size, t) } : {}),
    };
  });
}

/**
 * A paired shape part-way (`t`, 0 to 1, on morphCurves' background curve): the coming slide's shape, its place and size
 * (each edge evenly), its turn (degrees, evenly, as written), its opacity and its colours (fill, outline, words) blended
 * from the going slide's, and a rectangle's corners, a picture's crop and its words' size. Content that differs (other
 * words, another picture) is the coming one's: the drawing cross-fades it (morphCurves' out and in).
 */
export function morphElement(from: SlideElement, to: SlideElement, t: number): SlideElement {
  const k = clamp(t);
  const base = {
    frame: lerpRect(from.frame, to.frame, k),
    rotation: lerp(from.rotation ?? 0, to.rotation ?? 0, k),
  };
  const opacity = (a: number | undefined, b: number | undefined) => lerp(a ?? 1, b ?? 1, k);
  if (to.kind === 'shape' && from.kind === 'shape')
    return {
      ...to,
      ...base,
      fill: to.fill !== null && from.fill !== null ? morphColor(from.fill, to.fill, k) : to.fill,
      cornerRadius: lerp(from.cornerRadius, to.cornerRadius, k),
      opacity: opacity(from.opacity, to.opacity),
      outline: morphOutline(from.outline, to.outline, k),
    };
  if (to.kind === 'text' && from.kind === 'text')
    return {
      ...to,
      ...base,
      opacity: opacity(from.opacity, to.opacity),
      style: {
        ...to.style,
        fontSize: lerp(from.style.fontSize, to.style.fontSize, k),
        color: morphColor(from.style.color, to.style.color, k),
      },
      ...(to.runs ? { runs: morphRuns(from.runs, to.runs, k) } : {}),
    };
  if ((to.kind === 'image' || to.kind === 'video') && (from.kind === 'image' || from.kind === 'video'))
    return {
      ...to,
      ...base,
      opacity: opacity(from.opacity, to.opacity),
      ...(from.crop && to.crop ? { crop: lerpRect(from.crop, to.crop, k) } : {}),
    };
  return { ...to, ...base };
}

/** Whether a pair shows the same thing at both ends (only its place, size, turn and colours change). */
export function morphSameContent(from: SlideElement, to: SlideElement): boolean {
  return content(from, NO_WORDS) === content(to, NO_WORDS);
}

/**
 * How the two slides' layers are drawn at `progress` so every pixel is PowerPoint's own (morph-plan.md §4): the
 * unpaired shapes of one slide over the two backgrounds blended. Until the quiet middle (from 21% to 39% of the way no
 * unpaired shape shows) the going slide's layer is above, its background fading out over the coming slide's, its
 * unpaired shapes fading out; from there the coming slide's layer is above, its background fading in, its unpaired
 * shapes fading in. The lower layer's shapes are hidden. Paired shapes go above both (morphElement), once drawn: until
 * then a slide where one pairs is approximate on import (native-deck-import.ts).
 */
export function morphLayers(progress: number): { above: 'out' | 'in'; background: number; shapes: number } {
  const curves = morphCurves(progress);
  return clamp(progress) < MORPH_SWAP
    ? { above: 'out', background: 1 - curves.background, shapes: curves.out }
    : { above: 'in', background: curves.background, shapes: curves.in };
}

/** Where the two layers change places: in the quiet middle, where neither slide's unpaired shapes show. */
export const MORPH_SWAP = 0.3;

/** The id suffixes of a pair's two copies, drawn above both slides while the Morph runs (render/morph-paint.ts). */
export const MORPH_FROM = '~morph-from';
export const MORPH_TO = '~morph-to';

/**
 * Each pair's two shapes as copies drawn above both slides while the Morph runs: the going one, then the coming one over
 * it, each unturned in its own box (the painter moves, turns and scales each onto the shape part-way: morphCopyPlace).
 */
export function morphCopies(
  pairs: readonly MorphPair[],
  from: readonly SlideElement[],
  to: readonly SlideElement[],
): SlideElement[] {
  const going = new Map(from.map((el) => [el.id, el]));
  const coming = new Map(to.map((el) => [el.id, el]));
  return pairs.flatMap((pair) => {
    const a = going.get(pair.from);
    const b = coming.get(pair.to);
    return a && b
      ? [
          { ...a, id: `${a.id}${MORPH_FROM}`, rotation: 0 },
          { ...b, id: `${b.id}${MORPH_TO}`, rotation: 0 },
        ]
      : [];
  });
}

/**
 * A copy drawn in its own box (`own`, unturned) moved onto the shape part-way (`at`): CSS's own translate, rotate and
 * scale, about the box's centre (each applied before the element's own transform, its flips).
 */
export function morphCopyPlace(
  own: Rect,
  at: { frame: Rect; rotation: number },
): { translate: string; rotate: string; scale: string } {
  const dx = at.frame.x + at.frame.width / 2 - (own.x + own.width / 2);
  const dy = at.frame.y + at.frame.height / 2 - (own.y + own.height / 2);
  const sx = own.width > 0 ? at.frame.width / own.width : 1;
  const sy = own.height > 0 ? at.frame.height / own.height : 1;
  return {
    translate: `${String(dx)}px ${String(dy)}px`,
    rotate: `${String(at.rotation)}deg`,
    scale: `${String(sx)} ${String(sy)}`,
  };
}

/** Red (alpha.28): not yet (today's: the backgrounds' curve). */
export function morphMove(progress: number): number {
  return morphCurves(progress).background;
}

/** Red (alpha.28): not yet (today's: no pair is exact). */
export function morphPairsExact(from: readonly SlideElement[], to: readonly SlideElement[]): boolean {
  return morphPairs(from, to).length === 0;
}
