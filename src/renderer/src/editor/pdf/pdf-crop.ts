import type { CropRect } from '../../../../shared/slides/picture-look';
import { pagePartSchema } from '../../../../shared/pdf/page-part';
import { slideCanvas } from '../../../../shared/pdf/document-page';
import type { EditDoc, EditSlide } from '../../../../shared/decks/slide-edit';
import { slidesOf } from '../../../../shared/decks/slide-edit';
import { boundsOf, unionOf } from '../canvas/geometry';

/** The page shown, those ticked in the list, or all of some kind. */
export type PdfCropPages = 'this' | 'ticked' | 'every' | 'odd' | 'even';

/** The PDF's pages a cut is for. */
export function pagesToCut(
  doc: EditDoc,
  slideId: string,
  pages: PdfCropPages,
  ticked: readonly string[] = [],
): EditSlide[] {
  return slidesOf(doc).filter(
    (slide, at) =>
      slide.documentPage?.ext === 'pdf' &&
      (pages === 'every' ||
        (pages === 'this'
          ? slide.id === slideId
          : pages === 'ticked'
            ? ticked.includes(slide.id)
            : at % 2 === (pages === 'odd' ? 0 : 1))),
  );
}

/**
 * What is left of these pages without the empty edge round what is on them, the same for each, so nothing on any of them
 * is cut. Null: nothing to take off, or a page that is one picture (a scan), whose edge cannot be told.
 */
export function withoutEmptyEdge(doc: EditDoc, pages: readonly EditSlide[]): CropRect | null {
  if (pages.length === 0) return null;
  let [left, top, right, bottom] = [1, 1, 0, 0];
  for (const page of pages) {
    const size = slideCanvas(page, doc);
    // What fills the page is its paper, not something on it.
    const on = page.elements
      .filter((el) => !el.hidden)
      .map((el) => boundsOf(el))
      .filter((b) => b.width < size.width * 0.98 || b.height < size.height * 0.98);
    const all = unionOf(on);
    if (!all) return null;
    left = Math.min(left, all.x / size.width);
    top = Math.min(top, all.y / size.height);
    right = Math.max(right, (all.x + all.width) / size.width);
    bottom = Math.max(bottom, (all.y + all.height) / size.height);
  }
  const share = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 1e4) / 1e4;
  const [x, y] = [share(left - 0.02), share(top - 0.02)];
  const [w, h] = [share(share(right + 0.02) - x), share(share(bottom + 0.02) - y)];
  return w > 0.05 && h > 0.05 && (w < 0.97 || h < 0.97) ? { x, y, w, h } : null;
}
/** The same part of a page: both the whole page (no crop), or the same edges. */
const samePart = (a: CropRect | undefined, b: CropRect | undefined): boolean =>
  a === undefined || b === undefined ? a === b : a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/**
 * A presentation step, without converting or changing any source page content. The same document when every chosen
 * page already shows that part (Keep crop as the dialog opened, or The whole page on whole pages): no step for Undo.
 */
export function cropPdfPages(
  doc: EditDoc,
  slideId: string,
  crop: CropRect,
  pages: PdfCropPages,
  ticked: readonly string[] = [],
): EditDoc {
  if (
    !pagePartSchema.safeParse(crop).success ||
    !slidesOf(doc).some((s) => s.id === slideId && s.documentPage?.ext === 'pdf')
  )
    return doc;
  const cut = new Set(pagesToCut(doc, slideId, pages, ticked));
  const whole = crop.x === 0 && crop.y === 0 && crop.w === 1 && crop.h === 1;
  const groups = doc.groups.map((group) => {
    const slides = group.slides.map((slide) => {
      if (!slide.documentPage || !cut.has(slide)) return slide;
      const { crop: was, ...ref } = slide.documentPage;
      if (samePart(was, whole ? undefined : crop)) return slide;
      return { ...slide, documentPage: { ...ref, ...(whole ? {} : { crop: { ...crop } }) } };
    });
    return slides.some((slide, n) => slide !== group.slides[n]) ? { ...group, slides } : group;
  });
  return groups.some((group, n) => group !== doc.groups[n]) ? { ...doc, groups } : doc;
}
