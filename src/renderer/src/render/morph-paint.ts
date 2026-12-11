import type { morphLayers } from '../../../shared/deck-morph';
import type { SlideElement } from '../../../shared/model';

/*
 * A deck's own Morph on the two slide layers (alpha.28; shared/deck-morph.ts, the plan in assister/s59-notes/reports/
 * import28/morph-plan.md §4): each frame, the upper layer's background fades and its shapes fade, the lower layer's
 * background stays whole and its shapes are hidden, so every pixel is PowerPoint's own: a shape over the two backgrounds
 * blended. Written as a filter on each part (opacity() after the part's own filter) and the slide's own colour mixed
 * with transparent, never its opacity, which a deck's own effects write (render/deck-target-paint.ts). Each part it
 * touches is marked and put back as it was when the Morph is over (or another transition plays).
 */

export type MorphFrame = ReturnType<typeof morphLayers>;

/** A part of a slide the painter writes: an element's own (HTML or SVG), or a test's stand-in. */
type Part = HTMLElement | SVGElement;

const isPart = (el: Element): el is Part => 'dataset' in el && 'style' in el;

/*
 * A part this Morph has faded is marked data-morph-filter, keeping the filter it had before; a slide whose own colour it
 * has mixed, data-morph-colour, keeping the colour it had before.
 */

/** The slide layers a Morph has painted and not yet put back: no other layer is ever read (a plain box has nothing). */
const painted = new WeakSet<HTMLElement>();

const shareCss = (share: number) => String(Math.round(Math.min(1, Math.max(0, share)) * 10000) / 10000);

function fade(part: Part, share: number): void {
  const before = part.dataset['morphFilter'] ?? part.style.filter;
  if (share >= 1) {
    if (part.dataset['morphFilter'] !== undefined) {
      part.style.filter = before;
      delete part.dataset['morphFilter'];
    }
    return;
  }
  part.dataset['morphFilter'] = before;
  const filter = `${before ? `${before} ` : ''}opacity(${shareCss(share)})`;
  if (part.style.filter !== filter) part.style.filter = filter;
}

function colour(slide: Part, share: number): void {
  const before = slide.dataset['morphColour'] ?? slide.style.backgroundColor;
  if (share >= 1 || !before || before === 'transparent') {
    if (slide.dataset['morphColour'] !== undefined) {
      slide.style.backgroundColor = before;
      delete slide.dataset['morphColour'];
    }
    return;
  }
  slide.dataset['morphColour'] = before;
  slide.style.backgroundColor = `color-mix(in srgb, ${before} ${String(Number(shareCss(share)) * 100)}%, transparent)`;
}

/** A slide's background (its colour and its picture or gradient) at `background`, its other parts at `shapes`. */
function paintSlide(layer: HTMLElement | null, background: number, shapes: number): void {
  const slide = layer?.querySelector<HTMLElement>('[data-slide]');
  if (!layer || !slide) return;
  painted.add(layer);
  colour(slide, background);
  for (const part of Array.from(slide.children))
    if (isPart(part)) fade(part, part.dataset['slideBackdrop'] !== undefined ? background : shapes);
}

/** Puts back every part of `layer` a Morph faded, and its slide's own colour. */
function clearSlide(layer: HTMLElement | null): void {
  if (!layer || !painted.has(layer)) return;
  painted.delete(layer);
  for (const part of Array.from(layer.querySelectorAll<HTMLElement>('[data-morph-filter]'))) fade(part, 1);
  for (const slide of Array.from(layer.querySelectorAll<HTMLElement>('[data-morph-colour]')))
    colour(slide, 1);
}

/**
 * The two slide layers of a deck's own Morph at one moment (`frame`, shared/deck-morph.ts morphLayers), or as they are
 * drawn without one (null: whatever a Morph faded is put back). Which layer is above is the caller's (its z-index).
 */
export function paintMorph(
  layers: { in: HTMLElement | null; out: HTMLElement | null },
  frame: MorphFrame | null,
  _hidden: { in: ReadonlySet<string>; out: ReadonlySet<string> } = { in: new Set(), out: new Set() },
): void {
  if (!frame) {
    clearSlide(layers.in);
    clearSlide(layers.out);
    return;
  }
  const upper = frame.above === 'out' ? layers.out : layers.in;
  const lower = frame.above === 'out' ? layers.in : layers.out;
  paintSlide(upper, frame.background, frame.shapes);
  paintSlide(lower, 1, 0);
}

/** Red (alpha.28): not yet. */
export function paintMorphPairs(
  _layer: HTMLElement | null,
  _pairs: readonly { from: SlideElement; to: SlideElement }[],
  _t: number | null,
): void {}
