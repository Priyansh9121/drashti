import { create } from 'zustand';
import { useMemo } from 'react';
import type {
  EditDoc,
  EditSlide,
  EditSlidesResult,
  EditSourceUpdate,
  SlideLook,
} from '../../../shared/decks/slide-edit';
import { legacyFontOf, slidesOf } from '../../../shared/decks/slide-edit';
import { findSlide, lookOn } from './ops';
import type { Measured } from '../render/letters/measure';
import type { Zoom } from './canvas/zoom';
import type { PdfCanvasTool } from './pdf/pdf-marks';
import { isPdfPage } from './pdf/pdf-context';
import type { Point } from './canvas/geometry';
import { groupedSelection } from '../../../shared/decks/element-groups';
import { sizeLook } from '../../../shared/slides/slide-size';
import { slideCanvas } from '../../../shared/pdf/document-page';
import { LINE_WRITTEN_ANEW, PAGE_WRITTEN_ANEW, writeChangedPages } from '../../../shared/pdf/page-picture';
import { WORDS_AS_PRINTED, WORDS_STAY } from '../../../shared/pdf/pdf-word-font';
import { widthOfWords } from '../render/letters/words-width';
import { convertSourceContent, SourceConversionGate, sourceContentChanges } from './source/source-conversion';

/*
 * The slide editor: the presentation being edited (a copy, changed freely
 * and saved as one change), its own Undo and Redo, which slide is shown,
 * what is selected, and the text box being typed in. Since Session 55 (Part 17a) it lives in a window of its own: a
 * save there comes back to the operator window as one change for its Undo (main tells it), and saving, throwing the
 * changes away or closing with none closes the window. It has groups along its top (the one chosen kept here), zoom,
 * and find and replace.
 */

/** The editor's groups along its top (Session 55, Part 17a). */
export type EditorGroup = 'words' | 'insert' | 'arrange' | 'design' | 'motion' | 'slides' | 'pdf';

/**
 * A change the editor makes outside the presentation (Session 55, Part 17a): Drashti's default transition, a slide
 * timer's own time and kind (the library's timer). Saved at once, it is a step of the editor's Undo and Redo all the
 * same, in its turn: taken back and given again by its own two.
 */
export interface OutsideStep {
  outside: true;
  undo: () => unknown;
  redo: () => unknown;
}

/** A step for Undo: the document as it was before it, or a change outside the presentation. */
export type EditStep = EditDoc | OutsideStep;

const isOutside = (step: EditStep): step is OutsideStep => 'outside' in step;

/** How many steps the editor's Undo remembers. */
const HISTORY = 200;
/** Arrow-key nudges this close together are one step for Undo. */
const COALESCE_MS = 1000;

/** Where a press opened a text box; `word`: a double-click, which chooses the word there. */
export type TypeAt = Point & { word?: true };

