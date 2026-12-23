import type { SlideElement } from '../../../shared/model';
import type { EditDoc } from '../../../shared/slide-edit';
import { editingCanvas } from '../../../shared/document-page';
import { findSlide, mapSlide } from './ops';

/** Turn a native element around the page, keeping its own local content intact. */
function turnedElement(element: SlideElement, pageHeight: number): SlideElement {
  const { frame, rotation: originalRotation, ...content } = element;
  const cx = frame.x + frame.width / 2;
  const cy = frame.y + frame.height / 2;
  const rotation = ((((originalRotation ?? 0) + 90) % 360) + 360) % 360;
  return {
    ...content,
    frame: { ...frame, x: pageHeight - cy - frame.width / 2, y: cx - frame.height / 2 },
    ...(rotation ? { rotation } : {}),
  };
}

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
