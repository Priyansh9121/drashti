import type { Rect, RenderSlide, SlideElement, TextElement } from '../slides/model';
import { common, groundUnder, isGround, ofGround, reachOf, seenAt } from './page-ground';
import type { Size } from '../screens/scaling';
import { fitElements } from '../slides/slide-size';
import { pdfWordBaseline } from './pdf-word-font';
import type { EditDoc, EditSlide } from '../decks/slide-edit';
import { groundSchema, slidesOf } from '../decks/slide-edit';

/*
 * A PDF's page is its own picture, as the PDF prints it, in the editor, on every screen and in a saved PDF (alpha.31).
 * What is put on it lies over that picture. The page's own words and shapes are read beside it, to be chosen and
 * changed. One that is changed is written in Drashti's own letters over a patch of the page's ground, and the rest of
 * the page stays its picture; only where no patch can be cut is the whole page written anew.
 */

const ownObject = (element: SlideElement) => element.ofPage === 'object';
const unmarked = <E extends SlideElement>(element: E): E => {
  if (element.ofPage === undefined) return element;
  const { ofPage: _of, ...rest } = element;
  return rest as E;
};

/** What is drawn of an edited slide, and kept: the page's ground under what was put on it, or its own objects. */
export function drawnElements(slide: Pick<EditSlide, 'elements' | 'ground'>): SlideElement[] {
  return slide.ground
    ? [...slide.ground, ...slide.elements.filter((element) => !ownObject(element))]
    : slide.elements.some((element) => element.ofPage)
      ? slide.elements.map(unmarked)
      : slide.elements;
}

/** A stored page's elements as the editor has them: its ground apart, so nothing chooses or moves it. */
export function takeGround(elements: SlideElement[]): Pick<EditSlide, 'elements' | 'ground'> {
  const ground = elements.filter(ofGround);
  return isGround(ground) ? { ground, elements: elements.filter((e) => !ground.includes(e)) } : { elements };
}

/**
 * Those of the page's own objects, read again from its PDF, that were changed before: the one each patch fits best. What
 * lies behind it, a heading's band, is under the patch too, and still the page's own.
 */
export function changedBefore(
  page: readonly SlideElement[],
  ground: readonly SlideElement[],
): Set<SlideElement> {
  const size = (r: Rect) => r.width * r.height;
  const changed = new Set<SlideElement>();
  for (const patch of ground) {
    if (patch.ofPage !== 'patch') continue;
    const place = seenAt(patch);
    let [best, most]: [SlideElement | null, number] = [null, 0];
    for (const own of page) {
      const reach = reachOf(own);
      const both = common(place, reach);
      if (!both || size(both) <= 0.5 * size(reach)) continue;
      const fits = size(both) / (size(place) + size(reach) - size(both));
      if (fits > most) [best, most] = [own, fits];
    }
    if (best) changed.add(best);
  }
  return changed;
}