export interface EditorView {
  open: { presentationId: string; name: string } | null;
  loading: boolean;
  outsideBusy: boolean;
  /** A picture or video on its way to a slide: closing asks, as for a change, and a save waits for it. */
  bringing: boolean;
  /** Why it could not open or save. */
  problem: string | null;
  doc: EditDoc | null;
  /** The document as it was opened: anything else has changes to save. */
  opened: EditDoc | null;
  /** The document of the last save, with the words of its pages that were read since it was sent. */
  sent: EditDoc | null;
  stamp: string;
  look: SlideLook | null;
  unreadable: number;
  /** Preparation limits for imported source objects, separate from unreadable stored elements. */
  sourceIssues: string[];
  preparingSource: ReadonlySet<string>;
  slideId: string | null;
  /** Slides chosen in the slide list, in the presentation's order; none: the slide shown counts alone (chosen-slides.ts). */
  chosenSlides: readonly string[];
  /** "Choose slides": a press on a slide ticks it, for people who know neither Shift nor Cmd. */
  choosingSlides: boolean;
  /** Selected elements on the slide shown. */
  selection: string[];
  /** The text box being typed in. */
  editing: string | null;
  /** Where to put the caret when a pointer opened this text box. */
  editingAt: TypeAt | null;
  past: EditStep[];
  future: EditStep[];
  /** The last step that later ones may join (arrow-key nudges). */
  coalesce: { key: string; at: number } | null;
  /** The document before a drag started: the drag is one step. */
  gesture: EditDoc | null;
  saving: boolean;
  /** Asking whether to throw the changes away. */
  askDiscard: boolean;
  /** The presentation changed somewhere else since it was opened: asking whether to save anyway, and then stay. */
  conflict: { words: string; stay: boolean } | null;
  /** Elements made in this editor: words typed in them take the theme's look per language. */
  made: string[];
  /** Goes up as words are typed or the caret moves (the inspector shows the look at the caret). */
  textTick: number;
  /** What was just done, said in a line for as long as the slides are as it left them (sayDone). */
  said: { words: string; doc: EditDoc } | null;
  /** Something to tell the operator in the editor (the operator window's notices are underneath it). */
  note: string | null;
  /** Each text box on the slide shown, as measured where it is drawn (its words past it, its fit). */
  measured: Readonly<Record<string, Measured>>;
  /** The group chosen along the top (Session 55, Part 17a). */
  group: EditorGroup;
  /** How big the slide is drawn: fitted to its area, or a scale of its own (Session 55, Part 17a). */
  zoom: Zoom;
  /** Find and replace is open (Session 55, Part 17a). */
  finding: boolean;
  /** While typing in a text box: how many steps of its typing Undo and Redo can take (Session 55, Part 17a). */
  typing: { undo: number; redo: number };
  /** Editor view aids; guides themselves are saved on their slide. */
  aids: { snap: boolean; guides: boolean; rulers: boolean; grid: boolean };
  strip: boolean;
  masterReturnId: string | null;
  previewAt: number | null;
  /** An animated imported page asks before typing, content changes or drag previews. */
  sourceConversion: { slideIds: string[] } | null;
  /** A page-mark tool and its unfinished local pointer preview, never saved content. */
  pdfTool: PdfCanvasTool | null;
  pdfDrawing: boolean;
}

const closed: EditorView = {
  open: null,
  loading: false,
  outsideBusy: false,
  bringing: false,
  problem: null,
  doc: null,
  opened: null,
  sent: null,
  stamp: '',
  look: null,
  unreadable: 0,
  sourceIssues: [],
  preparingSource: new Set(),
  slideId: null,
  chosenSlides: [],
  choosingSlides: false,
  selection: [],
  editing: null,
  editingAt: null,
  past: [],
  future: [],
  coalesce: null,
  gesture: null,
  saving: false,
  askDiscard: false,
  conflict: null,
  made: [],
  textTick: 0,
  said: null,
  note: null,
  measured: {},
  group: 'words',
  zoom: 'fit',
  finding: false,
  typing: { undo: 0, redo: 0 },
  aids: { snap: true, guides: false, rulers: false, grid: false },
  strip: false,
  masterReturnId: null,
  previewAt: null,
  sourceConversion: null,
  pdfTool: null,
  pdfDrawing: false,
};

export const useEditor = create<EditorView>(() => closed);

const sourceGate = new SourceConversionGate();
let sourcePromptView: Pick<
  EditorView,
  'group' | 'selection' | 'editing' | 'editingAt' | 'previewAt' | 'made' | 'pdfTool'
> | null = null;

function requestSourceConversion(ids: readonly string[], resume?: () => void, next?: EditDoc): boolean {
  const s = useEditor.getState();
  if (!s.doc) return false;
  if (sourceGate.request(s.doc, ids, resume, next)) return true;
  if (!s.sourceConversion && sourceGate.pending) {
    const present = new Set(slidesOf(s.doc).flatMap((slide) => slide.elements.map((element) => element.id)));
    sourcePromptView = {
      group: s.group,
      selection: s.selection,
      editing: s.editing,
      editingAt: s.editingAt,
      previewAt: s.previewAt,
      made: s.made.filter((id) => present.has(id)),
      pdfTool: s.pdfTool,
    };
    useEditor.setState({ sourceConversion: { slideIds: sourceGate.pending.slideIds } });
  }
  return false;
}

/** Ask before a live content intent; drags are tried again after acknowledgement. */
export function allowSourceContent(slideId: string | null, resume?: () => void): boolean {
  return slideId !== null && requestSourceConversion([slideId], resume);
}

/** Acceptance itself is neither a document change nor an Undo step. */
export function acceptSourceConversion(): void {
  const resume = sourceGate.accept(useEditor.getState().doc);
  sourcePromptView = null;
  useEditor.setState({ sourceConversion: null });
  resume?.();
}

