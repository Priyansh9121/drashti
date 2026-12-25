import { slideCanvas } from '../../../shared/pdf/document-page';
import { DECK_MOTION_APPROXIMATION } from '../../../shared/decks/deck-edit-motion';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { keyText, SHOW_F_KEYS } from '../../../shared/controls/keymap';
import { editorKeys } from '../../../shared/controls/window-keys';
import { isTyping, shortcutKey } from '../operator/keys/useKeymap';
import { loadMedia } from '../library/list/library-store';
import { Button, IconButton } from '../ui/buttons/Button';
import { usePersistentState } from '../ui/panels/persist';
import { cx } from '../ui/drawing/cx';
import { ConfirmDialog, Dialog, useFocusTrap } from '../ui/dialogs/Dialog';
import { KeepChangesDialog, SAVES_LIBRARY, savesLive } from '../ui/dialogs/KeepChanges';
import { plural } from '../ui/drawing/text';
import { useEngine } from '../engine/engine-store';
import { showQuiet } from '../engine/show-quiet';
import { TabPanel } from '../ui/panels/Tabs';
import { AlertTriangle, Pin, PinOff, SlidersHorizontal, X } from '../ui/drawing/icons';
import { Notice } from '../ui/dialogs/Notice';
import { Loading } from '../ui/panels/States';
import { WaitWords } from '../ui/numbers/Waiting';
import { Canvas } from './canvas/Canvas';
import {
  foldNow,
  HIDE_WHEN_NARROW,
  HIDE_WHEN_SHORT,
  tabDropsRibbon,
  useEditorFold,
} from './canvas/editor-fold';
import {
  acceptSourceConversion,
  cancelSourceConversion,
  closeSlideEditor,
  commit,
  keepEditing,
  requestClose,
  revokeSourceContent,
  select,
  showSlide,
  tell,
  useEditor,
} from './editor-store';
import { FindPanel } from './tools/FindPanel';
import { Inspector } from './canvas/Inspector';
import { MediaPicker, naturalSize } from './tools/MediaPicker';
import type { Point } from './canvas/geometry';
import { addElement, changeSlide, findSlide, newMedia, setBackdrop, setSoundCue, slideWord } from './ops';
import { ArrangeGroup, DesignGroup, InsertGroup, MotionGroup, SlidesGroup } from './tools/Ribbon';
import { type Saving, saveSlides } from './save-slides';
import { finishTextEditing, pauseTyping, redoAny, undoAny } from './words/TextBoxEditor';
import { EditorTop } from './EditorTop';
import { QuickTools } from './QuickTools';
import { READ_WHEN, SlideList } from './SlideList';
import { editorHasChanges } from './window/editor-events';
import { WordsGroup } from './tools/WordsGroup';
import { TranslationDialog } from './words/TranslationDialog';
import { useMode } from '../operator/top-bar/mode-store';
import { zoomIn, zoomOut } from './canvas/zoom';
import { SOURCE_CONVERSION_WARNING } from './source/source-conversion';
import { PdfDialogs, PdfRow } from './pdf/PdfWork';
import { usePdfWork } from './use-pdf-work';
import { SourceIssues, sourceNotes } from './source/SourceIssues';

/*
 * The slide editor (PLAN.md 5.2, Session 7), since Session 55 (Part 17a) in a window of its own, as a presentation
 * program is laid out but in Drashti's own words and look: its groups along the top (Words, Insert, Arrange, Design,
 * Motion, Slides), each a row of tools; the slides on the left, the slide being edited in the middle (zoomed to fit,
 * or in and out), what is selected (or the slide's own settings) on the right. Undo and Redo take back every change,
 * typing too, by their buttons and keys. Saving is one change for the operator window's Undo; Cancel (or Esc) asks
 * first when there are changes, and so does closing the window.
 */

export function SlideEditor({ platform }: { platform: string }) {
  const open = useEditor((s) => s.open);
  if (!open) return <Loading label="Opening the slides…" className="h-screen" />;
  return <Editor key={open.presentationId} platform={platform} name={open.name} />;
}

