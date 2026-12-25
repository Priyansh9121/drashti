import type { RenderSlide, ShapeElement } from '../../../../shared/slides/model';

/** A full-canvas filled shape is part of the background; small rules and marks are ornaments. */
function ornament(element: RenderSlide['elements'][number], slide: RenderSlide): element is ShapeElement {
  if (element.kind !== 'shape') return false;
  const f = element.frame;
  const background =
    element.shape !== 'line' &&
    f.x <= 0 &&
    f.y <= 0 &&
    f.x + f.width >= slide.width &&
    f.y + f.height >= slide.height;
  return !background;
}

/** Words remain as hidden layout anchors in the picture part, preserving the designed darkening order. */
export function slidePart(slide: RenderSlide, part: 'pictures' | 'ornaments'): RenderSlide {
  if (part === 'pictures')
    return { ...slide, elements: slide.elements.filter((element) => !ornament(element, slide)) };
  const { backdrop: _backdrop, darken: _darken, deck: _deck, ...rest } = slide;
  return {
    ...rest,
    background: null,
    elements: slide.elements.filter((element) => ornament(element, slide)),
  };
}

const lines = (slide: RenderSlide) =>
  slide.elements.flatMap((element) => {
    if (element.kind !== 'text' || element.hidden) return [];
    return (element.runs ? element.runs.map((run) => run.text).join('') : element.text)
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  });

/** Whole shared lines only, after the caller has selected this screen's languages. */
export function sharedRefrainLines(from: RenderSlide | null, to: RenderSlide | null): readonly string[] {
  if (!from?.kirtan || !to?.kirtan) return [];
  const old = new Set(lines(from));
  return [...new Set(lines(to).filter((line) => old.has(line)))];
}