export function cancelSourceConversion(): void {
  sourceGate.reset();
  const before = sourcePromptView;
  sourcePromptView = null;
  useEditor.setState({ ...before, sourceConversion: null });
}

/** An abandoned typing session, or Undo back to its original words, needs notice again. */
export function revokeSourceContent(slideId: string): void {
  sourceGate.consume([slideId]);
}

/** How new things look on the slide shown: in the presentation's look, their words read on its ground. */
export function currentLook(): SlideLook | null {
  const s = useEditor.getState();
  const slide = s.doc ? findSlide(s.doc, s.slideId) : undefined;
  const look = s.look && lookOn(s.look, slide?.background ?? null);
  return look && s.doc && s.opened ? sizeLook(look, s.opened, slideCanvas(slide, s.doc)) : look;
}

export function useEditorLook(): SlideLook | null {
  const look = useEditor((s) => s.look);
  const fromWidth = useEditor((s) => s.opened?.width);
  const fromHeight = useEditor((s) => s.opened?.height);
  const width = useEditor((s) => (s.doc ? slideCanvas(findSlide(s.doc, s.slideId), s.doc).width : undefined));
  const height = useEditor((s) =>
    s.doc ? slideCanvas(findSlide(s.doc, s.slideId), s.doc).height : undefined,
  );
  return useMemo(
    () =>
      look && fromWidth && fromHeight && width && height
        ? sizeLook(look, { width: fromWidth, height: fromHeight }, { width, height })
        : look,
    [look, fromWidth, fromHeight, width, height],
  );
}

export const isDirty = (s: EditorView): boolean => s.doc !== null && (s.doc !== s.opened || s.bringing);

let unsubscribePdfPages: (() => void) | undefined;

/*
 * A page still being read from its PDF (Session 57, C2 part 1; the review's MEDIUM-1) shows its saved picture marked
 * Preparing…, and stays as it is until it is ready: a change to it, or a copy of it, would keep the picture for good
 * (Save makes a changed page an edited one, never read again). Its notes, name, hiding and timing still change.
 */
const PREPARING_NOTE =
  'Pages marked Preparing… are still being read from their PDF. Try again once they’re ready.';

function touchesPreparing(
  s: EditorView,
  before: EditDoc,
  next: EditDoc,
  changed: readonly string[],
): boolean {
  const preparing = s.preparingSource;
  if (preparing.size === 0) return false;
  // On a page already of marks more marks can go: its own words come in under them.
  if (changed.some((id) => preparing.has(id) && !findSlide(before, id)?.ground)) return true;
  const had = new Set(slidesOf(before).map((slide) => slide.id));
  return slidesOf(next).some(
    (slide) =>
      !had.has(slide.id) && slide.sourceOccurrenceId !== undefined && preparing.has(slide.sourceOccurrenceId),
  );
}

/** A prepared page's deck (its clicks read from the source), with the editor's own transitions on it kept. */
function preparedDeck(page: EditSlide, slide: EditSlide): Pick<EditSlide, 'deck'> {
  if (!page.deck) return {};
  const { drashti: _drashti, stepTransitions: _steps, ...source } = page.deck;
  const drashti = slide.deck?.drashti;
  const stepTransitions = slide.deck?.stepTransitions;
  return {
    deck: {
      ...source,
      ...(drashti ? { drashti } : {}),
      ...(stepTransitions ? { stepTransitions } : {}),
    },
  };
}

function stopPdfUpdates(): void {
  unsubscribePdfPages?.();
  unsubscribePdfPages = undefined;
}

