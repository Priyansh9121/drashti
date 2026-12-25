import type { PresentationDoc, SlideInfo } from '../../../../shared/library/library';
import { keepSame } from './keep-same';

/*
 * A presentation read again after a slide was put in or taken out (alpha.27 F3, reports/n-a27-insertredraw.md):
 * keepSame keeps parts by their place, so in the group changed every slide after the change is matched with its
 * neighbour and comes as a new object, and its row draws its picture again (SlideView is memoised on its slide), though
 * the slide is just as it was. Here each slide of the presentation that keepSame did not keep is matched again with the
 * slide of the same id read before, and kept as that one where it is the same. Only when the presentation changed: a
 * read that changed nothing is `prev` itself, untouched (and walked once, as before).
 */

/** `kept` (keepSame(prev, next)) with each slide that moved kept as `prev` had it, by its id, where it is the same. */
export function keepSlides(prev: PresentationDoc, kept: PresentationDoc): PresentationDoc {
  if (kept === prev) return prev;
  const had = new Map<string, SlideInfo>();
  for (const group of prev.groups) for (const slide of group.slides) had.set(slide.id, slide);
  const groups = kept.groups.map((group) => {
    const slides = group.slides.map((slide) => {
      const was = had.get(slide.id);
      // Not there before, kept already, or its picture kept already (only its place in the order moved on).
      if (was === undefined || was === slide || was.slide === slide.slide) return slide;
      return keepSame(was, slide);
    });
    // A group none of whose slides were kept anew stays the very group keepSame gave.
    return slides.every((s, i) => s === group.slides[i]) ? group : { ...group, slides };
  });
  return groups.every((g, i) => g === kept.groups[i]) ? kept : { ...kept, groups };
}
