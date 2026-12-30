import type { MediaStoreOptions } from '../../import/media/media-store';
import { translationsUnchanged } from '../../../shared/library/prepared-translation-guard';
import type {
  InsertPdfPagesResult,
  PdfPageSource,
  LinkPdfPageResult,
} from '../../../shared/decks/slide-edit';
import type { IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import { keepPdfPages } from '../pdf/pdf-page-copies';
import { PDF_PAGES_ON_AIR } from '../../../shared/pdf/pdf-work';
import { IPC } from '../../../shared/bridge/ipc';
import { CUT, type Transition } from '../../../shared/slides/model';
import { idSchema, transitionSchema } from '../../../shared/slides/model-schema';
import type {
  EditDoc,
  EditSlidesResult,
  EditSourceUpdate,
  SaveSlidesResult,
  SentDoc,
  SlideLook,
  SlidesNow,
  SlidesSaved,
} from '../../../shared/decks/slide-edit';
import { editDocSchema, idsIn, isWhole, sentDocSchema, slidesOf } from '../../../shared/decks/slide-edit';
import type { Db } from '../../db/base/database';
import type { ContentRows } from '../../db/library/content';
import type { PresentationRepo } from '../../db/library/presentations';
import type { SettingsRepo } from '../../db/base/settings';
import { handle } from '../../ipc/handle';
import { nowInLibrary } from '../media/media-repoints';
import type { Revisions } from './revisions';
import { applySlideEdit, editDocOf, mediaIdsOf, rowsOf } from './slides';
import { tooManyWords } from '../words/words';
import { nfcEditDoc } from '../../../shared/words/nfc';
import { ImportedSlides, type PdfEditorProgress } from './imported-slides';
import type { SourceReader } from '../../documents/source-reader';
import type { SourceWrite } from '../../documents/source-write';

/*
 * The slide editor's requests: anyone of Drashti's pages may read a
 * presentation's slides; only the operator window and the slide editor's own window (Session 55, Part 17a) may save
 * them. A save is one change, kept for the operator window's Undo, and the screens show the live slide's new look
 * at once.
 */

export interface SlidesIpcDeps {
  db: Db;
  presentations: PresentationRepo;
  revisions: Revisions;
  settings: SettingsRepo;
  fromOperator: (event: IpcMainInvokeEvent) => boolean;
  /** How new text looks in a presentation: its theme, for its size. */
  lookFor: (themeId: string | null, size: { width: number; height: number }) => SlideLook;
  /** A presentation's content changed: refresh caches, the live slide and the operator's list. */
  changed: (presentationIds: string[]) => void;
  /** Slides saved (Session 55, Part 17a: from the slide editor's window): the operator window's Undo puts them back. */
  saved?: (saved: SlidesSaved, event: IpcMainInvokeEvent) => void;
  /** The slide editor's window is open with this page: the slides that it asked for last are the ones it has. */
  editorOpen?: (page: IpcMainInvokeEvent['sender']) => boolean;
  /**
   * A deck's source preparation or Insert PDF pages brought back media deleted from Media, or changed how a file plays
   * (review3's S1 on F1, alpha.27): other presentations may show it, so Main tells every window, naming none.
   */
  mediaShown?: () => void;
  /** Drashti's default change is another now: that of every presentation without one of its own. */
  defaultChanged?: () => void;
  /** Main selects secure production adapters; omitted readers never fall back to Node canvas. */
  /** Main is the authority: omitted callbacks refuse translation changes. */
  mayChangeTranslations?: () => boolean;
  sourceReader?: SourceReader;
  sourceWrite?: SourceWrite;
  prepareDisplay?: MediaStoreOptions['prepareDisplay'];
  waitForPdfIdle?: (signal: AbortSignal) => Promise<boolean>;
  /**
   * The show needs the computer now (anything up, or the stream on air or recording; Session 57): Edit slides' PDF
   * reading behind the open editor ends its job, and goes on in a new one once `waitForPdfIdle` says the show is idle.
   */
  showBusy?: () => boolean;
  /**
   * Main's current Pro/access/sender authority, rechecked throughout preparation; `presentationId`, the presentation it
   * is for (Session 56: Simple Mode's slide editor, for a presentation its playlists hold), none for the library's PDFs
   * listed for Add pages.
   */
  mayPrepareSource?: (event: IpcMainInvokeEvent, presentationId?: string) => boolean;
  /**
   * The stream on air or recording: Copy pages out… to a new presentation, and its Undo and Redo, wait (PDF_PAGES_ON_AIR);
   * opening, preparing and saving PDF pages go on.
   */
  onAir?: () => boolean;
  /** Only Main selects files through the native PDF dialog. */
  choosePdfFile?: (event: IpcMainInvokeEvent) => Promise<string | null>;
}

export interface SlidesIpcController {
  cancelSourcePreparation(presentationId?: string): void;
  /** After admission closes and cancellation is signalled, wait for full Main staging/cache/cleanup chains. */
  drainSourcePreparation(): Promise<void>;
  /** A deck's source pages being prepared (it may take up a video in Media by its bytes: a22-review-combine2 R-S1). */
  sourcePreparing(): boolean;
  documentForExport(
    presentationId: string,
    doc: EditDoc,
    stamp: string,
  ): { ok: true; doc: EditDoc } | { ok: false; message: string };
}

const NOT_KEPT =
  'These slides cannot be saved as they are. Undo your last changes one by one, then save again. A presentation holds at most 2,000 slides.';
const onlyOperator = { ok: false as const, message: 'Only the operator window can change slides.' };
/** Why Add pages stopped the reading behind the open editor (Session 57, the review's MEDIUM-2). */
const FOR_INSERT = { stoppedToInsert: true } as const;
/*
 * Edit slides' PDF reading goes on after the show only once the show has stayed idle this long, looked at this often
 * (Session 57, the delta review's LOW-1): Clear all, then the next slide a moment later, is no time to start a job.
 */
const SETTLED_MS = 2_000;
const SETTLE_LOOK_MS = 250;
const STOPPED_TO_INSERT =
  'Not all pages of this PDF were read, because pages were added. Those stay pictures for now: save, then open Edit slides again to change their words.';
const DEFAULT_TRANSITION = 'defaultTransition';
const editSourceRequest = z.object({ requestId: idSchema, slideId: idSchema.nullable() }).strict();
const editStoredRequest = z.object({ stored: z.literal(true) }).strict();

/** The transition for presentations without their own: a cut until the operator chooses another. */
export function defaultTransition(settings: SettingsRepo): Transition {
  const stored = transitionSchema.safeParse(settings.get(DEFAULT_TRANSITION));
  return stored.success ? stored.data : CUT;
}

/**
 * A presentation's name, and its content's revision as the editor's stamp (Sessions 31–36: every write of its content
 * moves it on, so two writes in one millisecond still differ): the editor saves only over what it opened. A new name
 * is no other content (alpha.31).
 */
export const stampOf = (db: Db, id: string): { name: string; stamp: string } | null => {
  const row = db
    .prepare('SELECT name, content_rev FROM presentations WHERE id = ? AND deleted_at IS NULL')
    .get(id) as { name: string; content_rev: number } | undefined;
  return row ? { name: row.name, stamp: String(row.content_rev) } : null;
};

export function registerSlidesIpc({
  db,
  presentations,
  revisions,
  settings,
  fromOperator,
  lookFor,
  changed,
  saved,
  editorOpen = () => false,
  mediaShown,
  defaultChanged,
  mayChangeTranslations = () => false,
  sourceReader,
  sourceWrite,
  prepareDisplay,
  mayPrepareSource = () => false,
  waitForPdfIdle = (signal) => Promise.resolve(!signal.aborted),
  showBusy = () => false,
  onAir = () => false,
  choosePdfFile,
}: SlidesIpcDeps): SlidesIpcController {
  const imported = new ImportedSlides(db, undefined, { sourceReader, sourceWrite, prepareDisplay });
  /** At each preparation's end, whatever its outcome: what its staging did to media others show, told once. */
  const tellShown = () => {
    if (imported.takeShownChanged()) mediaShown?.();
  };
  const generations = new Map<string, AbortController>();
  // Cancellation removes controllers immediately; these complete chains outlive
  // the reader queue while Main stages assets or removes its private files.
  const preparations = new Set<Promise<unknown>>();
  /** Tells the reading behind an open editor that its slides were saved, under this stamp. */
  const readings = new Map<string, (stamp: string) => void>();
  const insertions = new Map<string, { controller: AbortController; sender: number; stamp: string }>();
  const stopPreparations = (presentationId?: string, reason?: typeof FOR_INSERT) => {
    for (const [id, controller] of generations)
      if (presentationId === undefined || presentationId === id) {
        controller.abort(reason);
        generations.delete(id);
      }
  };
  const cancelSourcePreparation = (presentationId?: string) => {
    stopPreparations(presentationId);
  };
  const pause = (ms: number, signal: AbortSignal) =>
    new Promise<boolean>((resolve) => {
      const stop = () => {
        clearTimeout(timer);
        resolve(false);
      };
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', stop);
        resolve(true);
      }, ms);
      signal.addEventListener('abort', stop, { once: true });
      if (signal.aborted) stop();
    });
  /** The show idle; after a wait for it (or when `resuming`), idle for SETTLED_MS too. False once cancelled. */
  const waitForSettledIdle = async (signal: AbortSignal, resuming = false): Promise<boolean> => {
    let settle = resuming || showBusy();
    for (;;) {
      if (!(await waitForPdfIdle(signal))) return false;
      if (!settle) return true;
      let stayed = true;
      for (let idle = 0; stayed && idle < SETTLED_MS; idle += SETTLE_LOOK_MS) {
        if (!(await pause(SETTLE_LOOK_MS, signal))) return false;
        stayed = !showBusy();
      }
      if (stayed) return true;
      settle = true;
    }
  };
  const drainSourcePreparation = () => Promise.allSettled([...preparations]).then(() => undefined);
  /** The presentation the slide editor's window asked for last, and its page: what is prepared of it is that page's. */
  let inEditor: { id: string; page: IpcMainInvokeEvent['sender'] } | null = null;

  handle(
    IPC.library.slidesForEdit,
    (e, presentationId, rawRequest): EditSlidesResult | Promise<EditSlidesResult> => {
      const id = idSchema.safeParse(presentationId);
      const rows = id.success ? presentations.content(id.data) : null;
      const stamp = id.success ? stampOf(db, id.data) : null;
      if (!rows || !stamp) return { ok: false, message: 'That presentation is no longer in the library.' };
      const { doc, unreadable } = editDocOf(rows, stamp.name);
      const stored: EditSlidesResult = {
        ok: true,
        doc,
        stamp: stamp.stamp,
        look: lookFor(rows.themeId, rows),
        unreadable,
      };
      if (editStoredRequest.safeParse(rawRequest).success)
        return {
          ...stored,
          ...(inEditor?.id === doc.presentationId && editorOpen(inEditor.page) ? { inEditor: true } : {}),
        };
      const request = editSourceRequest.safeParse(rawRequest);
      if (request.success) inEditor = { id: doc.presentationId, page: e.sender };
      const source = db
        .prepare('SELECT source_kind FROM presentations WHERE id = ?')
        .pluck()
        .get(rows.presentationId);
      if (source === 'pictures' || rows.slides.some((slide) => slide.document_page)) {
        if (!fromOperator(e) || !mayPrepareSource(e, rows.presentationId)) return stored;
        cancelSourcePreparation();
        const controller = new AbortController();
        generations.set(rows.presentationId, controller);
        let current = stamp.stamp;
        const restamp = (to: string) => {
          current = to;
        };
        readings.set(rows.presentationId, restamp);
        const allowed = () =>
          !controller.signal.aborted &&
          generations.get(rows.presentationId) === controller &&
          fromOperator(e) &&
          mayPrepareSource(e, rows.presentationId) &&
          stampOf(db, rows.presentationId)?.stamp === current;
        let initial: ((result: EditSlidesResult) => void) | undefined;
        let opened = false;
        const opening = request.success
          ? new Promise<EditSlidesResult>((resolve) => {
              initial = resolve;
            })
          : undefined;
        const view = (doc: EditDoc, issues: string[], pending?: string[]): EditSlidesResult => ({
          ok: true,
          doc,
          stamp: stamp.stamp,
          look: lookFor(rows.themeId, rows),
          unreadable,
          ...(issues.length ? { sourceIssues: issues } : {}),
          ...(pending ? { preparingSource: pending } : {}),
        });
        const sendUpdate = (update: EditSourceUpdate) => {
          if (!e.sender.isDestroyed() && fromOperator(e))
            e.sender.send(IPC.slideEditor.sourcePrepared, update);
        };
        const progress: PdfEditorProgress | undefined = request.success
          ? {
              slideId: request.data.slideId,
              open: (doc, pending, issues) => {
                opened = true;
                initial?.(view(doc, issues, pending));
              },
              update: (pages, settled) => sendUpdate({ requestId: request.data.requestId, pages, settled }),
              waitForIdle: waitForSettledIdle,
              busy: showBusy,
            }
          : undefined;
        // Add pages stops this reading (one reader at a time): the editor is told so, and what to do.
        const stoppedToInsert = () => controller.signal.reason === FOR_INSERT;
        const preparing: Promise<EditSlidesResult> = imported
          .prepare(rows, doc, stamp.stamp, { signal: controller.signal, allowed }, progress)
          .then((prepared): EditSlidesResult =>
            allowed()
              ? view(prepared.doc, prepared.issues)
              : {
                  ok: false,
                  message: stoppedToInsert()
                    ? STOPPED_TO_INSERT
                    : 'This presentation changed while its source pages were being prepared. Reopen the editor.',
                },
          )
          .catch(() => ({
            ok: false as const,
            message: stoppedToInsert()
              ? STOPPED_TO_INSERT
              : 'The source pages could not be prepared. The saved presentation is unchanged.',
          }))
          .then((result) => {
            if (opened && request.success)
              sendUpdate({
                requestId: request.data.requestId,
                issues: result.ok ? (result.sourceIssues ?? []) : [result.message],
              });
            else initial?.(result);
            return result;
          })
          .finally(() => {
            if (generations.get(rows.presentationId) === controller) generations.delete(rows.presentationId);
            if (readings.get(rows.presentationId) === restamp) readings.delete(rows.presentationId);
            preparations.delete(preparing);
            tellShown();
          });
        preparations.add(preparing);
        return opening ?? preparing;
      }
      return stored;
    },
  );

  handle(IPC.library.pdfPageSources, (e): PdfPageSource[] => {
    if (!fromOperator(e) || !mayPrepareSource(e)) return [];
    return db
      .prepare(
        `
      SELECT p.id, p.name, (SELECT COUNT(*) FROM slides s JOIN slide_groups g ON g.id = s.group_id WHERE g.presentation_id = p.id) AS pages
      FROM presentations p WHERE p.deleted_at IS NULL AND p.source_kind = 'pictures'
        AND lower(p.source_path) LIKE '%.pdf' ORDER BY p.name COLLATE NOCASE, p.id
    `,
      )
      .all() as PdfPageSource[];
  });

  handle(IPC.library.cancelPdfInsertion, (e, rawId, stamp): boolean => {
    const id = idSchema.safeParse(rawId);
    if (!id.success || !fromOperator(e)) return false;
    const current = insertions.get(id.data);
    if (current?.sender !== e.sender.id || current.stamp !== stamp) return false;
    current.controller.abort();
    return true;
  });

  handle(
    IPC.library.insertPdfPages,
    (e, rawId, rawStamp, rawSource): InsertPdfPagesResult | Promise<InsertPdfPagesResult> => {
      if (!fromOperator(e) || !mayPrepareSource(e, typeof rawId === 'string' ? rawId : ''))
        return onlyOperator;
      const id = idSchema.safeParse(rawId),
        sourceId = idSchema.safeParse(rawSource);
      if (
        !id.success ||
        !sourceId.success ||
        id.data === sourceId.data ||
        typeof rawStamp !== 'string' ||
        rawStamp.length > 1024
      )
        return { ok: false, message: 'Choose another PDF in the library, or duplicate this page instead.' };
      const target = presentations.content(id.data),
        source = presentations.content(sourceId.data);
      const targetStamp = stampOf(db, id.data),
        sourceStamp = stampOf(db, sourceId.data);
      const sourcePdf = db
        .prepare(
          "SELECT 1 FROM presentations WHERE id = ? AND deleted_at IS NULL AND source_kind = 'pictures' AND lower(source_path) LIKE '%.pdf'",
        )
        .get(sourceId.data);
      if (!target || !source || !targetStamp || !sourceStamp || !sourcePdf || targetStamp.stamp !== rawStamp)
        return {
          ok: false,
          message: 'That PDF or this presentation changed. Reopen the editor and choose the PDF again.',
        };
      stopPreparations(undefined, FOR_INSERT);
      const controller = new AbortController();
      generations.set(id.data, controller);
      insertions.set(id.data, { controller, sender: e.sender.id, stamp: rawStamp });
      const allowed = () =>
        !controller.signal.aborted &&
        generations.get(id.data) === controller &&
        fromOperator(e) &&
        mayPrepareSource(e, id.data) &&
        stampOf(db, id.data)?.stamp === rawStamp &&
        stampOf(db, sourceId.data)?.stamp === sourceStamp.stamp;
      const preparing: Promise<InsertPdfPagesResult> = imported
        .insertFromPdf(target, targetStamp.name, rawStamp, source, sourceStamp.name, sourceStamp.stamp, {
          signal: controller.signal,
          allowed,
        })
        .catch((): InsertPdfPagesResult =>
          controller.signal.aborted
            ? { ok: false, cancelled: true, message: 'No pages were put in.' }
            : {
                ok: false,
                message: 'Those PDF pages could not be inserted. Reopen the editor and choose the PDF again.',
              },
        )
        .finally(() => {
          if (generations.get(id.data) === controller) generations.delete(id.data);
          if (insertions.get(id.data)?.controller === controller) insertions.delete(id.data);
          preparations.delete(preparing);
          tellShown();
        });
      preparations.add(preparing);
      return preparing;
    },
  );

  handle(
    IPC.library.insertPdfFile,
    (e, rawId, rawStamp): InsertPdfPagesResult | Promise<InsertPdfPagesResult> => {
      if (!fromOperator(e) || !mayPrepareSource(e, typeof rawId === 'string' ? rawId : ''))
        return onlyOperator;
      const id = idSchema.safeParse(rawId);
      if (!id.success || typeof rawStamp !== 'string' || rawStamp.length > 1024 || !choosePdfFile)
        return {
          ok: false,
          message: 'File selection is unavailable. Choose a PDF already in the library instead.',
        };
      const target = presentations.content(id.data),
        now = stampOf(db, id.data);
      if (!target || now?.stamp !== rawStamp)
        return { ok: false, message: 'This presentation changed. Reopen the editor before inserting a PDF.' };
      stopPreparations(undefined, FOR_INSERT);
      const controller = new AbortController();
      generations.set(id.data, controller);
      insertions.set(id.data, { controller, sender: e.sender.id, stamp: rawStamp });
      const allowed = () =>
        !controller.signal.aborted &&
        generations.get(id.data) === controller &&
        fromOperator(e) &&
        mayPrepareSource(e, id.data) &&
        stampOf(db, id.data)?.stamp === rawStamp;
      const preparing: Promise<InsertPdfPagesResult> = Promise.resolve()
        .then(async () => {
          if (!allowed()) throw new Error('Source preparation cancelled.');
          const file = await choosePdfFile(e);
          if (!allowed()) throw new Error('Source preparation cancelled.');
          if (!file) return { ok: false as const, cancelled: true as const, message: 'No PDF was chosen.' };
          return imported.insertFromFile(target, now.name, rawStamp, file, {
            signal: controller.signal,
            allowed,
          });
        })
        .catch((): InsertPdfPagesResult =>
          controller.signal.aborted
            ? { ok: false, cancelled: true, message: 'No pages were put in.' }
            : {
                ok: false,
                message:
                  'That PDF could not be read. If it asks for a password, save it without one and choose it again.',
              },
        )
        .finally(() => {
          if (generations.get(id.data) === controller) generations.delete(id.data);
          if (insertions.get(id.data)?.controller === controller) insertions.delete(id.data);
          preparations.delete(preparing);
          tellShown();
        });
      preparations.add(preparing);
      return preparing;
    },
  );

  /** Whether the slides only named are the stored ones, with nothing of theirs in the others too. */
  const hasThese = (before: ContentRows, whole: EditDoc, named: string[], unchanged: boolean) => {
    const theirs = rowsOf(before, new Set(named));
    const sent = new Set(slidesOf(whole).flatMap(idsIn));
    return (
      unchanged &&
      theirs.slides.length === named.length &&
      ![...theirs.elements, ...theirs.cues].some((row) => sent.has(row.id))
    );
  };

  /**
   * `asSent` is what came whole, `doc` the same as it is to be stored; `sent` all of it, with the slides that were only
   * named at their places.
   */
  const validateDocument = (
    presentationId: unknown,
    edited: unknown,
    stamp: unknown,
    force: unknown,
    schema: z.ZodType<SentDoc> = editDocSchema,
  ):
    | {
        ok: true;
        doc: EditDoc;
        asSent: EditDoc;
        sent: SentDoc;
        before: ContentRows;
        now: { name: string; stamp: string };
        id: string;
      }
    | Extract<SaveSlidesResult, { ok: false }> => {
    const id = idSchema.safeParse(presentationId);
    const sent = schema.safeParse(edited);
    if (!id.success || !sent.success || typeof stamp !== 'string' || sent.data.presentationId !== id.data)
      return { ok: false, message: NOT_KEPT };
    const whole: EditDoc = {
      ...sent.data,
      groups: sent.data.groups.map((g) => ({ ...g, slides: g.slides.filter(isWhole) })),
    };
    const before = presentations.content(id.data);
    const now = stampOf(db, id.data);
    if (!before || !now) return { ok: false, message: 'That presentation is no longer in the library.' };
    if (now.stamp !== stamp && force !== true)
      return {
        ok: false,
        changedElsewhere: true,
        message: 'This presentation was changed somewhere else since the editor opened it (an import, say).',
      };
    if (
      (before.width !== whole.width || before.height !== whole.height) &&
      before.slides.some((s) => s.deck != null)
    )
      return { ok: false, message: 'An imported deck keeps its original slide size.' };
    const named = sent.data.groups.flatMap((g) => g.slides.flatMap((s) => (isWhole(s) ? [] : [s.id])));
    if (named.length > 0 && !hasThese(before, whole, named, now.stamp === stamp && force !== true))
      return { ok: false, sendAll: true, message: 'Those slides cannot be saved. Reopen the editor.' };
    const prepared = imported.forSave(before, whole, stamp);
    if (!prepared.ok) return prepared;
    // Every picture, video and sound must be in the library: one merged since the editor took it is, as what it is now.
    const media = mediaIdsOf(prepared.doc);
    if (media.length > 0) {
      const found = db.prepare('SELECT 1 FROM media WHERE id = ?');
      const inLibrary = nowInLibrary(db);
      if (media.some((m) => !found.get(inLibrary(m))))
        return {
          ok: false,
          message: 'A picture, video or sound on these slides is no longer in the library.',
        };
    }
    const doc = nfcEditDoc(prepared.doc);
    const byId = new Map(slidesOf(doc).map((slide) => [slide.id, slide]));
    const groups = sent.data.groups.map((g, at) => ({
      ...g,
      name: doc.groups[at]?.name ?? g.name,
      slides: g.slides.map((slide) => byId.get(slide.id) ?? slide),
    }));
    return { ok: true, doc, asSent: whole, sent: { ...doc, groups }, before, now, id: id.data };
  };

  handle(
    IPC.library.linkPdfPage,
    (e, rawId, rawDoc, rawStamp, rawSlide, rawPicture, rawSource): LinkPdfPageResult => {
      if (!fromOperator(e) || !mayPrepareSource(e, typeof rawId === 'string' ? rawId : ''))
        return onlyOperator;
      const ids = [rawSlide, rawPicture, rawSource].map((value) => idSchema.safeParse(value));
      if (ids.some((id) => !id.success))
        return { ok: false, message: 'Choose the slide’s saved picture and a page of the PDF.' };
      const checked = validateDocument(rawId, rawDoc, rawStamp, false);
      if (!checked.ok) return { ok: false, message: checked.message };
      const kind = db.prepare('SELECT source_kind FROM presentations WHERE id = ?').pluck().get(checked.id);
      if (kind !== 'pictures')
        return { ok: false, message: 'Only an older imported source picture needs a PDF reading copy.' };
      return imported.linkPdfPage(
        checked.doc,
        String(rawStamp),
        String(rawSlide),
        String(rawPicture),
        String(rawSource),
      );
    },
  );

  const documentForExport: SlidesIpcController['documentForExport'] = (presentationId, doc, stamp) => {
    const checked = validateDocument(presentationId, doc, stamp, false);
    return checked.ok ? { ok: true, doc: checked.doc } : { ok: false, message: checked.message };
  };

  const extracted = new Map<string, number>();
  handle(IPC.library.extractPdfPages, (e, id, doc, stamp, rawPages) => {
    if (!fromOperator(e) || !mayPrepareSource(e, typeof id === 'string' ? id : '')) return onlyOperator;
    if (onAir()) return { ok: false as const, message: PDF_PAGES_ON_AIR };
    const pages = z.array(z.number().int().min(0).max(399)).min(1).max(400).safeParse(rawPages);
    if (!pages.success) return { ok: false as const, message: 'Choose the PDF pages to extract.' };
    const checked = validateDocument(id, doc, stamp, false);
    if (!checked.ok) return { ok: false as const, message: checked.message };
    try {
      const copy = keepPdfPages(db, presentations, checked.doc, pages.data);
      extracted.set(copy.id, e.sender.id);
      changed([copy.id]);
      return { ok: true as const, ...copy };
    } catch {
      return {
        ok: false as const,
        message: 'Those pages could not be copied out. Tick them again.',
      };
    }
  });
  handle(IPC.library.showExtractedPdf, (e, id, visible) => {
    if (
      !fromOperator(e) ||
      !mayPrepareSource(e) ||
      onAir() ||
      typeof id !== 'string' ||
      extracted.get(id) !== e.sender.id ||
      typeof visible !== 'boolean'
    )
      return false;
    const ids = visible ? presentations.restore([id]) : presentations.remove([id]);
    changed(ids);
    return ids.length === 1;
  });

  handle(IPC.library.saveSlides, (e, presentationId, edited, stamp, force): SaveSlidesResult => {
    if (!fromOperator(e)) return onlyOperator;
    const checked = validateDocument(presentationId, edited, stamp, force, sentDocSchema);
    if (!checked.ok) return checked;
    const { id, doc, asSent, before } = checked;
    const theirs = rowsOf(before, new Set(slidesOf(doc).map((slide) => slide.id)));
    if (!mayChangeTranslations() && !translationsUnchanged(editDocOf(theirs, checked.now.name).doc, doc))
      return { ok: false, message: 'Use Pro Mode to change or check translations.' };
    // Its words in one form, NFC, exactly as in the validated export document.
    const names = new Map<string, string>();
    const after = applySlideEdit(before, checked.sent, undefined, names);
    const tooMany = tooManyWords(before, after);
    if (tooMany) return tooMany;
    const reading = readings.get(id);
    if (!reading || insertions.has(id)) cancelSourcePreparation(id);
    presentations.setContent(after);
    const now: SlidesNow = {
      stamp: stampOf(db, id)?.stamp ?? checked.now.stamp,
      look: lookFor(after.themeId, after),
      ids: [...names],
      own: slidesOf(doc).flatMap(({ id: was, documentPage, deck }) =>
        documentPage?.edited ? [{ id: names.get(was) ?? was, ...(deck?.motion ? { deck } : {}) }] : [],
      ),
    };
    const stay = new Set(after.slides.map((slide) => slide.id));
    const left = new Set(before.slides.flatMap((slide) => (stay.has(slide.id) ? [] : [slide.id])));
    // The mark the window opened with: after Save anyway it is not the library's. Another window's save leaves the open
    // editor what was prepared for it, or its own work could not be saved any more.
    if (inEditor?.page === e.sender) imported.saved(asSent, before, left, String(stamp), now);
    // The pages still being read behind go on being read, for the slides as they are now.
    reading?.(now.stamp);
    const revisionId = revisions.keep([before]);
    changed([id]);
    saved?.({ presentationId: id, name: checked.now.name, revisionId }, e);
    return { ok: true, revisionId, now };
  });

  handle(IPC.library.getDefaultTransition, () => defaultTransition(settings));

  handle(IPC.library.setDefaultTransition, (e, transition) => {
    if (!fromOperator(e)) return onlyOperator;
    const t = transitionSchema.safeParse(transition);
    if (!t.success) return { ok: false as const, message: 'That transition is not valid.' };
    // Any kind the editor offers (Session 27: before, every kind but a cut was kept as a fade, though the
    // editor offered them all); a slow zoom's span is the engine's to set, never a default's.
    const kept: Transition =
      t.data.kind === 'cut'
        ? { kind: 'cut', durationMs: 0 }
        : { kind: t.data.kind, durationMs: t.data.durationMs };
    settings.set(DEFAULT_TRANSITION, kept);
    defaultChanged?.();
    return { ok: true as const, transition: kept };
  });
  return {
    cancelSourcePreparation,
    drainSourcePreparation,
    documentForExport,
    sourcePreparing: () => preparations.size > 0,
  };
}
