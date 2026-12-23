import { Words31 } from '../ui/Answers31';
import { slideCanvas } from '../../../shared/document-page';
import { DECK_MOTION_APPROXIMATION } from '../../../shared/deck-edit-motion';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { EditDoc } from '../../../shared/slide-edit';
import { slidesOf } from '../../../shared/slide-edit';
import { renderEditedSlide } from '../../../shared/slide-design';
import { keyText, SHOW_F_KEYS } from '../../../shared/keymap';
import { editorKeys } from '../../../shared/window-keys';
import { isTyping, shortcutKey } from '../operator/useKeymap';
import { loadMedia } from '../library/library-store';
import { PlacedInParent } from '../render/Placed';
import { SlideView } from '../render/SlideView';
import { OversetMark, OversetWatch } from '../render/measure';
import { Button, IconButton } from '../ui/Button';
import { usePersistentState } from '../ui/persist';
import { Tooltip } from '../ui/Tooltip';
import { cx } from '../ui/cx';
import { dragsOver } from '../ui/drags-over';
import { ConfirmDialog, Dialog, useFocusTrap } from '../ui/Dialog';
import { KeepChangesDialog, SAVES_LIBRARY, savesLive } from '../ui/KeepChanges';
import { plural } from '../ui/text';
import { useEngine } from '../engine/engine-store';
import { showQuiet } from '../engine/show-quiet';
import type { TabItem } from '../ui/Tabs';
import { TabPanel, Tabs } from '../ui/Tabs';
import {
  ArrowLeftRight,
  Download,
  EyeOff,
  LayoutTemplate,
  Languages,
  ListPlus,
  Palette,
  AlertTriangle,
  Pin,
  PinOff,
  Redo2,
  SlidersHorizontal,
  Sparkles,
  Type,
  Undo2,
  X,
} from '../ui/icons';
import '../ui/drop-line.css';
import { Notice } from '../ui/Notice';
import { Loading } from '../ui/States';
import { Truncate } from '../ui/Truncate';
import { Canvas } from './Canvas';
import { foldNow, HIDE_WHEN_NARROW, HIDE_WHEN_SHORT, tabDropsRibbon, useEditorFold } from './editor-fold';
import type { EditorGroup } from './editor-store';
import {
  acceptSourceConversion,
  cancelSourceConversion,
  closeSlideEditor,
  commit,
  isDirty,
  keepEditing,
  requestClose,
  revokeSourceContent,
  saveSlides,
  select,
  showSlide,
  tell,
  useEditor,
} from './editor-store';
import { FindPanel } from './FindPanel';
import { Inspector } from './Inspector';
import { MediaPicker, naturalSize } from './MediaPicker';
import type { Point } from './geometry';
import { addElement, changeSlide, findSlide, newMedia, placeOf, placeSlide, setSoundCue } from './ops';
import { ArrangeGroup, DesignGroup, InsertGroup, MotionGroup, SlidesGroup } from './Ribbon';
import { finishTextEditing, redoAny, undoAny } from './TextBoxEditor';
import { WordsGroup } from './WordsGroup';
import { TranslationDialog } from './TranslationDialog';
import { useMode } from '../operator/mode-store';
import { zoomIn, zoomOut } from './zoom';
import { SOURCE_CONVERSION_WARNING } from './source-conversion';
import { PdfDialogs, PdfRow } from './PdfWork';
import { usePdfWork } from './use-pdf-work';
import { SourceIssues, sourceNotes } from './SourceIssues';
import { pdfEditorTabs } from './pdf-context';

/*
 * The slide editor (PLAN.md 5.2, Session 7), since Session 55 (Part 17a) in a window of its own, as a presentation
 * program is laid out but in Drashti's own words and look: its groups along the top (Words, Insert, Arrange, Design,
 * Motion, Slides), each a row of tools; the slides on the left, the slide being edited in the middle (zoomed to fit,
 * or in and out), what is selected (or the slide's own settings) on the right. Undo and Redo take back every change,
 * typing too, by their buttons and keys. Saving is one change for the operator window's Undo; Cancel (or Esc) asks
 * first when there are changes, and so does closing the window.
 */

/** The groups along the top, in their order (Session 55, Part 17a). */
const GROUPS: readonly TabItem<EditorGroup>[] = [
  { id: 'words', label: 'Words', icon: Type },
  { id: 'insert', label: 'Insert', icon: ListPlus },
  { id: 'arrange', label: 'Arrange', icon: ArrowLeftRight },
  { id: 'design', label: 'Design', icon: Palette },
  { id: 'motion', label: 'Motion', icon: Sparkles },
  { id: 'slides', label: 'Slides', icon: LayoutTemplate },
];

/** Undo's and Redo's words, shown where the top has room for them (alpha.21: a 60rem top). */
const WORDS_WHEN_ROOM = 'hidden @[60rem]/editor-top:inline';

/**
 * When Drashti reads a page's or slide's words and shapes for editing (Session 58, PD-2): one phrase for the Preparing
 * chip, a slide's name in the list and the operator guide (operator-guide.md's PowerPoint and PDF paragraph).
 */
const READ_WHEN = 'nothing is up and the stream is neither on air nor recording';

export function SlideEditor({ platform }: { platform: string }) {
  const open = useEditor((s) => s.open);
  if (!open) return <Loading label="Opening the slides…" className="h-screen" />;
  return <Editor key={open.presentationId} platform={platform} name={open.name} />;
}

/** As the renderer sees a slide being edited. */
const renderSlide = renderEditedSlide;

