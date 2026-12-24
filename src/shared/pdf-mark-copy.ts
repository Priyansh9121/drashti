import { degrees, PDFDocument } from 'pdf-lib';
import { shownBox } from './pdf-crop-copy';

/** What was done to a page of the PDF: turned to the right so often, and what was put on it, printed on clear paper. */
export interface PageMarks {
  turns?: number;
  over?: Uint8Array;
}

/** The original pages turned, with what was put on them over them; the pages' own contents are not touched. */
export async function markPdfCopy(
  data: Uint8Array,
  pages: readonly (PageMarks | undefined)[],
): Promise<Uint8Array> {
  if (!pages.some((page) => Boolean(page?.turns) || page?.over !== undefined)) return data;
  const doc = await PDFDocument.load(data.slice(), { updateMetadata: false });
  if (pages.length !== doc.getPageCount()) throw new Error('The PDF page count does not match.');
  for (const [index, page] of doc.getPages().entries()) {
    const { turns = 0, over } = pages[index] ?? {};
    const angle = (((page.getRotation().angle + 90 * turns) % 360) + 360) % 360;
    if (turns) page.setRotation(degrees(angle));
    if (!over) continue;
    const [marks] = await doc.embedPdf(over);
    if (!marks) throw new Error('The printed marks have no page.');
    const { x, y, width, height } = shownBox(page);
    // The sheet stands upright as the page is shown: its first corner is another corner of a page shown turned.
    const shown = angle % 180 ? { width: height, height: width } : { width, height };
    page.drawPage(marks, {
      x: angle === 90 || angle === 180 ? x + width : x,
      y: angle === 180 || angle === 270 ? y + height : y,
      ...shown,
      rotate: degrees(angle),
    });
  }
  return doc.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false });
}