function applySourceUpdate(update: EditSourceUpdate): void {
  if ('issues' in update) {
    useEditor.setState((s) => ({
      preparingSource: new Set(),
      sourceIssues: [...new Set([...s.sourceIssues, ...update.issues])],
    }));
    stopPdfUpdates();
    return;
  }
  const s = useEditor.getState();
  if (!s.doc || !s.opened) return;
  const pending = new Set(s.preparingSource);
  for (const id of update.settled) pending.delete(id);
  if (!update.pages.length) {
    useEditor.setState({ preparingSource: pending });
    return;
  }
  const pages = new Map(update.pages.map((page) => [page.id, page]));
  // Undo may still have a page that was deleted before the last save.
  const docs = [...s.past.flatMap((entry) => (isOutside(entry) ? [] : entry)), s.opened];
  const before = new Map(
    docs
      .flatMap(slidesOf)
      .filter((slide) => pages.has(slide.id))
      .map((slide) => [slide.id, slide]),
  );
  const rebased = new Map<EditDoc, EditDoc>();
  // One slide of two documents stays one: a save knows by it what was not changed.
  const taken = new Map<EditSlide, EditSlide>();
  const withPages = (doc: EditDoc): EditDoc => {
    const done = rebased.get(doc);
    if (done) return done;
    const groups = doc.groups.map((group) => {
      const slides = group.slides.map((slide) => {
        const ready = taken.get(slide);
        if (ready) return ready;
        const previous = before.get(slide.id);
        const page = pages.get(slide.id);
        // Keep an operator's picture edits and preserve notes, order and other slide settings on every history step.
        if (
          !previous ||
          !page ||
          // A page of marks takes its own words in under them; any other keeps the operator's picture edits.
          (slide.ground
            ? !page.ground || slide.ground !== previous.ground
            : slide.elements !== previous.elements) ||
          slide.background !== previous.background ||
          slide.pageSize !== previous.pageSize
        )
          return slide;
        const next = {
          ...slide,
          elements: slide.ground
            ? [...page.elements.filter((element) => element.ofPage), ...slide.elements]
            : page.elements,
          ground: page.ground,
          background: page.background,
          documentPage: page.documentPage,
          pageSize: page.pageSize,
          ...preparedDeck(page, slide),
        };
        taken.set(slide, next);
        return next;
      });
      return slides.some((slide, index) => slide !== group.slides[index]) ? { ...group, slides } : group;
    });
    const result = groups.some((group, index) => group !== doc.groups[index]) ? { ...doc, groups } : doc;
    rebased.set(doc, result);
    return result;
  };
  const doc = withPages(s.doc);
  const step = (entry: EditStep): EditStep => (isOutside(entry) ? entry : withPages(entry));
  const selection = validSelection(doc, s.slideId, s.selection);
  useEditor.setState({
    doc,
    opened: withPages(s.opened),
    sent: s.sent && withPages(s.sent),
    gesture: s.gesture ? withPages(s.gesture) : null,
    past: s.past.map(step),
    future: s.future.map(step),
    preparingSource: pending,
    selection,
    editing: s.editing && selection.includes(s.editing) ? s.editing : null,
  });
}

/** The slides read from the library, and then its pages still being prepared, each as it is ready. */
export async function readSlides(
  presentationId: string,
  slideId: string | null,
  take: (read: Extract<EditSlidesResult, { ok: true }>) => void,
): Promise<void> {
  stopPdfUpdates();
  const requestId = crypto.randomUUID();
  let ready = false;
  const buffered: EditSourceUpdate[] = [];
  const stop = window.drashti.slideEditor.onSourcePrepared((update) => {
    if (update.requestId !== requestId) return;
    if (ready) applySourceUpdate(update);
    else buffered.push(update);
  });
  unsubscribePdfPages = stop;
  const result = await window.drashti.library.slidesForEdit(presentationId, { requestId, slideId });
  if (unsubscribePdfPages !== stop) return;
  if (!result.ok) {
    stopPdfUpdates();
    useEditor.setState({ loading: false, saving: false, problem: result.message });
    return;
  }
  take(result);
  if (result.preparingSource) {
    ready = true;
    for (const update of buffered) applySourceUpdate(update);
  } else stopPdfUpdates();
}

/** Open the editor on a presentation, at a slide (or its first); `name` until its slides say theirs. */
export async function openSlideEditor(presentationId: string, name: string, slideId: string | null = null) {
  cancelSourceConversion();
  // The group along the top stays as it was, as a presentation program keeps it.
  const group = useEditor.getState().group;
  useEditor.setState({ ...closed, group, open: { presentationId, name }, loading: true });
  await readSlides(presentationId, slideId, (result) => {
    const slides = slidesOf(result.doc);
    const start = slides.find((s) => s.id === slideId) ?? slides[0];
    useEditor.setState({
      loading: false,
      open: { presentationId, name: result.doc.name },
      doc: result.doc,
      opened: result.doc,
      stamp: result.stamp,
      look: result.look,
      unreadable: result.unreadable,
      sourceIssues: result.sourceIssues ?? [],
      preparingSource: new Set(result.preparingSource),
      slideId: start?.id ?? null,
      // A PDF opens on what is done with its pages.
      group: isPdfPage(result.doc, start?.id ?? null) ? 'pdf' : group,
    });
  });
}

