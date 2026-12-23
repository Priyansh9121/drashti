import { useEffect, useRef, useState } from 'react';
import { Words31 } from '../ui/Answers31';
import type { EditSlide, PdfPageSource } from '../../../shared/slide-edit';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Notice } from '../ui/Notice';
import { Loading } from '../ui/States';
import { Field, TextInput } from '../ui/Field';

/** Main owns file selection; both sources become one undoable insertion. */
export function PdfInsertDialog({
  presentationId,
  stamp,
  replace = false,
  onInserted,
  onClose,
}: {
  replace?: boolean;
  presentationId: string;
  stamp: string;
  onInserted: (pages: EditSlide[], issues: string[]) => void;
  onClose: () => void;
}) {
  const [pageNumber, setPageNumber] = useState('1');
  const [sources, setSources] = useState<PdfPageSource[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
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
        if (live) setProblem('The PDF list could not be read. Close this and try Insert pages again.');
      });
    return () => {
      live = false;
    };
  }, [presentationId]);
  const insert = async (fromFile = false) => {
    if ((!fromFile && !selected) || working.current) return;
    working.current = true;
    setBusy(true);
    setProblem(null);
    try {
      const result = fromFile
        ? await window.drashti.library.insertPdfFile(presentationId, stamp)
        : selected
          ? await window.drashti.library.insertPdfPages(presentationId, stamp, selected)
          : null;
      if (!result) return;
      if (!mounted.current) return;
      if (result.ok) {
        const index = Number(pageNumber) - 1;
        const chosen = result.pages[index];
        if (replace && (!Number.isInteger(index) || !chosen)) {
          setProblem('Choose a page number in that PDF.');
          return;
        }
        onInserted(replace && chosen ? [chosen] : result.pages, result.issues);
        onClose();
      } else if (!result.cancelled) setProblem(result.message);
    } catch {
      if (mounted.current)
        setProblem('Those pages could not be inserted. Close this and choose the PDF again.');
    } finally {
      working.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <Dialog
      title={replace ? 'Replace PDF page' : 'Insert PDF pages'}
      testId="pdf-insert-dialog"
      size="md"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!selected || busy} onClick={() => void insert()}>
            {replace ? 'Replace page' : 'Insert pages'}
          </Button>
        </>
      }
    >
      <Button disabled={busy} onClick={() => void insert(true)}>
        Choose a PDF file…
      </Button>
      <p className="my-3 text-sm text-muted">
        {replace
          ? 'Choose a PDF and the page to put here. Undo brings this page back. The original files stay as they are.'
          : 'Insert all pages of another PDF after this page. The PDF in the library stays as it is; Undo removes this insertion.'}
      </p>
      {replace && (
        <Field label="Page number">
          <TextInput
            inputMode="numeric"
            value={pageNumber}
            disabled={busy}
            onChange={(e) => setPageNumber(e.target.value)}
          />
        </Field>
      )}
      {sources === null && !problem && <Loading label="Reading PDFs…" />}
      {sources?.length === 0 && (
        <p className="text-sm text-muted">
          No other PDFs are in the library. Choose a PDF file to insert its pages here.
        </p>
      )}
      {!!sources?.length && (
        <fieldset
          disabled={busy}
          className="max-h-72 space-y-1 overflow-y-auto rounded-md border border-line p-2"
          tabIndex={0}
        >
          <legend className="px-1 text-sm">PDF in the library</legend>
          {sources.map((source) => (
            <label
              key={source.id}
              data-testid="pdf-insert-source"
              className="flex cursor-pointer items-center gap-2 rounded-sm p-2 text-sm hover:bg-panel-3"
            >
              <input
                type="radio"
                name="pdf-source"
                value={source.id}
                checked={selected === source.id}
                onChange={() => setSelected(source.id)}
              />
              <span className="min-w-0 flex-1 break-words">{source.name}</span>
              <span className="text-xs text-muted">
                {source.pages} {source.pages === 1 ? 'page' : 'pages'}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {busy && (
        <p role="status" className="mt-3 text-sm text-muted">
          <Words31>Preparing the pages…</Words31> Cancel stops this job.
        </p>
      )}
      {problem && (
        <Notice tone="warning" className="mt-3">
          {problem}
        </Notice>
      )}
    </Dialog>
  );
}