function Editor({ platform, name }: { platform: string; name: string }) {
  const translationReadOnly = useMode((state) => state.mode !== 'pro');
  const [translating, setTranslating] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const sourceWarningId = useId();
  const loading = useEditor((s) => s.loading);
  const doc = useEditor((s) => s.doc);
  const slideId = useEditor((s) => s.slideId);
  const problem = useEditor((s) => s.problem);
  const saving = useEditor((s) => s.saving);
  const outsideBusy = useEditor((s) => s.outsideBusy);
  const askDiscard = useEditor((s) => s.askDiscard);
  const sourceConversion = useEditor((s) => s.sourceConversion);
  const warningDecks =
    doc && sourceConversion ? sourceConversion.slideIds.map((id) => findSlide(doc, id)?.deck) : [];
  const pdfDrawing = useEditor((s) => s.pdfDrawing);
  const steps = useEditor((s) => s.past.length);
  const strip = useEditor((s) => s.strip);
  const finding = useEditor((s) => s.finding);
  // A small window (a22-ribbonfold): the ribbon folds when it is short, a group's tab dropping it over the slide; the
  // Inspector folds when it is narrow, its button opening it over the slide. Either kept open by choice, for this
  // window while Drashti runs.
  const fold = useEditorFold();
  const [ribbonKept, keepRibbon] = usePersistentState('editor.ribbonKept', false, isBoolean, 'run');
  const [inspectorKept, keepInspector] = usePersistentState('editor.inspectorKept', false, isBoolean, 'run');
  const [ribbonDropped, setRibbonDropped] = useState(false);
  const [inspectorOver, setInspectorOver] = useState(false);
  // A PDF's "Source document limits" notes fold too in a short window, behind a button over the slide (QA23-X95N-1d).
  const [notesOver, setNotesOver] = useState(false);
  const ribbonFolded = fold.ribbon && !ribbonKept;
  const inspectorFolded = fold.inspector && !inspectorKept;
  const dropped = ribbonFolded && ribbonDropped;
  const over = inspectorFolded && inspectorOver;
  const notesFolded = fold.ribbon;
  const notesShown = notesFolded && notesOver;
  // Nothing comes back open by itself: what was open when its fold ended is closed (a22-review-ribbonfold nit).
  const [foldSeen, setFoldSeen] = useState(fold);
  if (foldSeen !== fold) {
    setFoldSeen(fold);
    if (!fold.ribbon) {
      setRibbonDropped(false);
      setNotesOver(false);
    }
    if (!fold.inspector) setInspectorOver(false);
  }
  const notesBox = useRef<HTMLDivElement>(null);
  const notesButton = useRef<HTMLButtonElement>(null);
  const notesId = useId();
  const header = useRef<HTMLElement>(null);
  const droppedBox = useRef<HTMLDivElement>(null);
  const overBox = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const overId = useId();
  const foldInspector = useRef<HTMLButtonElement>(null);
  // Where the keyboard goes once a button that keeps or folds something is gone or hidden (round 2, R2-S1: it fell to
  // the page): the control that takes its place, given the keyboard after the render that shows it.
  const keyboardTo = useRef<'tab' | 'opener' | 'fold-inspector' | null>(null);
  useLayoutEffect(() => {
    const to = keyboardTo.current;
    if (!to) return;
    keyboardTo.current = null;
    if (to === 'tab') tabsIn(header.current)?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    else if (to === 'opener') opener.current?.focus();
    else foldInspector.current?.focus();
  });
  // What is open over the slide folds again when it is left for elsewhere in the editor: a press there, or the
  // keyboard moving there (Tab, Shift+Tab), so no control it covers ever has the keyboard (WCAG 2.4.11,
  // a22-review-ribbonfold M1). Menus and dialogs opened from it are drawn outside the editor, and keep it. A field in
  // it pressed away from lets go of the keyboard first, so what was typed in it is kept (S2). Escape is its first
  // step back (below).
  useEffect(() => {
    if (!dropped && !over && !notesShown) return;
    const leave = (target: EventTarget | null, press: boolean) => {
      const t = target instanceof Node ? target : null;
      if (!t || !root.current?.contains(t)) return;
      const away = (box: HTMLElement | null, toggle: HTMLElement | null) =>
        !box?.contains(t) && !toggle?.contains(t);
      if (notesShown && away(notesBox.current, notesButton.current)) {
        if (press) letGo(notesBox.current);
        setNotesOver(false);
      }
      // The ribbon's own: its tabs for a press (a press on the title folds it), the whole top for the keyboard, which
      // goes from the tabs through the top's buttons into the ribbon (round 2, R2-M1: WCAG 2.1.1). The ribbon hangs
      // under the top and never covers it, so 2.4.11 still holds.
      if (dropped && away(droppedBox.current, press ? tabsIn(header.current) : header.current)) {
        if (press) letGo(droppedBox.current);
        setRibbonDropped(false);
      }
      if (over && away(overBox.current, opener.current)) {
        if (press) letGo(overBox.current);
        setInspectorOver(false);
      }
    };
    const onDown = (e: PointerEvent) => {
      leave(e.target, true);
    };
    const onFocus = (e: FocusEvent) => {
      leave(e.target, false);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('focusin', onFocus, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('focusin', onFocus, true);
    };
  }, [dropped, over, notesShown]);
  /** Escape's first step back in a small window: what is open over the slide folds, the keyboard back on its button. */
  const foldOver = (): boolean => {
    const at = document.activeElement;
    if (notesShown) {
      setNotesOver(false);
      if (notesBox.current?.contains(at) || notesButton.current === at) notesButton.current?.focus();
      return true;
    }
    if (over) {
      setInspectorOver(false);
      if (overBox.current?.contains(at) || opener.current === at) opener.current?.focus();
      return true;
    }
    if (dropped) {
      setRibbonDropped(false);
      if (droppedBox.current?.contains(at) || tabsIn(header.current)?.contains(at))
        tabsIn(header.current)?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
      return true;
    }
    return false;
  };
  // The dropped ribbon reaches no lower than the window: it scrolls within it there. Measured again at every render
  // (the top can gain a row while it is down: Save a PDF copy…, Adding the picture…; a22-review-ribbonfold S3) and
  // as the window changes size.
  useLayoutEffect(() => {
    const box = droppedBox.current;
    if (dropped && box) box.style.maxHeight = roomBelow(box);
  });
  useEffect(() => {
    const box = droppedBox.current;
    if (!dropped || !box) return;
    const room = () => {
      box.style.maxHeight = roomBelow(box);
    };
    window.addEventListener('resize', room);
    return () => {
      window.removeEventListener('resize', room);
    };
  }, [dropped]);
  // Its slide is on the screens now: saving changes them at once.
  const presentationId = useEditor((s) => s.open?.presentationId);
  const live = useEngine(
    (e) => presentationId !== undefined && e.state?.layers.slide?.presentationId === presentationId,
  );
  const conflict = useEditor((s) => s.conflict);
  // Undo and Redo, typing too (Session 55, Part 17a): while typing, its own steps first, then the editor's.
  const canUndo = useEditor(
    (s) => !s.outsideBusy && (s.past.length > 0 || (s.editing !== null && s.typing.undo > 0)),
  );
  const canRedo = useEditor(
    (s) => !s.outsideBusy && (s.future.length > 0 || (s.editing !== null && s.typing.redo > 0)),
  );
  const dirty = useEditor(isDirty);
  const unreadable = useEditor((s) => s.unreadable);
  const sourceIssues = useEditor((s) => s.sourceIssues);
  const preparingSource = useEditor((s) => s.slideId !== null && s.preparingSource.has(s.slideId));
  const note = useEditor((s) => s.note);
  const [picking, setPicking] = useState<'picture' | 'sound' | null>(null);
  const [pickingBusy, setPickingBusy] = useState(false);
  const pendingPick = useRef<{ id: number; busy: boolean; save: boolean | null }>({
    id: 0,
    busy: false,
    save: null,
  });
  const pdf = usePdfWork({
    open: picking !== null || pickingBusy,
    waiting: () => pendingPick.current.busy,
  });
  const { atWork, insertingPages } = pdf;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const cancelPicking = useCallback(() => {
    pendingPick.current = { id: pendingPick.current.id + 1, busy: false, save: null };
    setPickingBusy(false);
    setPicking(null);
  }, []);
  const saveWhenReady = useCallback(
    (force = false) => {
      if (atWork() || useEditor.getState().sourceConversion || useEditor.getState().pdfDrawing) return;
      finishTextEditing();
      if (pendingPick.current.busy) pendingPick.current.save = force;
      else void saveSlides(force);
    },
    [atWork],
  );
  const placeMedia = (
    load: (
      presentationId: string,
    ) => Promise<{ id: string; kind: 'image' | 'video' } | { message: string } | null>,
    at?: Point,
  ) => {
    const before = useEditor.getState();
    if (
      !before.doc ||
      !before.slideId ||
      before.saving ||
      before.outsideBusy ||
      before.askDiscard ||
      before.sourceConversion ||
      before.pdfDrawing ||
      pendingPick.current.busy
    )
      return;
    finishTextEditing();
    const target = { presentationId: before.doc.presentationId, slideId: before.slideId };
    const request = pendingPick.current.id + 1;
    pendingPick.current = { id: request, busy: true, save: null };
    setPickingBusy(true);
    const current = () => alive.current && pendingPick.current.id === request;
    void (async () => {
      try {
        const media = await load(target.presentationId);
        if (!media || !current()) return;
        if ('message' in media) {
          tell(media.message);
          return;
        }
        const size = await naturalSize(media);
        if (!current()) return;
        const now = useEditor.getState();
        const slide = now.doc ? findSlide(now.doc, target.slideId) : undefined;
        if (now.doc?.presentationId !== target.presentationId || !slide) return;
        const element = newMedia({ ...media, ...(size ?? {}) }, slideCanvas(slide, now.doc), at);
        commit(
          addElement(now.doc, slide.id, element),
          now.slideId === slide.id ? { select: [element.id] } : {},
        );
        const queuedSave = pendingPick.current.save;
        if (queuedSave !== null) void saveSlides(queuedSave);
      } catch {
        if (current()) tell('Drashti couldn’t add the picture or video. Choose it again.');
      } finally {
        if (current()) cancelPicking();
      }
    })();
  };
  const pictureFromComputer = (path: string | null, at?: Point) => {
    if (atWork() || picking !== null) return;
    placeMedia(async (presentationId) => {
      const result = await window.drashti.slideEditor.addPicture(presentationId, path);
      if (!result.ok) return { message: result.message };
      return result.mediaId ? { id: result.mediaId, kind: 'image' } : null;
    }, at);
  };
  const mac = platform === 'darwin';
  // Its buttons' keys, as this computer writes them, from the keys the window acts on (alpha.24, keyplat R5).
  const shown = (name: Parameters<typeof editorKeys>[0]) =>
    keyText(editorKeys(name, platform)[0] ?? '', platform);
  const shownPage = doc ? findSlide(doc, slideId) : undefined;

  // Esc steps back: fold what is open over the slide (a small window), close find, stop typing, then let go of the
  // selection, then close (asking first).
  useFocusTrap(root, () => {
    const s = useEditor.getState();
    if (atWork() || s.askDiscard || s.conflict || s.sourceConversion) return;
    if (foldOver()) return;
    if (s.finding) useEditor.setState({ finding: false });
    else if (s.pdfTool) {
      if (s.slideId) revokeSourceContent(s.slideId);
      useEditor.setState({ pdfTool: null, pdfDrawing: false });
    } else if (s.editing) finishTextEditing();
    else if (s.selection.length > 0) select([]);
    else requestClose();
  });

  // The library's pictures and videos (names, and the slide's background picture).
  useEffect(() => {
    void loadMedia();
  }, []);

  // The window's keys: Save, Undo and Redo, Find, and zoom; typing in a field or a text box keeps its own keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useEditor.getState().sourceConversion) return;
      // The show's F-keys (Clear all, Oops, the Wallpaper...): the operator window acts on them (Session 55, 17a).
      if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.repeat && SHOW_F_KEYS.includes(e.key)) {
        e.preventDefault();
        void window.drashti.slideEditor.showKey(e.key);
        return;
      }
      if (outsideBusy || translating) return;
      const m = mac ? e.metaKey : e.ctrlKey;
      if (!m || e.altKey) return;
      // With a Gujarati or Hindi layout, the Latin letter in the key's place (hunt S3-3), while typing too.
      const key = shortcutKey(e).toLowerCase();
      if (insertingPages()) {
        e.preventDefault();
        return;
      }
      if (key === 's' || e.key === 'Enter') {
        e.preventDefault();
        saveWhenReady();
        return;
      }
      if (key === 'f') {
        e.preventDefault();
        useEditor.setState({ finding: true });
        // Open already: the words to find chosen again.
        document.querySelector<HTMLInputElement>('[data-testid="find-text"]')?.select();
        return;
      }
      // Zoom (Session 55, Part 17a): in, out, and to fit.
      if (e.key === '=' || e.key === '+' || e.code === 'Equal') {
        e.preventDefault();
        zoomBy('in');
        return;
      }
      if (e.key === '-' || e.code === 'Minus') {
        e.preventDefault();
        zoomBy('out');
        return;
      }
      if (e.key === '0' || e.code === 'Digit0') {
        e.preventDefault();
        useEditor.setState({ zoom: 'fit' });
        return;
      }
      if (isTyping(e.target)) return;
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undoAny();
      } else if ((key === 'z' && e.shiftKey) || (key === 'y' && !mac)) {
        e.preventDefault();
        redoAny();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [mac, saveWhenReady, insertingPages, outsideBusy, translating]);

  // A source page can be linked where it is a picture of a deck's or an old file's page (Link source page…).
  const sourceLink =
    shownPage &&
    (!shownPage.documentPage ||
      shownPage.documentPage.ext === 'ppt' ||
      shownPage.documentPage.ext === 'key') &&
    shownPage.elements.some((element) => element.kind === 'image')
      ? pdf.openSourceLink
      : undefined;
  const notes = sourceNotes(sourceIssues);
  return (
    <div
      ref={root}
      tabIndex={-1}
      aria-labelledby={titleId}
      data-testid="slide-editor"
      className="flex h-screen flex-col bg-ink text-fg focus:outline-none"
    >
      {/* Undo's and Redo's words only from a 60rem top (alpha.21's fit pass: at the window's least on Windows, 884 px
          inside, the top was 905 px and Save ran off the window); their icons alone narrower, named either way. */}
      {/* Below xl the top wraps whole controls, in their order, only where one row cannot hold them (200% zoom): the
          title's basis is its least width, so a line breaks only where one row would overflow, and a row that fits
          is laid out exactly as before, the title taking the room left (a22-review-x96 M1: with an 8rem basis, Save
          dropped to a second row at 1024 × 645). Its least is 5rem: at the window's least on Windows (884 inside) one
          row needs the title at 91 px or less, so with 6rem Done went to a second row there. From xl up it never
          wraps. */}
      <header
        ref={header}
        data-window-bar=""
        className="@container/editor-top flex shrink-0 items-center gap-1.5 border-b border-line bg-panel px-3 py-1.5 max-xl:flex-wrap"
      >
        {/* In Rekha a name the operator typed is set in its words' face (the art director, ART-DIRECTION.md §7). */}
        <h1 id={titleId} className="min-w-20 flex-[1_1_5rem] font-display text-sm font-bold rekha:font-sans">
          <Truncate text={`Slides of “${name}”`} />
        </h1>
        <Tabs
          group="editor"
          label="The editor’s groups"
          items={pdfEditorTabs(GROUPS, pdf.page)}
          value={pdf.shownGroup}
          size="sm"
          className="max-xl:[&_svg]:hidden xl:gap-1"
          {...(ribbonFolded ? { expanded: dropped } : {})}
          onChange={(next) => {
            const now = useEditor.getState();
            if (next !== 'pdf') {
              if (now.pdfTool && now.slideId) revokeSourceContent(now.slideId);
              useEditor.setState({ group: next, pdfTool: null, pdfDrawing: false });
            } else useEditor.setState({ group: next });
            // Folded, a group's tab drops its ribbon over the slide.
            if (tabDropsRibbon(ribbonKept, ribbonFolded, foldNow())) setRibbonDropped(true);
          }}
        />
        <Tooltip content="Undo the last change" kbd={shown('undo')} side="bottom">
          <Button
            size="sm"
            variant="ghost"
            icon={Undo2}
            aria-label="Undo"
            disabled={!canUndo}
            onClick={undoAny}
          >
            <span className={WORDS_WHEN_ROOM}>Undo</span>
          </Button>
        </Tooltip>
        <Tooltip content="Redo the change you undid" kbd={shown('redo')} side="bottom">
          <Button
            size="sm"
            variant="ghost"
            icon={Redo2}
            aria-label="Redo"
            disabled={!canRedo}
            onClick={redoAny}
          >
            <span className={WORDS_WHEN_ROOM}>Redo</span>
          </Button>
        </Tooltip>
        <Button
          size="sm"
          variant="ghost"
          disabled={!doc}
          icon={Languages}
          aria-label={translationReadOnly ? 'Translation status…' : 'Translate…'}
          title={translationReadOnly ? 'Translation status…' : 'Translate…'}
          onClick={() => {
            finishTextEditing();
            setTranslating(true);
          }}
        >
          <span className={WORDS_WHEN_ROOM}>
            {translationReadOnly ? 'Translation status…' : 'Translate…'}
          </span>
        </Button>
        {!pdf.rowShown && (
          <Button
            size="sm"
            variant="ghost"
            icon={Download}
            data-testid="pdf-save-copy"
            // Its words only where the top has room, as Undo's, Redo's and Translate's (audit middle E9).
            successKey={pdf.copied}
            aria-label="Save a PDF copy…"
            title="Save a PDF copy…"
            disabled={!doc || pdf.busy}
            onClick={() => {
              void pdf.saveCopy();
            }}
          >
            <span className={WORDS_WHEN_ROOM}>Save a PDF copy…</span>
          </Button>
        )}
        <Button
          size="sm"
          disabled={pdf.pending !== null}
          onClick={() => {
            // Words still being typed count as a change: keep them first, so closing asks.
            finishTextEditing();
            requestClose();
          }}
        >
          Cancel
        </Button>
        <Button
          variant="primary"
          size="sm"
          kbd={shown('save')}
          disabled={
            saving ||
            outsideBusy ||
            loading ||
            !doc ||
            pickingBusy ||
            pdfDrawing ||
            pdf.pending !== null ||
            sourceConversion !== null
          }
          data-testid="save-slides"
          onClick={() => {
            saveWhenReady();
          }}
        >
          {dirty ? 'Save' : 'Done'}
        </Button>
      </header>
      {translating && (
        <TranslationDialog readOnly={translationReadOnly} onClose={() => setTranslating(false)} />
      )}
      {pdf.pending === 'save-copy' && !pdf.rowShown && (
        <p
          className="border-b border-line px-3 py-1 text-xs text-muted"
          role="status"
          data-testid="pdf-pages-pending"
        >
          <Words31>Writing the PDF copy…</Words31>
        </p>
      )}
      {pickingBusy && picking === null && (
        <p className="border-b border-line px-3 py-1 text-xs text-muted" role="status">
          <Words31>Adding the picture…</Words31>
        </p>
      )}
      {/* Folded (a short window), the ribbon is dropped over the slide by its tab, under the top; else in its place,
          its wrappers no boxes of their own (display: contents), so it is laid out exactly as before. */}
      <div
        className={
          ribbonFolded
            ? 'relative z-30 h-0 shrink-0'
            : ribbonKept
              ? 'contents'
              : cx('contents', HIDE_WHEN_SHORT)
        }
        hidden={ribbonFolded && !dropped}
        data-testid={ribbonFolded ? 'editor-ribbon-folded' : undefined}
      >
        <div
          ref={droppedBox}
          className={
            ribbonFolded
              ? 'absolute inset-x-0 top-0 overflow-y-auto border-b border-line bg-panel-2 shadow-overlay'
              : 'contents'
          }
        >
          <TabPanel
            group="editor"
            id={pdf.shownGroup}
            className={
              ribbonFolded
                ? 'flex shrink-0 items-center overflow-x-auto px-3 py-1'
                : 'flex shrink-0 items-center overflow-x-auto border-b border-line bg-panel-2 px-3 py-1'
            }
          >
            {/* First in its row, in view however far the row scrolls sideways: Show the ribbon where it is dropped,
                Fold the ribbon where it is kept open in a short window. */}
            {ribbonFolded ? (
              <Button
                size="sm"
                variant="ghost"
                icon={Pin}
                className="mr-2 shrink-0"
                onClick={() => {
                  keepRibbon(true);
                  setRibbonDropped(false);
                }}
              >
                Show the ribbon
              </Button>
            ) : (
              fold.ribbon && (
                <Button
                  size="sm"
                  variant="ghost"
                  icon={PinOff}
                  className="mr-2 shrink-0"
                  onClick={() => {
                    keyboardTo.current = 'tab';
                    keepRibbon(false);
                  }}
                >
                  Fold the ribbon
                </Button>
              )
            )}
            <div data-testid="editor-ribbon" data-group={pdf.shownGroup} className="flex min-w-0 items-start">
              {pdf.shownGroup === 'words' && (
                <WordsGroup
                  findKbd={shown('find')}
                  outdentKbd={shown('outdent')}
                  indentKbd={shown('indent')}
                  onFind={() => {
                    useEditor.setState({ finding: true });
                  }}
                />
              )}
              {pdf.shownGroup === 'insert' && (
                <InsertGroup
                  onPicture={() => {
                    setPicking('picture');
                  }}
                  onPictureFile={() => pictureFromComputer(null)}
                  pictureBusy={pickingBusy}
                  onSound={() => setPicking('sound')}
                />
              )}
              {pdf.shownGroup === 'arrange' && <ArrangeGroup />}
              {pdf.shownGroup === 'design' && <DesignGroup key={slideId} />}
              {pdf.shownGroup === 'motion' && <MotionGroup key={slideId} />}
              {pdf.shownGroup === 'slides' && <SlidesGroup />}
              {pdf.rowShown && (
                <PdfRow
                  work={pdf}
                  blocked={
                    loading || saving || outsideBusy || pickingBusy || pdfDrawing || sourceConversion !== null
                  }
                />
              )}
            </div>
          </TabPanel>
        </div>
      </div>
      {doc?.master?.id === slideId && (
        <div
          className="flex shrink-0 items-center justify-between gap-3 border-b border-second/30 bg-second/10 px-3 py-1"
          data-testid="editor-master-banner"
        >
          <p className="text-sm text-fg">
            Editing the master — shared behind this presentation’s own slides.
          </p>
          <Button
            size="sm"
            data-testid="master-done"
            onClick={() => {
              finishTextEditing();
              const s = useEditor.getState();
              const target =
                s.masterReturnId && s.doc && findSlide(s.doc, s.masterReturnId)
                  ? s.masterReturnId
                  : s.doc?.groups.flatMap((g) => g.slides)[0]?.id;
              if (target) showSlide(target);
            }}
          >
            Done editing master
          </Button>
        </div>
      )}
      {problem && (
        <Notice tone="danger" className="m-2">
          {problem}
        </Notice>
      )}
      {note && (
        <Notice
          tone="info"
          className="m-2"
          data-testid="editor-note"
          onDismiss={() => {
            tell(null);
          }}
        >
          {note}
        </Notice>
      )}
      {unreadable > 0 && (
        <Notice tone="warning" className="m-2">
          {unreadable === 1 ? 'One element' : `${unreadable} elements`} on these slides could not be read. It
          is kept as it is, but not shown here.
        </Notice>
      )}
      {/* In a short window they fold behind a button over the slide (below), never dropped. */}
      {!notesFolded && (
        <SourceIssues
          issues={sourceIssues}
          blocked={pdf.busy}
          onLink={sourceLink}
          className={cx('m-2', HIDE_WHEN_SHORT)}
        />
      )}
      {loading || !doc ? (
        <Loading label="Opening the slides…" className="flex-1" />
      ) : (
        <main className="flex min-h-0 flex-1 flex-col" aria-label="The slides">
          <div className="relative flex min-h-0 flex-1">
            {!strip && <SlideList doc={doc} current={slideId} />}
            <div className="relative flex min-w-0 flex-1">
              <Canvas
                platform={platform}
                onPictureDrop={(file, at) => {
                  const path = window.drashti.files.pathFor(file);
                  if (path) pictureFromComputer(path, at);
                  else tell('Drop a picture file from this computer.');
                }}
              />
              {preparingSource && (
                <div
                  role="status"
                  // A chip in the corner (Session 58, PD-3): at most two lines at 1024 × 645, never a bar across the
                  // slide's top.
                  className="pointer-events-none absolute left-3 top-3 z-10 max-w-sm rounded-sm bg-panel px-2 py-1 text-sm text-muted shadow-overlay"
                >
                  <Words31>Preparing…</Words31> <span>Reading continues when {READ_WHEN}.</span>
                </div>
              )}
              {finding && (
                <FindPanel
                  onClose={() => {
                    useEditor.setState({ finding: false });
                  }}
                />
              )}
              {notesFolded && notes.length > 0 && (
                // Folded (a short window), the source notes are behind this button at the slide's top left, in the
                // warning's colours, and open over the slide. A small square, its name in its tooltip, so it covers
                // as little of the slide as it can (a22-review-ribbonfold S4).
                <IconButton
                  ref={notesButton}
                  variant="warning"
                  size="sm"
                  icon={AlertTriangle}
                  label={`Source notes (${String(notes.length)})`}
                  tooltipSide="bottom"
                  className="absolute top-2 left-2 z-10 shadow-overlay"
                  aria-expanded={notesShown}
                  aria-controls={notesShown ? notesId : undefined}
                  onClick={() => {
                    setNotesOver(!notesShown);
                  }}
                />
              )}
              {notesShown && notes.length > 0 && (
                <div
                  ref={notesBox}
                  id={notesId}
                  data-reveal31={showQuiet() ? '' : undefined}
                  className="absolute inset-x-2 top-11 z-20 max-h-[calc(100%-3.25rem)] overflow-y-auto rounded-md shadow-overlay"
                >
                  <SourceIssues
                    issues={sourceIssues}
                    blocked={pdf.busy}
                    onLink={sourceLink}
                    className="m-0 pr-10"
                    over
                  />
                  <IconButton
                    icon={X}
                    size="sm"
                    label="Close the source notes"
                    className="absolute top-1 right-1"
                    onClick={() => {
                      setNotesOver(false);
                      notesButton.current?.focus();
                    }}
                  />
                </div>
              )}
              {inspectorFolded && (
                // Folded (a narrow window), the Inspector is behind this button, at the slide's bottom left (the
                // zoom is at its bottom right, Find at its top right): a small square, its name in its tooltip (S4).
                <IconButton
                  ref={opener}
                  variant="secondary"
                  size="sm"
                  icon={SlidersHorizontal}
                  label="Inspector"
                  className="absolute bottom-2 left-2 z-10 shadow-overlay"
                  aria-expanded={over}
                  aria-controls={over ? overId : undefined}
                  onClick={() => {
                    setInspectorOver(!over);
                  }}
                />
              )}
            </div>
            {!fold.inspector ? (
              <Inspector {...(inspectorKept ? {} : { className: HIDE_WHEN_NARROW })} />
            ) : !inspectorFolded ? (
              <div className="grid shrink-0 grid-rows-[auto_minmax(0,1fr)]">
                <div className="flex justify-start border-b border-l border-line bg-panel px-2 py-1">
                  <Button
                    ref={foldInspector}
                    size="sm"
                    variant="ghost"
                    icon={PinOff}
                    onClick={() => {
                      keyboardTo.current = 'opener';
                      keepInspector(false);
                    }}
                  >
                    Fold the Inspector
                  </Button>
                </div>
                <Inspector />
              </div>
            ) : over ? (
              <div
                ref={overBox}
                id={overId}
                data-reveal31={showQuiet() ? '' : undefined}
                // Clear of the slide's bottom row of buttons, its own among them (M1): never over its button.
                className="absolute top-0 right-0 bottom-11 z-20 grid grid-rows-[auto_minmax(0,1fr)] shadow-overlay"
              >
                <div className="flex items-center justify-end gap-1 border-b border-l border-line bg-panel px-2 py-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={Pin}
                    onClick={() => {
                      keyboardTo.current = 'fold-inspector';
                      keepInspector(true);
                      setInspectorOver(false);
                    }}
                  >
                    Keep it open
                  </Button>
                  <IconButton
                    icon={X}
                    size="sm"
                    label="Close the Inspector"
                    onClick={() => {
                      setInspectorOver(false);
                      opener.current?.focus();
                    }}
                  />
                </div>
                <Inspector />
              </div>
            ) : null}
          </div>
          {strip && <SlideList doc={doc} current={slideId} horizontal />}
        </main>
      )}
      {picking && (
        <MediaPicker
          title={picking === 'sound' ? 'Give this slide a sound' : 'Put a picture or video on the slide'}
          sounds={picking === 'sound'}
          busy={pickingBusy}
          onClose={cancelPicking}
          onChoose={(m) => {
            if (picking === 'sound') {
              const s = useEditor.getState();
              const at = s.doc ? findSlide(s.doc, s.slideId) : undefined;
              if (s.doc && at)
                commit(changeSlide(s.doc, at.id, setSoundCue(at, { id: m.id, volume: 1, loop: false })));
              cancelPicking();
              return;
            }
            if (m.kind === 'audio') return;
            const media = { id: m.id, kind: m.kind };
            placeMedia(() => Promise.resolve(media));
          }}
        />
      )}
      <PdfDialogs work={pdf} />
      {outsideBusy && (
        <Dialog
          title="Finishing Undo or Redo"
          testId="pdf-history-pending"
          size="sm"
          onTop
          closeButton={false}
          onClose={() => undefined}
        >
          <p role="status" className="text-sm">
            Wait while the PDF change finishes.
          </p>
        </Dialog>
      )}
      {askDiscard && (
        <KeepChangesDialog
          name={<>the slides of “{name}”</>}
          lost={`You made ${plural(Math.max(1, steps), 'change')}.`}
          live={live ? savesLive(name) : undefined}
          note={live ? undefined : SAVES_LIBRARY}
          saving={saving}
          onKeepEditing={keepEditing}
          onSave={() => {
            useEditor.setState({ askDiscard: false });
            saveWhenReady();
          }}
          onThrowAway={closeSlideEditor}
        />
      )}
      {sourceConversion && (
        <Dialog
          title={
            sourceConversion.slideIds.length === 1
              ? SOURCE_CONVERSION_WARNING.title
              : 'Edit these animated slides'
          }
          onClose={cancelSourceConversion}
          closeButton={false}
          size="sm"
          describedBy={sourceWarningId}
          testId="source-conversion"
          footer={
            <>
              <Button data-autofocus onClick={cancelSourceConversion}>
                {SOURCE_CONVERSION_WARNING.cancel}
              </Button>
              <Button variant="primary" onClick={acceptSourceConversion}>
                {sourceConversion.slideIds.length === 1
                  ? SOURCE_CONVERSION_WARNING.accept
                  : 'Make these slides editable'}
              </Button>
            </>
          }
        >
          <div id={sourceWarningId} className="space-y-2 text-sm text-muted">
            <p>
              {sourceConversion.slideIds.length === 1
                ? 'Only this slide becomes Drashti’s own.'
                : `These ${sourceConversion.slideIds.length} slides become Drashti’s own.`}{' '}
            </p>
            {warningDecks.some((deck) => deck && !deck.motion) && (
              <p>Their original animations and clicks are replaced by editable content.</p>
            )}
            {warningDecks.some((deck) => deck?.motion?.approximate) && <p>{DECK_MOTION_APPROXIMATION}</p>}
            <p>The original file is never changed. Other slides keep their original playback.</p>
          </div>
        </Dialog>
      )}
      {conflict && (
        <ConfirmDialog
          title="Save over the other change?"
          confirmLabel="Save mine"
          confirmVariant="primary"
          cancelLabel="Keep editing"
          testId="conflict-confirm"
          onCancel={() => {
            useEditor.setState({ conflict: null });
          }}
          onConfirm={() => {
            saveWhenReady(true);
          }}
        >
          <p>{conflict}</p>
          <p>Saving yours replaces that change. Undo brings it back afterwards.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

/** Zoom in or out a step from where it is (the slide's fit as the canvas last measured it). */
function zoomBy(way: 'in' | 'out'): void {
  const s = useEditor.getState();
  const canvas = document.querySelector<HTMLElement>('[data-testid="editor-canvas"]');
  const fit = Number(canvas?.dataset['fit'] ?? '0.5') || 0.5;
  useEditor.setState({ zoom: way === 'in' ? zoomIn(s.zoom, fit) : zoomOut(s.zoom, fit) });
}

/** The slides, group by group: the one being edited is marked; click another to edit it, drag to move it. */
function SlideList({
  doc,
  current,
  horizontal = false,
}: {
  doc: EditDoc;
  current: string | null;
  horizontal?: boolean;
}) {
  const numbers = new Map(slidesOf(doc).map((s, i) => [s.id, i + 1]));
  const preparing = useEditor((s) => s.preparingSource);
  const [dragging, setDragging] = useState<string | null>(null);
  // Slides with words past a box (Sessions 31–36, SLD-1), marked on their thumbnails.
  const [overset, setOverset] = useState<ReadonlySet<string>>(new Set());
  const [dropAt, setDropAt] = useState<{ groupId: string; index: number } | null>(null);
  const drop = () => {
    const s = useEditor.getState();
    const moving = dragging && s.doc ? findSlide(s.doc, dragging) : undefined;
    if (moving && dropAt && s.doc) {
      const from = placeOf(s.doc, moving.id);
      const group = s.doc.groups.find((g) => g.id === dropAt.groupId);
      // Later in the same group: the slide itself no longer counts before the place.
      const index =
        from && group && s.doc.groups[from.group]?.id === group.id && from.index < dropAt.index
          ? dropAt.index - 1
          : dropAt.index;
      commit(placeSlide(s.doc, moving, dropAt.groupId, index));
    }
    setDragging(null);
    setDropAt(null);
  };
  return (
    <nav
      aria-label="Slides"
      className={
        horizontal
          ? 'h-40 w-full shrink-0 border-t border-line bg-panel'
          : 'flex w-44 shrink-0 flex-col border-r border-line bg-panel xl:w-52'
      }
      data-testid="editor-slides"
      data-direction={horizontal ? 'across' : 'down'}
      // The one drop line stands upright between slides laid across (ui/drop-line.css).
      data-drop-across={horizontal ? '' : undefined}
      onDragLeave={(e) => {
        // Out of the list (over the canvas, say): its drop place goes until the drag comes back (audit middle E4).
        const into = e.relatedTarget;
        if (dragging && !(into instanceof Node && e.currentTarget.contains(into))) setDropAt(null);
      }}
    >
      <div
        className={
          horizontal ? 'flex h-full gap-4 overflow-x-auto p-2' : 'min-h-0 flex-1 overflow-y-auto p-2'
        }
      >
        {doc.groups.map((g) => (
          <section
            key={g.id}
            className={horizontal ? 'shrink-0' : 'mb-3'}
            aria-label={g.name || 'Slides without a group name'}
            data-testid="editor-group"
            data-group={g.name}
            {...dragsOver((e) => {
              if (!dragging) return;
              e.preventDefault();
              // Over the group but no slide: at its end.
              if (e.target === e.currentTarget) setDropAt({ groupId: g.id, index: g.slides.length });
            })}
            onDrop={(e) => {
              e.preventDefault();
              drop();
            }}
          >
            <h3 className="mb-1 flex items-center gap-2 text-xs font-bold text-fg">
              <span
                aria-hidden="true"
                className="h-3 w-3 shrink-0 rounded-sm border border-line-strong"
                style={{ background: g.color ?? 'transparent' }}
              />
              <Truncate text={g.name || 'No name'} />
            </h3>
            <ol className={cx(horizontal ? 'flex gap-2' : 'space-y-2', '[--drop-gap:0.5rem]')}>
              {g.slides.map((s, index) => {
                const n = numbers.get(s.id) ?? 0;
                const label = `Slide ${n}${s.label ? `: ${s.label}` : ''}${s.enabled ? '' : ' (hidden in the show)'}${overset.has(s.id) ? ', words run past a box' : ''}${preparing.has(s.id) ? `, preparing when ${READ_WHEN}` : ''}`;
                const here = s.id === current;
                // Where a dragged slide lands: the one drop line, as the operator's (audit middle E3, J5).
                const marker =
                  dropAt?.groupId !== g.id
                    ? undefined
                    : dropAt.index === index
                      ? 'before'
                      : dropAt.index === g.slides.length && index === g.slides.length - 1
                        ? 'after'
                        : undefined;
                return (
                  <li
                    key={s.id}
                    data-editor-slide=""
                    // The one being edited: its rail (editor-looks.css, audit middle E5).
                    data-current={here ? '' : undefined}
                    data-across={horizontal ? '' : undefined}
                    data-drop={marker}
                    className={cx('rounded-md', horizontal && 'w-36 shrink-0')}
                    {...dragsOver((e) => {
                      if (!dragging) return;
                      e.preventDefault();
                      const r = e.currentTarget.getBoundingClientRect();
                      setDropAt({
                        groupId: g.id,
                        index: (
                          horizontal ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2
                        )
                          ? index + 1
                          : index,
                      });
                    })}
                  >
                    <button
                      type="button"
                      draggable
                      data-testid="editor-slide-thumb"
                      data-slide-id={s.id}
                      data-source-preparing={preparing.has(s.id) || undefined}
                      aria-current={here ? 'true' : undefined}
                      aria-label={label}
                      title={label}
                      onDragStart={(e) => {
                        finishTextEditing();
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', s.id);
                        setDragging(s.id);
                      }}
                      onDragEnd={() => {
                        setDragging(null);
                        setDropAt(null);
                      }}
                      onClick={() => {
                        finishTextEditing();
                        showSlide(s.id);
                      }}
                      className={cx(
                        // The black stops at the edge: under it, a light colour's thin line was a black frame on every slide.
                        'w-full overflow-hidden rounded-md border-2 bg-black bg-clip-padding text-left',
                        // Chosen in the look's second colour; the accent is the focus ring's alone (audit middle M7).
                        here
                          ? 'border-[var(--console-chosen-edge,var(--color-second))]'
                          : 'border-line hover:border-field',
                        !s.enabled && 'opacity-50',
                        dragging === s.id && 'opacity-40',
                      )}
                    >
                      <span
                        className="pointer-events-none relative block aspect-video w-full bg-black"
                        data-a11y-picture
                      >
                        <PlacedInParent
                          fractional
                          content={renderSlide(doc, s)}
                          mode="fit"
                          className="absolute inset-0"
                        >
                          <OversetWatch
                            onChange={(over) => {
                              setOverset((was) => {
                                if (was.has(s.id) === over) return was;
                                const next = new Set(was);
                                if (over) next.add(s.id);
                                else next.delete(s.id);
                                return next;
                              });
                            }}
                          >
                            <SlideView slide={renderSlide(doc, s)} media="still" />
                          </OversetWatch>
                        </PlacedInParent>
                        {overset.has(s.id) && <OversetMark />}
                      </span>
                      <span
                        data-slide-caption
                        className="flex h-6 items-center gap-1 bg-panel-2 px-1.5 text-2xs text-muted"
                      >
                        <span className="font-bold tabular-nums">{n}</span>
                        {/* Hidden in the show: said by a mark, not by its faded picture alone (audit middle E5). */}
                        {!s.enabled && (
                          <EyeOff
                            size={12}
                            aria-hidden="true"
                            className="shrink-0"
                            data-testid="slide-hidden-mark"
                          />
                        )}
                        {s.label && <Truncate text={s.label} className="min-w-0 flex-1" />}
                        {s.autoAdvanceMs !== null && (
                          <span className="ml-auto">{s.autoAdvanceMs / 1000} s</span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            {/* A group with no slides: the drop line where its first will go. */}
            {dropAt?.groupId === g.id && g.slides.length === 0 && (
              <div aria-hidden="true" data-drop="before" className="mt-2 [--drop-gap:0px]" />
            )}
          </section>
        ))}
      </div>
    </nav>
  );
}

/** A remembered choice that is yes or no. */
function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

/** The editor's group tabs in its top. */
function tabsIn(top: HTMLElement | null): HTMLElement | null {
  return top?.querySelector<HTMLElement>('[role="tablist"]') ?? null;
}

/** A field in `box` with the keyboard lets go of it, so what was typed is kept before the box closes. */
function letGo(box: HTMLElement | null): void {
  const at = document.activeElement;
  if (box && at instanceof HTMLElement && box.contains(at)) at.blur();
}

/** The height from `box`'s top to the window's bottom, as a max-height. */
function roomBelow(box: HTMLElement): string {
  return `${String(Math.max(0, innerHeight - box.getBoundingClientRect().top))}px`;
}