/** The window the editor is in closes (main closes it: Session 55, Part 17a). */
let closeWindow: () => void = () => undefined;

/** Close the editor's window when the editor closes (its own window's page sets this). */
export function setCloseWindow(close: () => void): void {
  closeWindow = close;
}

export function closeSlideEditor(): void {
  // Another presentation's slides waiting (Session 55, Part 17a): they open instead, the window staying.
  const next = pending;
  pending = null;
  cancelSourceConversion();
  stopPdfUpdates();
  useEditor.setState({ ...closed, group: useEditor.getState().group });
  if (next) void openSlideEditor(next.presentationId, '', next.slideId);
  else closeWindow();
}

/** Close, asking first when there are changes. */
export function requestClose(): void {
  const s = useEditor.getState();
  if (isDirty(s)) useEditor.setState({ askDiscard: true });
  else closeSlideEditor();
}

/** Another presentation's slides asked for while this one has changes (Session 55, Part 17a): opened once answered. */
let pending: { presentationId: string; slideId: string | null } | null = null;

/**
 * The window told to open a presentation's slides (Session 55, Part 17a): this one's, at that slide; another's at once
 * when nothing here has changed, else once the question about the changes is answered (Keep editing stays here).
 */
export function switchTo(open: { presentationId: string; slideId: string | null }): void {
  const s = useEditor.getState();
  if (s.open?.presentationId === open.presentationId && s.doc) {
    if (open.slideId) showSlide(open.slideId);
    return;
  }
  if (isDirty(s)) {
    pending = open;
    useEditor.setState({ askDiscard: true });
    return;
  }
  void openSlideEditor(open.presentationId, '', open.slideId);
}

/** The window asked to close with changes (its close button): the question about them, then closed. */
export function askBeforeClosing(): void {
  pending = null;
  if (isDirty(useEditor.getState())) useEditor.setState({ askDiscard: true });
  else closeSlideEditor();
}

/** Keep editing: the question goes, and nothing waits for it any more. */
export function keepEditing(): void {
  pending = null;
  useEditor.setState({ askDiscard: false });
}

/** Keep only selected elements that are on the slide shown. */
function validSelection(doc: EditDoc, slideId: string | null, ids: readonly string[]): string[] {
  const slide = findSlide(doc, slideId);
  return slide ? ids.filter((id) => slide.elements.some((e) => e.id === id)) : [];
}

/** The page's own words were changed: its line says so, and goes on saying it while they are typed. */
function sayWrittenAnew(s: EditorView, doc: EditDoc, says: string | null): Partial<EditorView> {
  const said = s.said?.doc === s.doc ? s.said.words : null;
  const words = says ?? [PAGE_WRITTEN_ANEW, LINE_WRITTEN_ANEW].find((each) => each === said);
  return words ? { said: { words, doc } } : {};
}

/**
 * A step for Undo: the new document, the old one remembered. `coalesce` joins steps with the same key, `withLast` this
 * one with the step before it.
 */
export function commit(
  next: EditDoc,
  options: { coalesce?: string; withLast?: boolean; select?: string[] } = {},
): void {
  const s = useEditor.getState();
  if (!s.doc || s.outsideBusy || next === s.doc) return;
  const changedSources = sourceContentChanges(s.doc, next);
  if (touchesPreparing(s, s.doc, next, changedSources)) {
    tell(PREPARING_NOTE);
    return;
  }
  if (!requestSourceConversion(changedSources, () => commit(next, options), next)) return;
  const written = writeChangedPages(s.doc, convertSourceContent(next, changedSources), widthOfWords);
  next = written.doc;
  sourceGate.consume(changedSources);
  const now = Date.now();
  const joins =
    s.past.length > 0 &&
    (options.withLast === true ||
      (options.coalesce !== undefined &&
        s.coalesce?.key === options.coalesce &&
        now - s.coalesce.at < COALESCE_MS));
  useEditor.setState({
    doc: next,
    previewAt: null,
    past: joins ? s.past : [...s.past.slice(1 - HISTORY), s.doc],
    future: [],
    coalesce: options.coalesce !== undefined ? { key: options.coalesce, at: now } : null,
    selection: validSelection(next, s.slideId, options.select ?? s.selection),
    ...sayWrittenAnew(s, next, written.says),
  });
}

