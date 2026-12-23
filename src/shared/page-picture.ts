import type { MediaElement, RenderSlide, SlideElement } from './model';
import type { Size } from './scaling';
import { fitElements } from './slide-size';
import type { EditDoc, EditSlide } from './slide-edit';
import { slidesOf } from './slide-edit';

/*
 * A PDF's page is its own picture, as the PDF prints it, in the editor, on every screen and in a saved PDF (alpha.31).
 * What is put on it lies over that picture. The page's own words and shapes are read beside it, to be chosen and
 * changed; only when one of them is changed is the page written anew, in Drashti's own letters, and its picture goes.
 */

/** Of the page itself: its picture, or one of its own objects read from the PDF. Left out for what was put on it. */
export type OfPage = 'picture' | 'object';

const ownObject = (element: SlideElement) => element.ofPage === 'object';
const unmarked = (element: SlideElement): SlideElement => {
  if (element.ofPage === undefined) return element;
  const { ofPage: _of, ...rest } = element;
  return rest;
};

/** What is drawn of an edited slide, and kept: the page's picture under what was put on it, or its own objects. */
export function drawnElements(slide: Pick<EditSlide, 'elements' | 'pagePicture'>): SlideElement[] {
  return slide.pagePicture
    ? [slide.pagePicture, ...slide.elements.filter((element) => !ownObject(element))]
    : slide.elements.some((element) => element.ofPage)
      ? slide.elements.map(unmarked)
      : slide.elements;
}

/** A stored page's elements as the editor has them: its picture apart, so nothing chooses or moves it. */
export function takePagePicture(elements: SlideElement[]): Pick<EditSlide, 'elements' | 'pagePicture'> {
  const picture = elements.find(
    (element): element is MediaElement => element.kind === 'image' && element.ofPage === 'picture',
  );
  return picture
    ? { pagePicture: picture, elements: elements.filter((element) => element !== picture) }
    : { elements };
}

/** A page with its picture as every screen shows it: on the presentation's own paper, black beside it, as before a mark. */
export function pageOnScreens(slide: RenderSlide, paper: Size): RenderSlide {
  if (slide.pageCrop || !slide.elements.some((element) => element.ofPage)) return slide;
  const elements = fitElements(slide.elements, slide, paper).map((element) => {
    if (element.kind !== 'image' || !element.ofPage) return element;
    const { ofPage: _of, crop, frame, ...picture } = element;
    if (!crop || picture.rotation) return { ...picture, frame, ...(crop ? { crop } : {}) };
    const [width, height] = [frame.width / crop.width, frame.height / crop.height];
    const [x, y] = [frame.x - crop.x * width, frame.y - crop.y * height].map(
      (n) => Math.round(n * 1000) / 1000,
    );
    return {
      ...picture,
      frame: { x: x ?? 0, y: y ?? 0, width: Math.round(width), height: Math.round(height) },
    };
  });
  return { ...slide, ...paper, background: '#000000', elements };
}

/** How many quarter turns to the right a page's picture has had, while it still is the whole of its page. */
export function turnsOfPage(slide: EditSlide, paper: Size): number | null {
  const picture = slide.pagePicture;
  if (!picture) return null;
  const turns = Math.round((picture.rotation ?? 0) / 90) % 4;
  const { x, y, width, height } = picture.frame;
  const [w, h] = turns % 2 ? [height, width] : [width, height];
  const about = (a: number, b: number) => Math.abs(a - b) <= 2;
  const middle = about(x + width / 2, paper.width / 2) && about(y + height / 2, paper.height / 2);
  return middle && about(w, paper.width) && about(h, paper.height) ? turns : null;
}

/** Said as it happens. */
export const PAGE_WRITTEN_ANEW =
  'This page is now written in Drashti’s own letters. Undo brings back the PDF’s.';

/** The page written anew: its own objects in the place of its picture. */
export function writtenAnew(slide: EditSlide): EditSlide {
  if (!slide.pagePicture) return slide;
  const { pagePicture: _picture, ...rest } = slide;
  return { ...rest, elements: slide.elements.map(unmarked) };
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** The page's own words, shapes and paper are as they were. */
function pageAsWas(was: EditSlide, now: EditSlide): boolean {
  const before = was.elements.filter(ownObject);
  const after = now.elements.filter(ownObject);
  return (
    before.length === after.length &&
    after.every((element, at) => same(element, before[at])) &&
    was.background === now.background &&
    same(was.darken, now.darken) &&
    same(was.design?.backdrop, now.design?.backdrop)
  );
}

/**
 * The document after a change, with each page written anew whose own words, shapes or paper the change touched. Turning
 * a page or giving it another size takes its picture along, and is none.
 */
export function writeChangedPages(before: EditDoc, next: EditDoc): { doc: EditDoc; anew: boolean } {
  const old = new Map(slidesOf(before).map((slide) => [slide.id, slide]));
  let anew = false;
  const page = (slide: EditSlide): EditSlide => {
    const was = old.get(slide.id);
    if (!slide.pagePicture || !was?.pagePicture || slide === was) return slide;
    // A copy of the page's own words is put on it, no longer of it.
    const own = new Set(was.elements.map((element) => element.id));
    const elements = slide.elements.map((element) => (own.has(element.id) ? element : unmarked(element)));
    const taken = elements.some((element, at) => element !== slide.elements[at])
      ? { ...slide, elements }
      : slide;
    // With none of its own words read (not yet, or its PDF is missing) its picture is all there is of it.
    if (!was.elements.some(ownObject) || !same(was.pagePicture, slide.pagePicture) || pageAsWas(was, taken))
      return taken;
    anew = true;
    return writtenAnew(taken);
  };
  const groups = next.groups.map((group) => {
    const slides = group.slides.map(page);
    return slides.some((slide, at) => slide !== group.slides[at]) ? { ...group, slides } : group;
  });
  return { doc: groups.some((group, at) => group !== next.groups[at]) ? { ...next, groups } : next, anew };
}