/** A page with its picture as every screen shows it: on the presentation's own paper, black beside it, as before a mark. */
export function pageOnScreens(slide: RenderSlide, paper: Size): RenderSlide {
  if (slide.pageCrop || !slide.elements.some((element) => element.ofPage)) return slide;
  const elements = fitElements(slide.elements, slide, paper).map((element) => {
    if (element.kind !== 'image' || element.ofPage !== 'picture') return unmarked(element);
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
  const picture = slide.ground?.[0];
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
export const LINE_WRITTEN_ANEW = 'This line is now in Drashti’s own letters. Undo brings back the PDF’s.';

/** How wide some words are in Drashti's own letters (measured where there are letters: the editor's window). */
export type WidthOf = (words: TextElement) => number;

/** A line's letters are made no smaller than this to be as wide as the print's. */
const SMALLEST = 0.8;

/** One of the page's own objects as its own on the page: words stay one line, as wide as the PDF has it. */
function writtenAs(now: SlideElement, own: SlideElement, widthOf: WidthOf, paper?: Rect): SlideElement {
  const free = unmarked(now);
  if (free.kind !== 'text' || own.kind !== 'text') return free;
  const width = widthOf(own);
  const wide = width > 0 ? Math.min(10, Math.max(0.1, own.frame.width / width)) : 1;
  const { fontFamily, fontSize } = free.style;
  // Drashti's letters are larger than most: where they are wider than the print's they are smaller first, then narrower.
  const small = fontSize === own.style.fontSize ? Math.min(1, Math.max(SMALLEST, wide)) : 1;
  const written = {
    ...free,
    frame: {
      ...free.frame,
      y: free.frame.y + fontSize * (1 - small) * pdfWordBaseline(fontFamily),
      height: free.frame.height * small,
    },
    style: { ...free.style, fontSize: fontSize * small, noWrap: true, stretch: wide / small },
  };
  return asWideAsItsWords(written, own, widthOf, paper);
}

/** A line of the page over a picture of that page in a saved PDF: there to be found and copied, too faint to be seen. */
export function faintLine(own: SlideElement, widthOf: WidthOf): SlideElement {
  if (!ownObject(own)) return own;
  const written = writtenAs(own, own, widthOf);
  return written.kind === 'text'
    ? { ...written, runs: undefined, style: { ...written.style, color: '#00000001' } }
    : written;
}

/** Where the paper is of a page that has its picture. */
const paperOf = ({ ground }: EditSlide): Rect | undefined => ground?.[0]?.frame;

/** How wide words may get on the paper, less a hundredth on each side: they grow from an edge, or from their middle. */
function mostOn(paper: Rect | undefined, from: number, share: number): number {
  if (!paper) return Infinity;
  const sides: [number, number][] = [
    [from - paper.x, share],
    [paper.x + paper.width - from, 1 - share],
  ];
  return Math.min(...sides.map(([room, part]) => (part ? (room - paper.width / 100) / part : Infinity)));
}

/** Letters are made no narrower than this for a longer line to stay on its page. */
const NARROWEST = 0.7;

/**
 * A stretched line whose words or look changed is as wide as they are now; one made wider by hand stays so. Where it
 * would run off the paper its letters are narrower, until it is shorter again.
 */
function asWideAsItsWords(
  now: TextElement,
  was: SlideElement | undefined,
  widthOf: WidthOf,
  paper?: Rect,
): TextElement {
  const { stretch } = now.style;
  if (stretch === undefined || was?.kind !== 'text' || now.frame.width !== was.frame.width) return now;
  const look = ({ stretch: _stretch, noWrap: _noWrap, ...style }: TextElement['style']) => style;
  if (now.text === was.text && same(now.runs, was.runs) && same(look(now.style), look(was.style))) return now;
  const natural = Math.max(1, widthOf(now));
  const { x } = now.frame;
  const share = { left: 0, center: 0.5, right: 1 }[now.style.align];
  const room = mostOn(now.rotation ? undefined : paper, x + share * was.frame.width, share);
  const first = was.style.stretch === undefined;
  const most = first ? Math.max(was.frame.width, room) : room;
  const own = !first && was.frame.width > room * 0.999 ? Math.max(stretch, 1) : stretch;
  const narrower = Math.min(own, Math.max(most / natural, NARROWEST));
  const width = Math.max(1, natural * narrower);
  const spare = share * (was.frame.width - width);
  return {
    ...now,
    frame: { ...now.frame, x: x + spare, width },
    style: narrower === stretch ? now.style : { ...now.style, stretch: narrower },
  };
}

/** The page written anew: its own objects in the place of its picture. */
export function writtenAnew(slide: EditSlide, widthOf: WidthOf): EditSlide {
  if (!slide.ground) return slide;
  const { ground: _ground, ...rest } = slide;
  return {
    ...rest,
    elements: slide.elements.map((el) =>
      ownObject(el) ? writtenAs(el, el, widthOf, paperOf(slide)) : unmarked(el),
    ),
  };
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Those of the page's own objects a change touched, or null where it touched its paper or their order. */
function changedObjects(was: EditSlide, now: EditSlide): SlideElement[] | null {
  const after = new Map(now.elements.filter(ownObject).map((element) => [element.id, element]));
  const [changed, kept]: SlideElement[][] = [[], []];
  for (const own of was.elements.filter(ownObject))
    (same(after.get(own.id), own) ? kept : changed)?.push(own);
  const order = [...after.keys()].filter((id) => kept?.some((element) => element.id === id));
  return was.background === now.background &&
    same(was.darken, now.darken) &&
    same(was.design?.backdrop, now.design?.backdrop) &&
    order.every((id, at) => id === kept?.[at]?.id)
    ? (changed ?? null)
    : null;
}

/** The page with its changed objects over patches of its ground; null where one cannot be cut. */
function patched(
  was: EditSlide,
  now: EditSlide,
  changed: SlideElement[],
  widthOf: WidthOf,
): EditSlide | null {
  const page = was.elements.filter(ownObject);
  const patches: SlideElement[] = [];
  for (const own of changed) {
    const patch = groundUnder(own, page, was.background);
    if (!patch) return null;
    patches.push(...patch);
  }
  const ground = [...(now.ground ?? []), ...patches];
  if (!groundSchema.safeParse(ground).success) return null;
  return {
    ...now,
    ground,
    elements: now.elements.map((element) => {
      const own = changed.find((each) => each.id === element.id);
      return own ? writtenAs(element, own, widthOf, paperOf(now)) : element;
    }),
  };
}

/** One of the page's own objects as it is typed in: over its patch, as it will be once its words are changed. */
export function openedForTyping(slide: EditSlide, id: string, widthOf: WidthOf): EditSlide {
  const own = slide.elements.find((element) => element.id === id);
  if (!slide.ground || !own || !ownObject(own)) return slide;
  return patched(slide, slide, [own], widthOf) ?? writtenAnew(slide, widthOf);
}

/**
 * The document after a change, with each of a page's own objects that the change touched written over a patch of the
 * page; where that cannot be, the whole page anew. Turning a page or giving it another size takes its ground along,
 * and touches none.
 */
export function writeChangedPages(
  before: EditDoc,
  next: EditDoc,
  widthOf: WidthOf,
): { doc: EditDoc; says: string | null } {
  const old = new Map(slidesOf(before).map((slide) => [slide.id, slide]));
  let says: string | null = null;
  const page = (slide: EditSlide): EditSlide => {
    const was = old.get(slide.id);
    if (!was || slide === was) return slide;
    const had = new Map(was.elements.map((element) => [element.id, element]));
    const elements = slide.elements.map((element) => {
      const own = had.get(element.id);
      // A copy of the page's own words is put on it, no longer of it.
      if (slide.ground && !own && ownObject(element))
        return writtenAs(element, element, widthOf, paperOf(slide));
      return element.kind === 'text' && !element.ofPage
        ? asWideAsItsWords(element, own, widthOf, paperOf(slide))
        : element;
    });
    const taken = elements.some((element, at) => element !== slide.elements[at])
      ? { ...slide, elements }
      : slide;
    // With none of its own words read (not yet, or its PDF is missing) its picture is all there is of it.
    if (!was.ground || !slide.ground || !was.elements.some(ownObject) || !same(was.ground, slide.ground))
      return taken;
    const changed = changedObjects(was, taken);
    if (changed?.length === 0) return taken;
    const mended = changed && patched(was, taken, changed, widthOf);
    if (mended) {
      const line = changed.some(
        ({ id, kind }) => kind === 'text' && taken.elements.some((el) => el.id === id),
      );
      if (line) says ??= LINE_WRITTEN_ANEW;
      return mended;
    }
    says = PAGE_WRITTEN_ANEW;
    return writtenAnew(taken, widthOf);
  };
  const groups = next.groups.map((group) => {
    const slides = group.slides.map(page);
    return slides.some((slide, at) => slide !== group.slides[at]) ? { ...group, slides } : group;
  });
  return { doc: groups.some((group, at) => group !== next.groups[at]) ? { ...next, groups } : next, says };
}
