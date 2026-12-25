import { useEffect, useRef, useState } from 'react';
import type { EditDoc, EditSlide, PdfPageSource } from '../../../../shared/decks/slide-edit';
import { slidesOf } from '../../../../shared/decks/slide-edit';
import { Button } from '../../ui/buttons/Button';
import { Dialog } from '../../ui/dialogs/Dialog';
import { Field, Select } from '../../ui/panels/Field';
import { FileText, FolderOpen } from '../../ui/drawing/icons';
import { Notice } from '../../ui/dialogs/Notice';
import { Loading } from '../../ui/panels/States';
import { plural } from '../../ui/drawing/text';
import { WaitWords } from '../../ui/numbers/Waiting';
import { PdfPageGrid } from './PdfPageGrid';

/** Where another PDF's pages go: beside the page shown, or in its place. */
export type PdfPagesPlace = 'after' | 'before' | 'instead';

/**
 * Pages of another PDF (Main reads it): first which PDF, then which of its pages and where they go. What is put in is one
 * step for Undo; `replace`: one page, in place of the one shown.
 */
export function PdfInsertDialog({
  doc,
  slideId,
  stamp,
  replace = false,
  onInserted,
  onClose,
}: {
  doc: EditDoc;
  slideId: string;
  stamp: string;
  replace?: boolean;
  onInserted: (pages: EditSlide[], issues: string[], place: PdfPagesPlace) => void;
  onClose: () => void;
}) {
  const { presentationId } = doc;
  const [sources, setSources] = useState<PdfPageSource[] | null>(null);
  const [read, setRead] = useState<{ pages: EditSlide[]; issues: string[] } | null>(null);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [place, setPlace] = useState<PdfPagesPlace>(replace ? 'instead' : 'after');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const mounted = useRef(true);
  const working = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (working.current)
        void window.drashti.library.cancelPdfInsertion(presentationId, stamp).catch(() => undefined);
    };
  }, [presentationId, stamp]);
  useEffect(() => {
    let live = true;
    void window.drashti.library
      .pdfPageSources()
      .then((items) => {
        if (live) setSources(items.filter((source) => source.id !== presentationId));
      })
      .catch(() => {
        if (live) setProblem('The PDFs in the library could not be read. Close this and try again.');
      });
    return () => {
      live = false;
    };
  }, [presentationId]);
  /** The PDF's pages, to choose from: from a file on this computer, or one of the library's. */
  const open = async (source: string | null) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const result =
        source === null
          ? await window.drashti.library.insertPdfFile(presentationId, stamp)
          : await window.drashti.library.insertPdfPages(presentationId, stamp, source);
      if (!mounted.current) return;
      if (result.ok) {
        setRead({ pages: result.pages, issues: result.issues });
        const only = result.pages.length === 1 ? result.pages[0] : undefined;
        setChosen(only ? [only.id] : []);
      } else if (!result.cancelled) setProblem(result.message);
    } catch {
      if (mounted.current) setProblem('That PDF could not be read. Close this and choose it again.');
    } finally {
      working.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const shown = String(slidesOf(doc).findIndex((slide) => slide.id === slideId) + 1);
  const count = plural(chosen.length, 'page');
  return (
    <Dialog
      title={replace ? `Swap page ${shown} for another` : 'Add pages from another PDF'}
      subtitle={
        read
          ? replace
            ? 'Press the page to put here.'
            : 'Tick the pages to put in.'
          : 'First choose the PDF. It stays as it is.'
      }
      testId="pdf-insert-dialog"
      size={read ? 'full' : 'md'}
      bodyClassName={read ? 'flex min-h-0 flex-1 flex-col gap-3' : undefined}
      onClose={onClose}
      footer={
        <>
          {read && (
            <Button className="mr-auto" onClick={() => setRead(null)}>
              Choose another PDF
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          {read && (
            <Button
              variant="primary"
              disabled={chosen.length === 0}
              title={chosen.length === 0 ? 'Tick a page first' : undefined}
              onClick={() => {
                onInserted(
                  read.pages.filter((page) => chosen.includes(page.id)),
                  read.issues,
                  place,
                );
                onClose();
              }}
            >
              {replace ? 'Swap the page' : chosen.length === 0 ? 'Put pages in' : `Put ${count} in`}
            </Button>
          )}
        </>
      }
    >
      {read ? (
        <>
          {!replace && (
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Where they go">
                <Select
                  value={place}
                  onChange={(e) => setPlace(e.target.value === 'before' ? 'before' : 'after')}
                >
                  <option value="after">After page {shown}</option>
                  <option value="before">Before page {shown}</option>
                </Select>
              </Field>
              <Button
                disabled={chosen.length === read.pages.length}
                onClick={() => setChosen(read.pages.map((page) => page.id))}
              >
                Tick all {read.pages.length}
              </Button>
            </div>
          )}
          <PdfPageGrid doc={doc} pages={read.pages} chosen={chosen} onChoose={setChosen} one={replace} />
        </>
      ) : (
        <>
          <Button size="lg" variant="primary" icon={FolderOpen} busy={busy} onClick={() => void open(null)}>
            Choose a PDF file…
          </Button>
          {sources === null && !problem && <Loading label="Looking for PDFs in the library…" />}
          {sources && sources.length > 0 && (
            <>
              <h3 id="pdf-sources" className="mt-5 mb-2 text-sm font-bold">
                Or one already in the library
              </h3>
              <ul aria-labelledby="pdf-sources" className="max-h-72 space-y-1 overflow-y-auto">
                {sources.map((source) => (
                  <li key={source.id}>
                    <Button
                      variant="ghost"
                      size="lg"
                      wrap
                      icon={FileText}
                      className="w-full justify-start! text-left"
                      data-testid="pdf-insert-source"
                      busy={busy}
                      onClick={() => void open(source.id)}
                    >
                      <span className="min-w-0 flex-1 break-words">{source.name}</span>
                      <span className="text-sm text-muted">{plural(source.pages, 'page')}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {busy && (
            <p role="status" className="mt-3 text-sm text-muted">
              <WaitWords>Reading the pages…</WaitWords> Cancel stops it.
            </p>
          )}
          {problem && (
            <Notice tone="warning" className="mt-3">
              {problem}
            </Notice>
          )}
        </>
      )}
    </Dialog>
  );
}
