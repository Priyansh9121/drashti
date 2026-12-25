import { type EditDoc, type EditSlide, legacyFontOf, slidesOf } from '../../../../shared/decks/slide-edit';
import type { TextElement } from '../../../../shared/slides/model';
import { PDF_CUT_WAIT } from '../../../../shared/pdf/pdf-work';
import { Button } from '../../ui/buttons/Button';
import { Dialog } from '../../ui/dialogs/Dialog';
import { Notice } from '../../ui/dialogs/Notice';
import { plural } from '../../ui/drawing/text';
import { useState } from 'react';
import { slidesToActOn } from '../chosen-slides';
import { commit, sayDone, tell, useEditor } from '../editor-store';
import { MakeSlideDialog } from '../MakeSlideDialog';
import { findSlide, mapElements, styleBox } from '../ops';
import { PdfCropDialog } from './PdfCropDialog';
import { PdfHandoutDialog } from './PdfHandoutDialog';
import { PdfInsertDialog } from './PdfInsertDialog';
import { PdfAllPages, PdfCopyOut } from './PdfPagesDialog';
import { PdfTools } from './PdfTools';
import { restyle, selectedLook } from '../words/runs-doc';
import { SourceLinkDialog } from '../source/SourceLinkDialog';
import { activeText, finishTextEditing } from '../words/TextBoxEditor';
import type { PdfWork } from '../use-pdf-work';

/**
 * PDF pages' row along the editor's top, on the page shown, with the rare jobs too (`all`). `blocked`: a picture is
 * coming, or the slides are busy.
 */
export function PdfRow({ work, blocked, all = true }: { work: PdfWork; blocked: boolean; all?: boolean }) {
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
  const pages = useEditor((s) => slidesToActOn(s).length);
  const turned = (page: EditSlide | undefined) =>
    !!page?.pageSize || (page?.documentPage?.width !== undefined && !page.documentPage.rotation);
  return (
    <PdfTools
      all={all}
      tool={pdfTool}
      underlined={underlined}
      struckThrough={struckThrough}
      pages={pages}
      blocked={blocked || work.pending === 'insert-pages'}
      saving={work.pending === 'save-copy'}
      copied={work.copied}
      // What reads or changes whole pages waits while the stream is on air or recording; the rest goes on.
      pagesWait={!work.streamOff}
      canTurn={pages > 0 && turned(shownPage)}
      canSplit={!!doc && slidesOf(doc)[0]?.id !== slideId}
      onTool={(tool) => {
        if (tool === 'underline' || tool === 'strike') applyPdfMark(tool);
        else work.chooseTool(tool);
      }}
      onTurn={work.turnPages}
      onCut={() => void work.beginPageAction('crop')}
      onAdd={work.openInsertion}
      onAllPages={work.openAllPages}
      onMakeSlide={work.openMakeSlide}
      onSave={() => void work.saveCopy()}
      onSwap={work.openReplacement}
      onCopyOut={() => void work.beginPageAction('extract')}
      onSplit={() => void work.beginPageAction('split')}
      onEveryPage={() => void work.beginPageAction('handout')}
    />
  );
}

/** The windows of a PDF's page jobs, and the link to a page's source (which waits on the same one job). */
export function PdfDialogs({ work }: { work: PdfWork }) {
  const doc = useEditor((s) => s.doc);
  const slideId = useEditor((s) => s.slideId);
  const { inserting, linking, makingSlide, pageAction, replacing } = work;
  /** A change made in a window of its own, kept unless the slides are others by now; said in a line. */
  const keep = async (before: EditDoc, next: EditDoc, said: string, waits?: string) => {
    if (!(await work.mayWork(waits)) || useEditor.getState().doc !== before) return false;
    commit(next, { select: [] });
    if (next !== before) sayDone(said);
    return true;
  };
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
          ticked={useEditor.getState().chosenSlides}
          offAir={work.streamOff}
          onClose={work.endPageAction}
          onKeep={(next, cut) => keep(doc, next, `The edges of ${plural(cut, 'page')} cut.`, PDF_CUT_WAIT)}
        />
      )}
      {pageAction === 'handout' && doc && (
        <PdfHandoutDialog
          doc={doc}
          onKeep={(next) => keep(doc, next, 'The words are on every page.')}
          onClose={work.endPageAction}
        />
      )}
      {pageAction === 'all' && (
        <PdfAllPages
          onTurn={work.turnPages}
          onCopyOut={() => void work.beginPageAction('extract')}
          onClose={work.endPageAction}
        />
      )}
      {pageAction === 'extract' && doc && (
        <PdfCopyOut
          doc={doc}
          first={slidesToActOn(useEditor.getState())}
          onClose={work.endPageAction}
          onConfirm={work.extractPages}
        />
      )}
      {pageAction === 'split' && doc && slideId && (
        <SplitPages doc={doc} slideId={slideId} onClose={work.endPageAction} onSplit={work.extractPages} />
      )}
      {inserting && (
        <PdfInsertDialog
          replace={replacing}
          doc={inserting.doc}
          slideId={inserting.slideId}
          stamp={inserting.stamp}
          onClose={work.closeInsertion}
          onInserted={work.keepInsertedPages}
        />
      )}
    </>
  );
}

/** Before the page shown: what is from it on becomes a presentation of its own. */
function SplitPages({
  doc,
  slideId,
  onSplit,
  onClose,
}: {
  doc: EditDoc;
  slideId: string;
  onSplit: (pages: number[], file: boolean) => Promise<string | null>;
  onClose: () => void;
}) {
  const pages = slidesOf(doc);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const at = pages.findIndex((page) => page.id === slideId);
  const split = async () => {
    setBusy(true);
    const message = await onSplit(
      pages.slice(at).map((_, i) => at + i),
      false,
    ).catch(() => 'The pages could not be split. Close this and try again.');
    setBusy(false);
    if (message) setProblem(message);
    else onClose();
  };
  return (
    <Dialog
      title={`Split in two before page ${String(at + 1)}?`}
      size="sm"
      testId="pdf-pages-dialog"
      onClose={busy ? null : onClose}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" waits={busy} onClick={() => void split()}>
            {busy ? 'Splitting…' : 'Split in two'}
          </Button>
        </>
      }
    >
      <p className="text-sm">
        {at === 1 ? 'Page 1 stays' : `Pages 1 to ${String(at)} stay`} here.{' '}
        {at + 1 === pages.length
          ? `Page ${String(at + 1)} becomes`
          : `Pages ${String(at + 1)} to ${String(pages.length)} become`}{' '}
        a new presentation in the library. Undo joins them again.
      </p>
      {problem && (
        <Notice tone="warning" className="mt-3">
          {problem}
        </Notice>
      )}
    </Dialog>
  );
}
