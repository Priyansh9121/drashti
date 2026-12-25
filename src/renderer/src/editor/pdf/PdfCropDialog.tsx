import { useMemo, useRef, useState } from 'react';
import { slideCanvas } from '../../../../shared/pdf/document-page';
import type { CropRect, CropShape } from '../../../../shared/slides/picture-look';
import { FULL_CROP } from '../../../../shared/slides/picture-look';
import { PDF_CUT_WAIT } from '../../../../shared/pdf/pdf-work';
import { renderEditedSlide } from '../../../../shared/slides/slide-design';
import type { EditDoc } from '../../../../shared/decks/slide-edit';
import { slidesOf } from '../../../../shared/decks/slide-edit';
import { CropBox, CropShapes, cropForShape } from '../../pictures/CropBox';
import { cropReadout } from '../../pictures/crop-box';
import { PlacedInParent } from '../../render/slide/Placed';
import { SlideView } from '../../render/slide/SlideView';
import { Button } from '../../ui/buttons/Button';
import { Dialog } from '../../ui/dialogs/Dialog';
import { Field, Select } from '../../ui/panels/Field';
import { Crop } from '../../ui/drawing/icons';
import { plural } from '../../ui/drawing/text';
import { findSlide } from '../ops';
import { cropPdfPages, pagesToCut, type PdfCropPages, withoutEmptyEdge } from './pdf-crop';

/** The part of a page that shows (alpha.21), on this page, those ticked, or all: the rest is only hidden. */
export function PdfCropDialog({
  doc,
  slideId,
  ticked,
  offAir,
  onClose,
  onKeep,
}: {
  doc: EditDoc;
  slideId: string;
  ticked: readonly string[];
  offAir: boolean;
  onClose: () => void;
  /** `cut`: how many pages were. */
  onKeep: (next: EditDoc, cut: number) => Promise<boolean>;
}) {
  const slide = findSlide(doc, slideId);
  const canvas = slideCanvas(slide, doc);
  const several = ticked.length > 1;
  const [pages, setPages] = useState<PdfCropPages>(several ? 'ticked' : 'this');
  const [dragged, setDragged] = useState<CropRect>(slide?.documentPage?.crop ?? FULL_CROP);
  // The empty edge off is found again for the pages it is for, until the frame is dragged.
  const [edge, setEdge] = useState(false);
  const [shape, setShape] = useState<CropShape>('free');
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const blocked = busy || !offAir;
  const cut = useMemo(() => pagesToCut(doc, slideId, pages, ticked), [doc, slideId, pages, ticked]);
  const without = useMemo(() => withoutEmptyEdge(doc, cut), [doc, cut]);
  const crop = (edge ? without : null) ?? dragged;
  const put = (next: CropRect, kept: CropShape) => {
    setEdge(false);
    setShape(kept);
    setDragged(next);
  };
  const scopes: [PdfCropPages, string][] = [
    ['this', 'This page'],
    ...(several
      ? ([['ticked', `The ${String(ticked.length)} pages ticked`]] satisfies [PdfCropPages, string][])
      : []),
    ['every', `Every page (${String(slidesOf(doc).length)})`],
    ['odd', 'Pages 1, 3, 5 …'],
    ['even', 'Pages 2, 4, 6 …'],
  ];
  const which = cut.length === 1 && pages === 'this' ? 'this page' : plural(cut.length, 'page');
  return (
    <Dialog
      title="Cut the edges"
      subtitle="Drag the corners round the part to show. The rest is only hidden: you can bring it back."
      testId="pdf-crop-dialog"
      size="lg"
      onClose={busy ? null : onClose}
      footer={
        <>
          {!offAir && (
            <p role="status" className="mr-auto text-sm text-muted">
              {PDF_CUT_WAIT}
            </p>
          )}
          <Button disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={!offAir || !slide || cut.length === 0}
            onClick={() => {
              setBusy(true);
              void onKeep(cropPdfPages(doc, slideId, crop, pages, ticked), cut.length)
                .then((kept) => {
                  if (kept) onClose();
                })
                .finally(() => setBusy(false));
            }}
          >
            {crop.w === 1 && crop.h === 1 ? `Show all of ${which}` : `Cut ${which}`}
          </Button>
        </>
      }
    >
      <fieldset disabled={blocked} className="flex min-w-0 flex-wrap gap-5">
        <legend className="sr-only">The part to show</legend>
        <div
          data-testid="pdf-crop-page"
          data-a11y-picture
          className={`relative m-2 shrink-0 touch-none rounded-md border border-line bg-black ${blocked ? 'pointer-events-none' : ''}`}
          style={{
            aspectRatio: `${String(canvas.width)} / ${String(canvas.height)}`,
            width: `min(calc(100% - 1rem), 32rem, calc(min(27rem, 52vh) * ${String(canvas.width / canvas.height)}))`,
          }}
        >
          {slide && (
            <PlacedInParent
              fractional
              content={canvas}
              mode="fit"
              className="pointer-events-none absolute inset-0"
            >
              <SlideView slide={renderEditedSlide(doc, slide, true)} media="still" />
            </PlacedInParent>
          )}
          <div ref={area} className="absolute inset-0">
            <CropBox
              frame={area}
              picture={{ left: 0, top: 0, width: 100, height: 100 }}
              crop={crop}
              change={(next) => {
                if (blocked) return;
                setEdge(false);
                setDragged((was) => next((edge ? without : null) ?? was));
              }}
              shape={shape}
              turned={canvas}
              testId="pdf-crop-box"
              describedBy="pdf-crop-readout"
            />
          </div>
        </div>
        <div className="flex min-w-56 flex-1 flex-col items-start gap-3">
          {without && (
            <Button
              icon={Crop}
              onClick={() => {
                setShape('free');
                setEdge(true);
              }}
            >
              Cut the empty edge off
            </Button>
          )}
          <Button onClick={() => put(FULL_CROP, 'free')}>The whole page</Button>
          <div>
            <p className="mb-1 text-xs font-medium text-muted">Keep it this shape</p>
            <CropShapes
              shape={shape}
              choose={(next) => put(cropForShape(next, canvas, crop), next)}
              testId="pdf-crop-shapes"
              idPrefix="pdf-crop-shape"
            />
          </div>
          <Field label="Which pages">
            <Select
              value={pages}
              onChange={(e) => {
                const scope = scopes.find(([value]) => value === e.target.value);
                if (scope) setPages(scope[0]);
              }}
            >
              {scopes.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <p id="pdf-crop-readout" data-testid="crop-readout" className="text-xs text-muted tabular-nums">
            {cropReadout(crop)}
          </p>
        </div>
      </fieldset>
    </Dialog>
  );
}
