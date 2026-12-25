import type { EditDoc } from '../../../../shared/decks/slide-edit';
import { editingCanvas } from '../../../../shared/pdf/document-page';
import { turnedElement } from '../../../../shared/pdf/page-turn';
import { findSlide, mapSlide } from '../ops';

/** One real content edit; conversion/history is applied by the caller's commit. */
export function turnPdfPageRight(doc: EditDoc, slideId: string): EditDoc {
  if (doc.master?.id === slideId) return doc;
  const slide = findSlide(doc, slideId);
  if (slide?.documentPage?.ext !== 'pdf') return doc;
  const source = slide.documentPage;
  // Older optional rotation may not be applied to these native coordinates.
  // An explicit prepared pageSize is the unambiguous current canvas contract.
  if (!slide.pageSize && source.rotation) return doc;
  const size = slide.pageSize ?? editingCanvas(source, doc);
  return mapSlide(doc, slideId, (page) => ({
    ...page,
    pageSize: { width: size.height, height: size.width },
    documentPage: {
      ...source,
      rotation: 0,
      ...(source.crop
        ? {
            crop: {
              x: Math.max(0, Math.round((1 - source.crop.y - source.crop.h) * 1e10) / 1e10),
              y: source.crop.x,
              w: source.crop.h,
              h: source.crop.w,
            },
          }
        : {}),
    },
    elements: page.elements.map((element) => turnedElement(element, size.height)),
    ...(page.ground ? { ground: page.ground.map((element) => turnedElement(element, size.height)) } : {}),
    ...(page.guides
      ? {
          guides: {
            x: page.guides.y.map((y) => size.height - y).sort((a, b) => a - b),
            y: [...page.guides.x].sort((a, b) => a - b),
          },
        }
      : {}),
  }));
}
