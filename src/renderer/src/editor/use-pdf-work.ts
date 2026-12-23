import { useCallback, useEffect, useRef, useState } from 'react';
import { slidesOf, type EditDoc, type EditSlide } from '../../../shared/slide-edit';
import { PDF_CROP_WAIT, PDF_PAGES_WAIT, pdfAcknowledged, pdfOffAir } from '../../../shared/pdf-work';
import {
  allowSourceContent,
  commit,
  noteOutside,
  revokeSourceContent,
  select,
  showSlide,
  tell,
  useEditor,
} from './editor-store';
import type { MakeSlideBase } from './MakeSlideDialog';
import { addSlideAfter, changeSlide } from './ops';
import { isPdfPage, visibleEditorGroup } from './pdf-context';
import type { PdfCanvasTool } from './pdf-marks';
import { deletePdfPage, turnPdfPageRight } from './pdf-page-ops';
import { replacePdfPage, splitPdfPages } from './pdf-pages';
import type { PdfPendingAction } from './PdfTools';
import { finishTextEditing } from './TextBoxEditor';

/*
 * What the editor does with a PDF's pages: which job is on, what is asked before it starts, and the jobs that need no
 * window of their own. Its buttons are PdfRow's, its windows PdfDialogs' (PdfWork.tsx).
 */

/** The page a job began on: what comes back is only put in while the slides are still these. */
export interface PdfJobBase {
  doc: EditDoc;
  slideId: string;
  stamp: string;
}

export type PdfPageAction = 'extract' | 'split' | 'handout' | 'crop';