/** The step just made was putting this on the slide: the document before it, else null. */
export function justPut(slideId: string, elementId: string): EditDoc | null {
  const before = useEditor.getState().past.at(-1);
  const slide = before && !isOutside(before) ? findSlide(before, slideId) : undefined;
  return before && !isOutside(before) && slide && !slide.elements.some((el) => el.id === elementId)
    ? before
    : null;
}

/** Start a drag: changes until it ends are shown, and are one step for Undo. */
export function beginGesture(): void {
  const s = useEditor.getState();
  if (s.doc && !s.gesture) useEditor.setState({ gesture: s.doc, previewAt: null });
}

/**
 * The document while dragging (not a step yet), made each time from the one the drag began on as it is now: a page read
 * from its PDF or a Save meanwhile is in that one, and the drag's own older copy took it out again (alpha.33).
 */
export function updateGesture(change: (from: EditDoc) => EditDoc): void {
  const s = useEditor.getState();
  if (!s.gesture || !s.doc) return;
  const next = change(s.gesture);
  const changedSources = sourceContentChanges(s.gesture, next);
  if (touchesPreparing(s, s.gesture, next, changedSources)) {
    useEditor.setState({ gesture: null });
    tell(PREPARING_NOTE);
    return;
  }
  if (!requestSourceConversion(changedSources)) {
    useEditor.setState({ gesture: null });
    return;
  }
  const { doc, says } = writeChangedPages(
    s.gesture,
    convertSourceContent(next, changedSources),
    widthOfWords,
  );
  useEditor.setState({ doc, ...sayWrittenAnew(s, doc, says) });
  sourceGate.consume(changedSources);
}

/** End a drag: one step for Undo, if anything moved. */
export function endGesture(): void {
  const s = useEditor.getState();
  if (!s.gesture) return;
  const before = s.gesture;
  if (s.doc === before || !s.doc) {
    useEditor.setState({ gesture: null });
    return;
  }
  useEditor.setState({
    gesture: null,
    past: [...s.past.slice(1 - HISTORY), before],
    future: [],
    coalesce: null,
  });
}

function runOutside(step: OutsideStep, direction: 'undo' | 'redo'): void {
  // Of the steps as they are by then: pages read from a PDF meanwhile are in them.
  const advance = () =>
    useEditor.setState(({ past, future }) => {
      const [before, after] = [past.filter((x) => x !== step), future.filter((x) => x !== step)];
      return direction === 'undo'
        ? { past: before, future: [step, ...after], coalesce: null }
        : { past: [...before, step], future: after, coalesce: null };
    });
  try {
    const result = step[direction]();
    if (result instanceof Promise) {
      const completion: Promise<unknown> = result;
      useEditor.setState({ outsideBusy: true });
      void completion.then(
        (ok) => {
          if (ok === true) advance();
          useEditor.setState({ outsideBusy: false });
        },
        () => {
          useEditor.setState({ outsideBusy: false });
          tell('That change could not be undone or redone. Try again.');
        },
      );
    } else advance();
  } catch {
    tell('That change could not be undone or redone. Try again.');
  }
}

/**
 * The slide shown once `next` is the document: this one, unless the change is on others alone (then the first of them,
 * so that it is seen); where it is gone, the nearest before it that is there.
 */
function shownIn(next: EditDoc, now: EditDoc, shown: string | null): string | null {
  const all = slidesOf(now);
  const was = new Map(all.map((s) => [s.id, s]));
  const changed = slidesOf(next).filter((s) => was.get(s.id) !== s);
  const here = changed.length === 0 || shown === now.master?.id || changed.some((s) => s.id === shown);
  if (here && findSlide(next, shown)) return shown;
  if (changed[0]) return changed[0].id;
  const before = all.slice(0, all.findIndex((s) => s.id === shown) + 1);
  return (before.findLast((s) => findSlide(next, s.id)) ?? slidesOf(next)[0])?.id ?? null;
}

export function undo(): void {
  cancelSourceConversion();
  const s = useEditor.getState();
  const prev = s.past.at(-1);
  if (!prev || !s.doc || s.editing || s.outsideBusy) return;
  if (isOutside(prev)) {
    runOutside(prev, 'undo');
    return;
  }
  const slideId = shownIn(prev, s.doc, s.slideId);
  useEditor.setState({
    doc: prev,
    problem: null,
    previewAt: null,
    past: s.past.slice(0, -1),
    future: [s.doc, ...s.future],
    coalesce: null,
    slideId,
    selection: validSelection(prev, slideId, s.selection),
  });
  sayDone('The last change is taken back.');
}