function Editor({ platform, name }: { platform: string; name: string }) {
  const translationReadOnly = useMode((state) => state.mode !== 'pro');
  const [translating, setTranslating] = useState(false);
  // The one row of tools used most (QuickTools.tsx), or every tool and the settings beside the slide: remembered.
  const [more, setMore] = usePersistentState('editor.more', false, isBoolean);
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
  const nothingChosen = useEditor((s) => s.selection.length === 0);
  const pdfTool = useEditor((s) => s.pdfTool !== null);
  const finding = useEditor((s) => s.finding);
  // A small window (a22-ribbonfold): the ribbon folds when it is short, a group's tab dropping it over the slide; the
  // Inspector folds when it is narrow, its button opening it over the slide. Either kept open by choice, for this
  // window while Drashti runs.
  const fold = useEditorFold();
  const [ribbonKept, keepRibbon] = usePersistentState('editor.ribbonKept', false, isBoolean, 'run');
  const [inspectorKept, keepInspector] = usePersistentState('editor.inspectorKept', false, isBoolean, 'run');
  const [ribbonDropped, setRibbonDropped] = useState(false);
  const [inspectorOver, setInspectorOver] = useState(false);
  // What is said about an imported file's own limits: behind a button over the slide, never a bar over it (alpha.31).
  const [notesShown, setNotesShown] = useState(false);
  const ribbonFolded = more && fold.ribbon && !ribbonKept;
  const inspectorFolded = more && fold.inspector && !inspectorKept;
  const dropped = ribbonFolded && ribbonDropped;
  const over = inspectorFolded && inspectorOver;
  // Nothing comes back open by itself: what was open when its fold ended is closed (a22-review-ribbonfold nit).
  const [foldSeen, setFoldSeen] = useState(fold);
  if (foldSeen !== fold) {
    setFoldSeen(fold);
    if (!fold.ribbon) setRibbonDropped(false);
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
        setNotesShown(false);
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
      setNotesShown(false);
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
  // (the top can gain a row while it is down: a notice; a22-review-ribbonfold S3) and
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
  const unreadable = useEditor((s) => s.unreadable);
  const sourceIssues = useEditor((s) => s.sourceIssues);
  const preparingSource = useEditor((s) => s.slideId !== null && s.preparingSource.has(s.slideId));
  const note = useEditor((s) => s.note);
  const [picking, setPicking] = useState<'picture' | 'sound' | null>(null);
  const pickingBusy = useEditor((s) => s.bringing);
  const pendingPick = useRef<{ id: number; busy: boolean; save: Saving | null }>({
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
    useEditor.setState({ bringing: false });
    setPicking(null);
  }, []);
  const saveWhenReady = useCallback(
    (how: Saving = {}) => {
      const s = useEditor.getState();
      const { busy } = pendingPick.current;
      if (atWork() || s.sourceConversion || s.pdfDrawing) return;
      if (how.stay && !busy && !editorHasChanges(s)) return;
      const typeOn = pauseTyping();
      if (busy) pendingPick.current.save = how;
      else void saveSlides(how);
      if (how.stay) typeOn?.();
    },
    [atWork],
  );
  const placeMedia = (
    load: (
      presentationId: string,
    ) => Promise<{ id: string; kind: 'image' | 'video' } | { message: string } | null>,
    place?: Point | 'behind',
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
    useEditor.setState({ bringing: true });
    let failed = false as boolean;
    const fail = (words: string) => {
      failed = true;
      tell(words);
    };
    const current = () => alive.current && pendingPick.current.id === request;
    void (async () => {
      try {
        const media = await load(target.presentationId);
        if (!media || !current()) return;
        if ('message' in media) {
          fail(media.message);
          return;
        }
        const size = await naturalSize(media);
        if (!current()) return;
        const now = useEditor.getState();
        const slide = now.doc ? findSlide(now.doc, target.slideId) : undefined;
        if (now.doc?.presentationId !== target.presentationId || !slide) return;
        if (place === 'behind') {
          if (media.kind === 'video') {
            fail('Only a picture goes behind the words here. For a video, press Picture or video.');
            return;
          }
          commit(setBackdrop(now.doc, slide, { kind: 'picture', mediaId: media.id, fit: 'fill' }));
        } else {
          const element = newMedia({ ...media, ...(size ?? {}) }, slideCanvas(slide, now.doc), place);
          commit(
            addElement(now.doc, slide.id, element),
            now.slideId === slide.id ? { select: [element.id] } : {},
          );
        }
      } catch {
        if (current()) fail('Drashti couldn’t add the picture or video. Choose it again.');
      } finally {
        if (current()) {
          const { save } = pendingPick.current;
          cancelPicking();
          // Pressed while it came in. Where it did not, the window stays open to say why.
          if (save) void saveSlides(failed ? { ...save, stay: true } : save);
        }
      }
    })();
  };
  const pictureFromComputer = (path: string | null, place?: Point | 'behind') => {
    if (atWork() || picking !== null) return;
    placeMedia(async (presentationId) => {
      const result = await window.drashti.slideEditor.addPicture(presentationId, path);
      if (!result.ok) return { message: result.message };
      return result.mediaId ? { id: result.mediaId, kind: result.kind ?? 'image' } : null;
    }, place);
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
        saveWhenReady({ stay: key === 's' });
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

  // A source page can be linked where it is a picture of a deck's or an old file's page (Link the page it came from…).
  const sourceLink =
    shownPage &&
    (!shownPage.documentPage ||
      shownPage.documentPage.ext === 'ppt' ||
      shownPage.documentPage.ext === 'key') &&
    shownPage.elements.some((element) => element.kind === 'image')
      ? pdf.openSourceLink
      : undefined;
  const notes = sourceNotes(sourceIssues);
  const blocked = loading || saving || outsideBusy || pickingBusy || pdfDrawing || sourceConversion !== null;
  const pictures = {
    busy: pickingBusy,
    fromComputer: () => pictureFromComputer(null),
    fromLibrary: () => setPicking('picture'),
    behind: () => pictureFromComputer(null, 'behind'),
  };
  return (
    <div
      ref={root}
      tabIndex={-1}
      aria-labelledby={titleId}
      data-testid="slide-editor"
      className="flex h-screen flex-col bg-ink text-fg focus:outline-none"
    >
      <EditorTop
        ref={header}
        titleId={titleId}
        name={name}
        more={more}
        onMore={setMore}
        pdf={pdf}
        shown={shown}
        blocked={blocked || !doc || pdf.pending !== null}
        onSave={saveWhenReady}
        {...(ribbonFolded ? { dropped } : {})}
        onGroup={() => {
          // Folded, a group's tab drops its ribbon over the slide.
          if (tabDropsRibbon(ribbonKept, ribbonFolded, foldNow())) setRibbonDropped(true);
        }}
      />
      {translating && (
        <TranslationDialog
          readOnly={translationReadOnly}
          onClose={() => {
            // The text made larger while it was open: its button is folded away, under its tab.
            if (ribbonFolded && !dropped) keyboardTo.current = 'tab';
            setTranslating(false);
          }}
        />
      )}
      {!more && doc && (
        <div
          data-testid="editor-quick"
          className="@container/editor-tools flex min-h-15 shrink-0 items-center overflow-x-auto border-b border-line bg-panel-2 px-3 py-1"
        >
          {pdf.page && (nothingChosen || pdfTool) ? (
            <PdfRow work={pdf} blocked={blocked} all={false} />
          ) : (
            <QuickTools
              pictures={pictures}
              savePdf={blocked || pdf.busy ? null : () => void pdf.saveCopy()}
            />
          )}
        </div>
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
        hidden={!more || (ribbonFolded && !dropped)}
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
          {more && (
            <TabPanel
              group="editor"
              id={pdf.shownGroup}
              className={
                ribbonFolded
                  ? 'flex shrink-0 items-center overflow-x-auto px-3 py-1'
                  : 'flex shrink-0 items-center overflow-x-auto border-b border-line bg-panel-2 px-3 py-1'
              }
            >
              {/* First in its row, in view however far the row scrolls sideways: Keep the tools open where it is dropped,
                Fold the tools where it is kept open in a short window. */}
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
                  Keep the tools open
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
                    Fold the tools
                  </Button>
                )
              )}
              <div
                data-testid="editor-ribbon"
                data-group={pdf.shownGroup}
                className="flex min-w-0 items-start"
              >
                {pdf.shownGroup === 'words' && (
                  <WordsGroup
                    findKbd={shown('find')}
                    outdentKbd={shown('outdent')}
                    indentKbd={shown('indent')}
                    onFind={() => {
                      useEditor.setState({ finding: true });
                    }}
                    translate={translationReadOnly ? 'Translation status…' : 'Translate…'}
                    onTranslate={() => {
                      finishTextEditing();
                      setTranslating(true);
                    }}
                  />
                )}
                {pdf.shownGroup === 'insert' && (
                  <InsertGroup pictures={pictures} onSound={() => setPicking('sound')} />
                )}
                {pdf.shownGroup === 'arrange' && <ArrangeGroup />}
                {pdf.shownGroup === 'design' && <DesignGroup key={slideId} />}
                {pdf.shownGroup === 'motion' && <MotionGroup key={slideId} />}
                {pdf.shownGroup === 'slides' && <SlidesGroup />}
                {pdf.rowShown && <PdfRow work={pdf} blocked={blocked} />}
              </div>
            </TabPanel>
          )}
        </div>
      </div>
      {doc?.master?.id === slideId && (
        <div
          className="flex shrink-0 items-center justify-between gap-3 border-b border-second/30 bg-second/10 px-3 py-1"
          data-testid="editor-master-banner"
        >
          <p className="text-sm text-fg">This is behind every slide: what you put here shows on them all.</p>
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
            Back to the slides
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
          {unreadable === 1 ? 'One thing' : `${unreadable} things`} on these slides could not be read, and so
          not shown here. Nothing of it is lost: it stays in the presentation as it was.
        </Notice>
      )}
      {loading || !doc ? (
        <Loading label="Opening the slides…" className="flex-1" />
      ) : (
        <main className="flex min-h-0 flex-1 flex-col" aria-label="The slides">
          <div className="relative flex min-h-0 flex-1">
            {!strip && <SlideList platform={platform} />}
            <div className="relative flex min-w-0 flex-1">
              <Canvas
                platform={platform}
                doing={
                  pdf.pending === 'save-copy' && !pdf.rowShown
                    ? 'Saving the PDF…'
                    : pickingBusy && picking === null
                      ? 'Bringing it in…'
                      : null
                }
                onPictureDrop={(file, at) => {
                  const path = window.drashti.files.pathFor(file);
                  if (path) pictureFromComputer(path, at);
                  else tell('Drop a picture or video file from this computer.');
                }}
              />
              {preparingSource && (
                <div
                  role="status"
                  // A chip in the corner (Session 58, PD-3): at most two lines at 1024 × 645, never a bar across the
                  // slide's top.
                  className={cx(
                    'pointer-events-none absolute top-3 z-10 max-w-sm rounded-sm bg-panel px-2 py-1 text-sm text-muted shadow-overlay',
                    notes.length > 0 ? 'left-12' : 'left-3',
                  )}
                >
                  <WaitWords>Preparing…</WaitWords> <span>Reading continues when {READ_WHEN}.</span>
                </div>
              )}
              {finding && (
                <FindPanel
                  onClose={() => {
                    useEditor.setState({ finding: false });
                  }}
                />
              )}
              {notes.length > 0 && (
                // What is said about the file is behind this button at the slide's top left, and opens over the slide. A
                // small square, its name in its tooltip, so it covers as little of the slide as it can
                // (a22-review-ribbonfold S4).
                <IconButton
                  ref={notesButton}
                  variant="warning"
                  size="sm"
                  icon={AlertTriangle}
                  label="About this file"
                  tooltipSide="bottom"
                  className="absolute top-2 left-2 z-10 shadow-overlay"
                  aria-expanded={notesShown}
                  aria-controls={notesShown ? notesId : undefined}
                  onClick={() => {
                    setNotesShown(!notesShown);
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
                    label="Close About this file"
                    className="absolute top-1 right-1"
                    onClick={() => {
                      setNotesShown(false);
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
                  label="Settings of what is chosen"
                  className="absolute bottom-2 left-2 z-10 shadow-overlay"
                  aria-expanded={over}
                  aria-controls={over ? overId : undefined}
                  onClick={() => {
                    setInspectorOver(!over);
                  }}
                />
              )}
            </div>
            {!more ? null : !fold.inspector ? (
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
                    Fold the settings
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
                    label="Close the settings"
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
          {strip && <SlideList platform={platform} horizontal />}
        </main>
      )}
      {picking && (
        <MediaPicker
          title={
            picking === 'sound'
              ? 'Give this slide a sound'
              : `Put a picture or video on the ${slideWord(doc)}`
          }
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
          name={
            <>
              the {slideWord(doc)}s of “{name}”
            </>
          }
          lost={
            (steps > 0 || !pickingBusy ? `You made ${plural(Math.max(1, steps), 'change')}. ` : '') +
            (pickingBusy ? 'A picture or video is still coming in.' : '')
          }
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
            saveWhenReady({ force: true, stay: conflict.stay });
          }}
        >
          <p>{conflict.words}</p>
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
