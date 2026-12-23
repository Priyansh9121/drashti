import { legacyFontOf, slidesOf } from '../../../shared/slide-edit';
import type { TextElement } from '../../../shared/model';
import { PDF_CROP_WAIT } from '../../../shared/pdf-work';
import { commit, tell, useEditor } from './editor-store';
import { MakeSlideDialog } from './MakeSlideDialog';
import { findSlide, mapElements, styleBox } from './ops';
import { PdfCropDialog } from './PdfCropDialog';
import { PdfHandoutDialog } from './PdfHandoutDialog';
import { PdfInsertDialog } from './PdfInsertDialog';
import { PdfPagesDialog } from './PdfPagesDialog';
import { PdfTools } from './PdfTools';
import { restyle, selectedLook } from './runs-doc';
import { SourceLinkDialog } from './SourceLinkDialog';
import { activeText, finishTextEditing } from './TextBoxEditor';
import type { PdfWork } from './use-pdf-work';

/** PDF pages' row along the editor's top, on the page shown. `blocked`: a picture is coming, or the slides are busy. */
export function PdfRow({ work, blocked }: { work: PdfWork; blocked: boolean }) {
  const doc = useEditor((s) => s.doc);
  const slideId = useEditor((s) => s.slideId);
  const selection = useEditor((s) => s.selection);
  const editing = useEditor((s) => s.editing);
  const pdfTool = useEditor((s) => s.pdfTool);
  useEditor((s) => s.textTick);
  const shownPage = doc ? findSlide(doc, slideId) : undefined;
  const pdfBoxes =
    shownPage?.elements.filter(
      (element): element is TextElement =>
        element.kind === 'text' && selection.includes(element.id) && legacyFontOf(element) === null,
    ) ?? [];
  const pdfActive = editing && pdfBoxes.some((box) => box.id === editing) ? activeText() : null;
  const wordLook = pdfActive ? selectedLook(pdfActive.view.state) : {};
  const allMarked = (which: 'underline' | 'strike') =>
    pdfBoxes.length > 0 &&
    pdfBoxes.every((box) => (box.runs?.length ?? 0) > 0 && box.runs?.every((run) => run[which] === true));
  const underlined = wordLook.underline ?? allMarked('underline');
  const struckThrough = wordLook.strike ?? allMarked('strike');
  const applyPdfMark = (which: 'underline' | 'strike') => {
    if (pdfBoxes.length === 0) {
      work.chooseTool(which);
      return;
    }
    const state = useEditor.getState();
    const active = activeText();
    const value = which === 'underline' ? !underlined : !struckThrough;
    if (state.editing === active?.elementId && !active.view.state.selection.empty) {
      active.view.dispatch(restyle(active.view.state, { [which]: value }));
      return;
    }
    finishTextEditing();
    const now = useEditor.getState();
    if (!now.doc || !now.slideId) return;
    commit(
      mapElements(now.doc, now.slideId, now.selection, (element) =>
        element.kind === 'text' && legacyFontOf(element) === null
          ? styleBox(element, { [which]: value })
          : element,
      ),
    );
  };
  return (
    <PdfTools
      available={{
        highlight: true,
        underline: true,
        strike: true,
        draw: true,
        cover: true,
        rotateRight:
          !!shownPage?.pageSize ||
          (shownPage?.documentPage?.width !== undefined &&
            shownPage.documentPage.height !== undefined &&
            !shownPage.documentPage.rotation),
        deletePage: !!doc && slidesOf(doc).length > 1,
        insertPages: !!doc,
        saveCopy: !!doc,
        makeSlide: !!doc,
      }}
      activeTool={pdfTool}
      underlined={underlined}
      struckThrough={struckThrough}
      pending={work.pending}
      blocked={blocked}
      // Crop and x85's page actions wait while the stream is on air or recording; marks, Save,
      // a single Make a slide… and Save a PDF copy… go on during a show.
      pagesWait={!work.streamOff}
      onHighlight={() => work.chooseTool('highlight')}
      onUnderline={() => applyPdfMark('underline')}
      onStrikeThrough={() => applyPdfMark('strike')}
      onDraw={() => work.chooseTool('draw')}
      onCover={() => work.chooseTool('cover')}
      onCropPage={() => {
        void work.beginPageAction('crop');
      }}
      onRotateRight={work.turnPage}
      onDeletePage={work.deletePage}
      onInsertPages={work.openInsertion}
      onReplacePage={work.openReplacement}
      onExtractPages={() => {
        void work.beginPageAction('extract');
      }}
      onSplit={
        doc && slidesOf(doc).findIndex((page) => page.id === slideId) > 0
          ? () => {
              void work.beginPageAction('split');
            }
          : undefined
      }
      onHandout={() => {
        void work.beginPageAction('handout');
      }}
      onSaveCopy={() => {
        void work.saveCopy();
      }}
      onMakeSlide={work.openMakeSlide}
    />
  );
}

/** The windows of a PDF's page jobs, and the link to a page's source (which waits on the same one job). */
export function PdfDialogs({ work }: { work: PdfWork }) {
  const doc = useEditor((s) => s.doc);
  const slideId = useEditor((s) => s.slideId);
  const { inserting, linking, makingSlide, pageAction, replacing } = work;
  return (
    <>
      {linking && (
        <SourceLinkDialog
          doc={linking.doc}
          slideId={linking.slideId}
          stamp={linking.stamp}
          onClose={work.closeInsertion}
          onLinked={work.keepLinkedPage}
        />
      )}
      {makingSlide && <MakeSlideDialog base={makingSlide} onClose={work.closeMakeSlide} onMade={tell} />}
      {pageAction === 'crop' && doc && slideId && (
        <PdfCropDialog
          doc={doc}
          slideId={slideId}
          offAir={work.streamOff}
          onClose={work.endPageAction}
          onKeep={async (next) => {
            if (!(await work.mayWork(PDF_CROP_WAIT)) || useEditor.getState().doc !== doc) return false;
            commit(next, { select: [] });
            return true;
          }}
        />
      )}
      {pageAction === 'handout' && doc && (
        <PdfHandoutDialog
          doc={doc}
          onKeep={async (next) => {
            if (!(await work.mayWork()) || useEditor.getState().doc !== doc) return false;
            commit(next, { select: [] });
            return true;
          }}
          onClose={work.endPageAction}
        />
      )}
      {(pageAction === 'extract' || pageAction === 'split') && doc && slideId && (
        <PdfPagesDialog
          count={slidesOf(doc).length}
          page={slidesOf(doc).findIndex((page) => page.id === slideId)}
          split={pageAction === 'split'}
          onClose={work.endPageAction}
          onConfirm={work.extractPages}
        />
      )}
      {inserting && (
        <PdfInsertDialog
          replace={replacing}
          presentationId={inserting.doc.presentationId}
          stamp={inserting.stamp}
          onClose={work.closeInsertion}
          onInserted={work.keepInsertedPages}
        />
      )}
    </>
  );
}