export function redo(): void {
  cancelSourceConversion();
  const s = useEditor.getState();
  const next = s.future[0];
  if (!next || !s.doc || s.editing || s.outsideBusy) return;
  if (isOutside(next)) {
    runOutside(next, 'redo');
    return;
  }
  const slideId = shownIn(next, s.doc, s.slideId);
  useEditor.setState({
    doc: next,
    past: [...s.past, s.doc],
    previewAt: null,
    future: s.future.slice(1),
    coalesce: null,
    slideId,
    selection: validSelection(next, slideId, s.selection),
  });
  sayDone('The change is there again.');
}

/** A change made outside the presentation, now (Session 55, Part 17a): one step for Undo, nothing left to redo. */
export function noteOutside(step: Pick<OutsideStep, 'undo' | 'redo'>): void {
  const s = useEditor.getState();
  useEditor.setState({
    past: [...s.past.slice(1 - HISTORY), { outside: true, ...step }],
    future: [],
    coalesce: null,
  });
}

export function select(ids: readonly string[], { expandGroups = true } = {}): void {
  const s = useEditor.getState();
  if (!s.doc) return;
  const elements = findSlide(s.doc, s.slideId)?.elements ?? [];
  useEditor.setState({
    selection: validSelection(s.doc, s.slideId, expandGroups ? groupedSelection(elements, ids) : ids),
    previewAt: null,
    editing: null,
    editingAt: null,
  });
}

export function showSlide(slideId: string): void {
  const s = useEditor.getState();
  if (!s.doc || !findSlide(s.doc, slideId)) return;
  cancelSourceConversion();
  useEditor.setState({
    slideId,
    chosenSlides: [],
    selection: [],
    editing: null,
    editingAt: null,
    previewAt: null,
    pdfTool: null,
    pdfDrawing: false,
  });
}

export function startEditing(elementId: string, at: TypeAt | null = null): void {
  const s = useEditor.getState();
  const element = s.doc ? findSlide(s.doc, s.slideId)?.elements.find((el) => el.id === elementId) : undefined;
  if (element?.kind !== 'text') {
    if (element?.name === WORDS_AS_PRINTED) tell(WORDS_STAY);
    // Insert Text calls commit then starts typing. Its proposed element is not
    // published until the pending content change is accepted.
    const proposed = sourceGate.pending?.next;
    if (
      proposed &&
      findSlide(proposed, s.slideId)?.elements.some((el) => el.id === elementId && el.kind === 'text')
    )
      sourceGate.pending?.after.push(() => startEditing(elementId, at));
    return;
  }
  if (element.hidden) {
    tell(
      'These words are hidden. Show them first: turn on All tools, and press the eye beside them at the right.',
    );
    return;
  }
  const legacy = legacyFontOf(element);
  if (legacy) {
    tell(
      `These words are typed in a legacy font (${legacy}): the box can be moved and resized, but its words cannot be edited yet.`,
    );
    return;
  }
  if (!allowSourceContent(s.slideId, () => startEditing(elementId, at))) return;
  useEditor.setState({ editing: elementId, editingAt: at, selection: [elementId], previewAt: null });
}

/** Tell the operator something, in the editor. */
export function tell(note: string | null): void {
  useEditor.setState({ note });
}

/** What was just done, in a line: "Slide 4 deleted." It goes by itself with the next change, Undo too. */
export function sayDone(words: string): void {
  const { doc } = useEditor.getState();
  useEditor.setState({ said: doc && { words, doc }, note: null });
}

export function stopEditing(): void {
  const s = useEditor.getState();
  if (s.slideId) revokeSourceContent(s.slideId);
  const elements = s.doc ? findSlide(s.doc, s.slideId)?.elements : undefined;
  useEditor.setState({
    editing: null,
    editingAt: null,
    ...(s.editing && elements ? { selection: groupedSelection(elements, s.selection) } : {}),
  });
}

/** Remember that an element was made here (its typed words take the theme's look). */
export function noteMade(id: string): void {
  useEditor.setState((s) => ({ made: [...s.made, id] }));
}