/** `media`: a picture or sound being chosen (`open`) or still coming (`waiting`): no PDF job starts beside it. */
export function usePdfWork(media: { open: boolean; waiting: () => boolean }) {
  const doc = useEditor((s) => s.doc);
  const slideId = useEditor((s) => s.slideId);
  const group = useEditor((s) => s.group);
  const loading = useEditor((s) => s.loading);
  const saving = useEditor((s) => s.saving);
  const outsideBusy = useEditor((s) => s.outsideBusy);
  const pdfDrawing = useEditor((s) => s.pdfDrawing);
  const sourceConversion = useEditor((s) => s.sourceConversion);
  const [pdfStreamOffAir, setPdfStreamOffAir] = useState(false);
  useEffect(() => {
    let mounted = true;
    let changed = false;
    const off = window.drashti.slideEditor.onStreamChanged((status) => {
      changed = true;
      if (mounted) setPdfStreamOffAir(pdfOffAir(status));
    });
    void window.drashti.slideEditor
      .streamStatus()
      .then((status) => {
        if (mounted && !changed) setPdfStreamOffAir(pdfOffAir(status));
      })
      .catch(() => {
        if (mounted) setPdfStreamOffAir(false);
      });
    return () => {
      mounted = false;
      off();
    };
  }, []);
  const [pageAction, setPageAction] = useState<PdfPageAction | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [pdfPending, setPdfPending] = useState<PdfPendingAction>(null);
  const [pdfCopySuccess, setPdfCopySuccess] = useState(0);
  const [inserting, setInserting] = useState<PdfJobBase | null>(null);
  // Make a slide… (alpha.21): the page as the editor had it when the dialog opened.
  const [makingSlide, setMakingSlide] = useState<MakeSlideBase | null>(null);
  const [linking, setLinking] = useState<PdfJobBase | null>(null);
  const insertBase = useRef<PdfJobBase | null>(null);
  const pdfJob = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const atWork = useCallback(() => pdfJob.current, []);
  const insertingPages = useCallback(() => insertBase.current !== null, []);
  const page = isPdfPage(doc, slideId);
  const shownGroup = visibleEditorGroup(group, page);
  const busy =
    loading ||
    saving ||
    outsideBusy ||
    media.open ||
    pdfDrawing ||
    sourceConversion !== null ||
    pdfPending !== null;
  const choosePdfTool = (tool: PdfCanvasTool) => {
    const now = useEditor.getState();
    if (now.sourceConversion || now.pdfDrawing) return;
    if (now.editing) finishTextEditing();
    select([]);
    useEditor.setState({ pdfTool: now.pdfTool === tool ? null : tool, previewAt: null });
  };
  const rotatePdfPage = () => {
    finishTextEditing();
    const now = useEditor.getState();
    if (now.doc && now.slideId) commit(turnPdfPageRight(now.doc, now.slideId));
  };
  const deleteCurrentPdfPage = () => {
    finishTextEditing();
    const now = useEditor.getState();
    if (!now.doc || !now.slideId) return;
    const removed = deletePdfPage(now.doc, now.slideId);
    if (!removed) return;
    commit(removed.doc, { select: [] });
    showSlide(removed.show);
  };
  const mayWorkOnPdf = async (message = PDF_PAGES_WAIT) => {
    try {
      if (pdfAcknowledged(await window.drashti.library.pdfWorkAllowed())) return true;
    } catch {
      /* Refuse when Main cannot confirm the stream is off air. */
    }
    tell(message);
    return false;
  };
  const beginPageAction = async (action: PdfPageAction) => {
    if (pdfJob.current || !(await mayWorkOnPdf(action === 'crop' ? PDF_CROP_WAIT : PDF_PAGES_WAIT))) return;
    if (useEditor.getState().preparingSource.size) {
      tell('Wait for the PDF pages to finish preparing.');
      return;
    }
    finishTextEditing();
    setPageAction(action);
  };
  const closeInsertion = () => {
    setReplacing(false);
    if (insertBase.current) revokeSourceContent(insertBase.current.slideId);
    insertBase.current = null;
    setLinking(null);
    pdfJob.current = false;
    setInserting(null);
    setPdfPending(null);
  };
  const openInsertion = () => {
    if (pdfJob.current || busy) return;
    finishTextEditing();
    const now = useEditor.getState();
    if (!now.doc || !now.slideId || now.sourceConversion) return;
    insertBase.current = { doc: now.doc, slideId: now.slideId, stamp: now.stamp };
    pdfJob.current = true;
    useEditor.setState({ pdfTool: null });
    setPdfPending('insert-pages');
    setInserting(insertBase.current);
  };
  const openMakeSlide = () => {
    if (pdfJob.current || busy) return;
    finishTextEditing();
    const now = useEditor.getState();
    if (!now.doc || !now.slideId || now.sourceConversion || !isPdfPage(now.doc, now.slideId)) return;
    pdfJob.current = true;
    useEditor.setState({ pdfTool: null });
    tell(null);
    setMakingSlide({ doc: now.doc, slideId: now.slideId, stamp: now.stamp });
  };
  const closeMakeSlide = () => {
    pdfJob.current = false;
    setMakingSlide(null);
  };
  const openSourceLink = () => {
    if (pdfJob.current || busy) return;
    finishTextEditing();
    const now = useEditor.getState();
    if (!now.doc || !now.slideId || now.sourceConversion) return;
    const begin = () => {
      const current = useEditor.getState();
      if (!current.doc || !current.slideId || current.doc !== now.doc) return;
      insertBase.current = { doc: current.doc, slideId: current.slideId, stamp: current.stamp };
      pdfJob.current = true;
      useEditor.setState({ pdfTool: null });
      setPdfPending('insert-pages');
      setLinking(insertBase.current);
    };
    if (allowSourceContent(now.slideId, begin)) begin();
  };
  const savePdfCopy = async () => {
    const before = useEditor.getState();
    if (
      pdfJob.current ||
      media.open ||
      media.waiting() ||
      before.loading ||
      before.saving ||
      before.outsideBusy ||
      before.pdfDrawing ||
      before.sourceConversion ||
      before.askDiscard ||
      before.conflict ||
      !before.doc ||
      !before.open
    )
      return;
    finishTextEditing();
    const current = useEditor.getState();
    if (!current.doc || !current.open || current.sourceConversion || current.pdfDrawing) return;
    const snapshot = { id: current.open.presentationId, doc: current.doc, stamp: current.stamp };
    pdfJob.current = true;
    setPdfPending('save-copy');
    useEditor.setState({ pdfTool: null });
    tell(null);
    try {
      const result = await window.drashti.library.exportPdf(snapshot.id, snapshot.doc, snapshot.stamp);
      if (!alive.current || useEditor.getState().open?.presentationId !== snapshot.id) return;
      if (result.ok) {
        setPdfCopySuccess((n) => n + 1);
        tell(`Saved PDF copy “${result.name}”.`);
      } else if (!result.cancelled) tell(result.message);
    } catch {
      if (alive.current && useEditor.getState().open?.presentationId === snapshot.id)
        tell('The PDF copy could not be written.');
    } finally {
      pdfJob.current = false;
      if (alive.current) setPdfPending(null);
    }
  };
  /** The page linked to its source, put in unless the slides changed meanwhile. */
  const keepLinkedPage = (page: EditSlide, issues: string[]) => {
    const base = insertBase.current;
    const now = useEditor.getState();
    if (base?.doc !== now.doc || now.stamp !== base.stamp) {
      tell('The slides changed while the reading copy was prepared. Choose Link source page again.');
      return;
    }
    commit(changeSlide(base.doc, page.id, page), { select: [] });
    useEditor.setState({ sourceIssues: [...new Set([...now.sourceIssues, ...issues])] });
  };
  /** The pages chosen, put in after the page shown, or in its place (Replace page…). */
  const keepInsertedPages = (pages: EditSlide[], issues: string[]) => {
    const base = insertBase.current;
    const now = useEditor.getState();
    if (base?.doc !== now.doc || now.stamp !== base.stamp) {
      tell('The slides changed while the pages were prepared. Choose Insert pages again.');
      return;
    }
    if (replacing) {
      const replacement = pages[0];
      const next = replacement && replacePdfPage(base.doc, base.slideId, replacement);
      if (!next) {
        tell('That page could not replace this page.');
        return;
      }
      commit(next, { select: [] });
      showSlide(replacement.id);
      useEditor.setState({ sourceIssues: [...new Set([...now.sourceIssues, ...issues])] });
      return;
    }
    let next = base.doc,
      after = base.slideId;
    for (const page of pages) {
      next = addSlideAfter(next, after, page);
      after = page.id;
    }
    commit(next, { select: [] });
    const first = pages[0];
    if (first) showSlide(first.id);
    useEditor.setState({ sourceIssues: [...new Set([...now.sourceIssues, ...issues])] });
  };
  /** The pages chosen as a presentation or a PDF of their own; why not, if not. */
  const extractPages = async (pages: number[], file: boolean): Promise<string | null> => {
    const before = useEditor.getState();
    if (!before.doc || !before.open || pdfJob.current || before.sourceConversion || before.pdfDrawing)
      return 'Finish the current page edit first.';
    const original = before.doc;
    pdfJob.current = true;
    try {
      if (file) {
        const result = await window.drashti.library.exportPdf(
          original.presentationId,
          original,
          before.stamp,
          pages,
        );
        if (!result.ok) return result.message;
        const undoId = result.undoId;
        if (undoId) {
          const show = (visible: boolean) => {
            return window.drashti.library
              .showExtractedPdfCopy(undoId, visible)
              .then((ok) => {
                if (!pdfAcknowledged(ok))
                  tell(
                    'The extracted PDF changed or the stream is on air. Undo and Redo cannot replace another file.',
                  );
                return pdfAcknowledged(ok);
              })
              .catch(() => {
                tell('The extracted PDF could not be changed.');
                return false;
              });
          };
          noteOutside({ undo: () => show(false), redo: () => show(true) });
        }
        tell(result.undoMessage ?? `Saved PDF copy “${result.name}”.`);
        return null;
      }
      const result = await window.drashti.library.extractPdfPages(
        original.presentationId,
        original,
        before.stamp,
        pages,
      );
      if (!result.ok) return result.message;
      const parts = pageAction === 'split' && before.slideId ? splitPdfPages(original, before.slideId) : null;
      const head = parts ? parts[0] : original;
      const show = (visible: boolean) => {
        return window.drashti.library
          .showExtractedPdf(result.id, visible)
          .then((ok) => {
            if (!pdfAcknowledged(ok))
              tell('The extracted presentation could not be changed. Try again while the stream is off air.');
            return pdfAcknowledged(ok);
          })
          .catch(() => {
            tell('The extracted presentation could not be changed.');
            return false;
          });
      };
      noteOutside({
        undo: async () => {
          const ok = await show(false);
          if (ok && parts) useEditor.setState({ doc: original, slideId: before.slideId, selection: [] });
          return ok;
        },
        redo: async () => {
          const ok = await show(true);
          if (ok && parts)
            useEditor.setState({ doc: head, slideId: slidesOf(head)[0]?.id ?? null, selection: [] });
          return ok;
        },
      });
      if (parts) useEditor.setState({ doc: head, slideId: slidesOf(head)[0]?.id ?? null, selection: [] });
      tell(`Made presentation “${result.name}”. Undo removes it.`);
      return null;
    } finally {
      pdfJob.current = false;
    }
  };

  return {
    /** The slide shown is a PDF's page. */
    page,
    shownGroup,
    /** PDF pages' own row is the one along the top. */
    rowShown: page && shownGroup === 'pdf',
    /** Something is on that a PDF job, a link or a copy waits for. */
    busy,
    pending: pdfPending,
    copied: pdfCopySuccess,
    streamOff: pdfStreamOffAir,
    /** Read as an event comes, so never late by a drawing of the window. */
    atWork,
    insertingPages,
    pageAction,
    replacing,
    inserting,
    linking,
    makingSlide,
    chooseTool: choosePdfTool,
    turnPage: rotatePdfPage,
    deletePage: deleteCurrentPdfPage,
    mayWork: mayWorkOnPdf,
    beginPageAction,
    endPageAction: () => setPageAction(null),
    openInsertion,
    openReplacement: () => {
      void mayWorkOnPdf().then((ok) => {
        if (ok) {
          setReplacing(true);
          openInsertion();
        }
      });
    },
    closeInsertion,
    openMakeSlide,
    closeMakeSlide,
    openSourceLink,
    saveCopy: savePdfCopy,
    keepLinkedPage,
    keepInsertedPages,
    extractPages,
  };
}

export type PdfWork = ReturnType<typeof usePdfWork>;
