import { useLayoutEffect, useRef, useState } from 'react';
import { pdfPageSelection } from '../../../../shared/pdf/pdf-page-selection';
import type { EditDoc } from '../../../../shared/decks/slide-edit';
import { slidesOf } from '../../../../shared/decks/slide-edit';
import { Words31 } from '../../ui/movement/Answers31';
import { Button } from '../../ui/buttons/Button';
import { Dialog } from '../../ui/dialogs/Dialog';
import { Field, Select, TextInput } from '../../ui/panels/Field';
import { Copy, RotateCw, Trash2 } from '../../ui/drawing/icons';
import { Notice } from '../../ui/dialogs/Notice';
import { plural } from '../../ui/drawing/text';
import { setChosenSlides } from '../chosen-slides';
import { showSlide, undo, useEditor } from '../editor-store';
import { keyboardTo, PdfPageGrid } from './PdfPageGrid';
import { deleteSlides } from '../slide-actions';

/** All the pages side by side (alpha.31): a press goes to one; those ticked are turned, copied out or deleted together. */
export function PdfAllPages({
  onTurn,
  onCopyOut,
  onClose,
}: {
  onTurn: () => void;
  onCopyOut: () => void;
  onClose: () => void;
}) {
  const doc = useEditor((s) => s.doc);
  const here = useEditor((s) => s.slideId);
  const chosen = useEditor((s) => s.chosenSlides);
  const said = useEditor((s) => (s.said?.doc === s.doc ? s.said.words : undefined));
  const [number, setNumber] = useState('');
  // Pages deleted from here: the keyboard goes on from the page shown then, so the next can go too.
  const deleted = useRef(false);
  useLayoutEffect(() => {
    if (deleted.current && here) keyboardTo(here);
    deleted.current = false;
  });
  if (!doc) return null;
  const pages = slidesOf(doc);
  const remove = (these: readonly string[]) => {
    deleteSlides(these);
    deleted.current = useEditor.getState().doc !== doc;
  };
  const wanted = pages[Number(number) - 1];
  const open = (id: string) => {
    showSlide(id);
    onClose();
  };
  const many = plural(chosen.length, 'page');
  return (
    <Dialog
      title="All pages"
      subtitle={plural(pages.length, 'page')}
      testId="pdf-all"
      size="full"
      bodyClassName="flex min-h-0 flex-1 flex-col gap-3"
      onClose={onClose}
      footer={
        <>
          <div role="status" className="mr-auto flex min-w-0 items-center gap-2 text-sm text-muted">
            {chosen.length > 0
              ? `${many} ticked`
              : (said ?? 'Press a page to go to it. Tick pages to turn, copy or delete them.')}
            {said && chosen.length === 0 && (
              <Button variant="ghost" onClick={undo}>
                Undo
              </Button>
            )}
          </div>
          {chosen.length > 0 && (
            <>
              <Button variant="danger" icon={Trash2} className="mr-4" onClick={() => remove(chosen)}>
                Delete {many}
              </Button>
              <Button icon={Copy} onClick={onCopyOut}>
                Copy {many} out…
              </Button>
              <Button icon={RotateCw} onClick={onTurn}>
                Turn {many}
              </Button>
            </>
          )}
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (wanted) open(wanted.id);
        }}
      >
        <Field label="Go to page number">
          <TextInput
            inputMode="numeric"
            className="w-24"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
          />
        </Field>
        <Button type="submit" disabled={!wanted}>
          Go
        </Button>
        {number.trim() !== '' && !wanted && (
          <p role="status" className="pb-2 text-sm text-muted">
            The pages go from 1 to {pages.length}.
          </p>
        )}
      </form>
      <PdfPageGrid
        doc={doc}
        pages={pages}
        chosen={chosen}
        onChoose={setChosenSlides}
        here={here}
        onOpen={open}
        onDelete={(id) => remove(chosen.length > 0 ? chosen : [id])}
      />
    </Dialog>
  );
}

/** Some of the pages as a PDF or a presentation of their own (alpha.21); here they stay. */
export function PdfCopyOut({
  doc,
  first,
  onConfirm,
  onClose,
}: {
  doc: EditDoc;
  /** The pages ticked already, else the one shown. */
  first: readonly string[];
  onConfirm: (pages: number[], file: boolean) => Promise<string | null>;
  onClose: () => void;
}) {
  const pages = slidesOf(doc);
  const [chosen, setChosen] = useState<readonly string[]>(first);
  const [typed, setTyped] = useState<string | null>(null);
  const [file, setFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const indices = pages.flatMap((page, i) => (chosen.includes(page.id) ? [i] : []));
  const unclear = typed !== null && !pdfPageSelection(typed, pages.length);
  const confirm = async () => {
    setBusy(true);
    try {
      const message = await onConfirm(indices, file);
      if (message) setProblem(message);
      else onClose();
    } catch {
      setProblem('The pages could not be copied out. Close this and try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="Copy pages out"
      subtitle="Tick the pages. They stay here too, and Undo takes the copy away."
      testId="pdf-pages-dialog"
      size="full"
      bodyClassName="flex min-h-0 flex-1 flex-col gap-3"
      onClose={busy ? null : onClose}
      footer={
        <>
          {busy && (
            <p role="status" className="mr-auto text-sm">
              <Words31>Copying the pages…</Words31>
            </p>
          )}
          <Button disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={unclear || indices.length === 0}
            title={indices.length === 0 ? 'Tick a page first' : undefined}
            onClick={() => void confirm()}
          >
            Copy {indices.length === 0 ? 'pages' : plural(indices.length, 'page')} out
          </Button>
        </>
      }
    >
      <div className="flex flex-wrap items-start gap-4">
        <Field label="Copy them to">
          <Select
            value={file ? 'file' : 'library'}
            disabled={busy}
            onChange={(e) => setFile(e.target.value === 'file')}
          >
            <option value="library">A new presentation in the library</option>
            <option value="file">A new PDF file</option>
          </Select>
        </Field>
        <Field
          label="Or type their numbers"
          error={unclear ? `Numbers from 1 to ${String(pages.length)}, as 1, 3-5.` : null}
        >
          <TextInput
            value={typed ?? numbersOf(indices)}
            placeholder="1, 3-5"
            disabled={busy}
            onChange={(e) => {
              setTyped(e.target.value);
              const all = pdfPageSelection(e.target.value, pages.length);
              if (all) setChosen(all.flatMap((i) => pages[i]?.id ?? []));
            }}
          />
        </Field>
      </div>
      {problem && <Notice tone="warning">{problem}</Notice>}
      <PdfPageGrid
        doc={doc}
        pages={pages}
        chosen={chosen}
        here={first[0] ?? null}
        onChoose={(ids) => {
          setTyped(null);
          setChosen(ids);
        }}
      />
    </Dialog>
  );
}

/** Zero-based pages as they are said: "1, 3-5". */
export function numbersOf(indices: readonly number[]): string {
  const parts: [number, number][] = [];
  for (const i of indices) {
    const last = parts.at(-1);
    if (last?.[1] === i - 1) last[1] = i;
    else parts.push([i, i]);
  }
  return parts.map(([a, b]) => (a === b ? String(a + 1) : `${String(a + 1)}-${String(b + 1)}`)).join(', ');
}
