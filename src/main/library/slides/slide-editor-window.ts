import { BrowserWindow, type IpcMainInvokeEvent, type Rectangle, type WebContents } from 'electron';
import { stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { type EventChannel, type EventContract, IPC } from '../../../shared/bridge/ipc';
import { unreadPictureWords } from '../../../shared/video-and-sound/media';
import { idSchema } from '../../../shared/slides/model-schema';
import type { SlidePictureResult } from '../../../shared/slides/slide-picture';
import {
  type CopiedElements,
  copiedElementsSchema,
  type EditSlidesOpen,
  SLIDE_EDITOR_TITLE,
} from '../../../shared/decks/slide-edit';
import { SHOW_F_KEYS } from '../../../shared/controls/keymap';
import { isShownMenuKey } from '../../menu/shown-keys';
import type { RendererWatchdog } from '../../app/selftest/watchdog';
import { handle } from '../../ipc/handle';
import { extOf, mediaKindOf } from '../../import/files/scan';
import { windowIcon } from '../../windows/app-icon';
import { QuitQuestion } from '../../windows/quit-question';
import { loadPage } from '../../windows/renderer';
import { pageAlive, sendToPage, stillOpen } from '../../windows/send';
import { secureWebPreferences } from '../../windows/web-preferences';

/*
 * The slide editor's window (Session 55, Part 17a). Until then Edit slides covered the operator window, and while it
 * was open the operator window let go of every key of the show (no Next, no Back, no Clear, no Black-out) until the
 * slides were saved or thrown away: a typo mended in the next verse held the show. In a window of its own the show
 * goes on in the operator window, one click away, while the edits wait.
 *
 * Edit slides (and Edit slides… in a menu) opens it on a presentation, at a slide, or brings it forward and tells it
 * which: its page asks first when it has changes to another presentation not saved. It opens as large as the work area
 * of the controls' display allows, up to 1600 × 1000 (CI's work area is 1024 wide), in the appearance's own colours,
 * never full screen and never kept on top. Its page reads and saves slides through the library's channels (main lets
 * the operator window and this page save them); a save there comes back to the operator window as one change for its
 * Undo.
 *
 * Keys: the page has its own (⌘Z and ⌘⇧Z undo and redo its changes, ⌘S saves, zoom, find); ⌘W closes it on a Mac, and
 * the keys the application menu shows for the operator window (⌘1, ⌘2) stop here. Closing it while its page says it
 * has changes not saved, the window stays and its page asks first (then closes it); as Drashti quits, it closes without
 * asking. Since Session 56 it is Simple Mode's too (the owner: "Edit slides (Pro's slide editor)"), opened from a row
 * on a presentation its playlists hold (main/modes/simple-mode.ts bounds it), and it stays open as the mode changes.
 */

/** The window's size and place: as large as the work area allows, up to 1600 × 1000, in its middle. */
export function slideEditorBounds(area: Rectangle): Rectangle {
  const width = Math.min(1600, area.width);
  const height = Math.min(1000, area.height);
  return {
    x: area.x + Math.round((area.width - width) / 2),
    y: area.y + Math.round((area.height - height) / 2),
    width,
    height,
  };
}

export interface SlideEditorDeps {
  /** The work area of the display the operator's controls are on. */
  workArea(): Rectangle;
  /** The appearance's window colour, to open on. */
  background(): string;
  /** One of Drashti's own windows: told of each change of appearance until it closes. */
  track(win: BrowserWindow): void;
  log(line: string): void;
  /** The actual editor closed, or its page went; a cancelled dirty-close question does not call this. */
  closed?(): void;
  /** A quit waited for its question about changes not saved, and it closed: that quit goes on. */
  quitAgain?(): void;
  /** Loads its page again when that went down, as every window of Drashti's. */
  watchdog?: Pick<RendererWatchdog, 'watch'>;
  /** Its page went down with changes not saved. */
  lost?(): void;
}

export class SlideEditorWindow {
  private win: BrowserWindow | null = null;
  /** Drashti is quitting: the page's question about changes not saved no longer holds the window open. */
  private goingAway = false;
  /** Its page has changes not saved (it says so as they come and go). */
  private dirty = false;
  /** Its page answered its question: close. */
  private mayClose = false;
  private readonly quitQuestion = new QuitQuestion(() => {
    this.deps.quitAgain?.();
  });

  constructor(private readonly deps: SlideEditorDeps) {}

  /** Open it on a presentation's slides, or bring it forward and tell it which. */
  open(what: EditSlidesOpen): void {
    const open = this.win;
    if (stillOpen(open)) {
      this.quitQuestion.over();
      if (open.isMinimized()) open.restore();
      open.focus();
      sendToPage(open, IPC.slideEditor.edit, what);
      return;
    }
    const bounds = slideEditorBounds(this.deps.workArea());
    const win = new BrowserWindow({
      show: false,
      ...bounds,
      // Never more than the desktop has (alpha.31): a small screen at 150 % is 464 high, its foot under the taskbar.
      minWidth: Math.min(900, bounds.width),
      minHeight: Math.min(560, bounds.height),
      title: SLIDE_EDITOR_TITLE,
      backgroundColor: this.deps.background(),
      fullscreenable: false,
      autoHideMenuBar: true,
      ...windowIcon(),
      webPreferences: secureWebPreferences(),
    });
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      // The menu's keys for the operator window's switches (⌘1, ⌘2) stop here; ⌘W closes the window on a Mac.
      if (isShownMenuKey(input, process.platform)) {
        event.preventDefault();
        return;
      }
      const mac = process.platform === 'darwin';
      if (
        mac &&
        input.meta &&
        !input.control &&
        !input.alt &&
        !input.shift &&
        input.key.toLowerCase() === 'w'
      ) {
        event.preventDefault();
        win.close();
      }
    });
    // With changes not saved, closing waits for its page's question (as Drashti quits, it closes all the same).
    win.on('close', (event) => {
      if (this.goingAway || this.mayClose || !this.dirty) return;
      event.preventDefault();
      this.quitQuestion.over();
      sendToPage(win, IPC.slideEditor.askClose, null);
    });
    this.win = win;
    this.quitQuestion.opened(win);
    this.deps.track(win);
    this.deps.log('The slide editor opens');
    win.once('ready-to-show', () => {
      win.show();
    });
    win.on('closed', () => {
      if (this.win !== win) return;
      this.win = null;
      this.dirty = false;
      this.mayClose = false;
      this.deps.log('The slide editor closed');
      this.deps.closed?.();
      this.quitQuestion.closed();
    });
    // Its page gone (alpha.31): the window stood there blank, and with changes not saved not even its X closed it, as that
    // waits for the page's answer. One that only hangs is left, as a tool window is (operator-tool-windows.ts).
    this.deps.watchdog?.watch(win.webContents, 'slide editor', { hangMs: null });
    win.webContents.on('render-process-gone', (_event, { reason }) => {
      if (this.win !== win || win.isDestroyed() || reason === 'clean-exit') return;
      if (this.dirty && !this.mayClose) this.deps.lost?.();
      this.dirty = false;
      this.mayClose = false;
      this.deps.closed?.();
    });
    void loadPage(win, 'slide-editor', {
      presentation: what.presentationId,
      ...(what.slideId ? { slide: what.slideId } : {}),
    });
  }

  /** True for the editor's own page. */
  isPage(contents: WebContents | null): boolean {
    return contents !== null && pageAlive(this.win) && contents.id === this.win.webContents.id;
  }

  /** Its window is open, with its page. */
  isOpen(): boolean {
    return pageAlive(this.win);
  }

  /** Its window, when it is open and has the keyboard (the application menu's Undo and Redo go to it then). */
  focused(): BrowserWindow | null {
    const win = this.win;
    return win && !win.isDestroyed() && win.isFocused() ? win : null;
  }

  /** Tell its page something, when it is open. */
  send<C extends EventChannel>(channel: C, payload: EventContract[C]): void {
    sendToPage(this.win, channel, payload);
  }

  /** Its page says whether it has changes not saved. */
  setDirty(dirty: boolean): void {
    this.dirty = dirty;
    // Changed, or the question answered with the window kept open.
    if (dirty) this.quitQuestion.over();
  }

  /** Its page answered its question (or saved): close it now. */
  closeAsked(): void {
    const win = this.win;
    if (!win || win.isDestroyed()) return;
    this.mayClose = true;
    win.close();
  }

  /** Its window, when it has changes not saved. */
  unsaved(): BrowserWindow | null {
    return this.dirty && pageAlive(this.win) ? this.win : null;
  }

  /** Drashti is asked to quit: whether its page asks about changes not saved first (windows/quit-question.ts). */
  asksBeforeQuit(): boolean {
    const win = this.win;
    return (
      this.dirty &&
      this.quitQuestion.asks(win, () => {
        sendToPage(win, IPC.slideEditor.askClose, null);
      })
    );
  }

  /** Drashti is quitting (the operator said so): closing no longer waits for the page's question. */
  quitting(): void {
    this.goingAway = true;
    this.quitQuestion.over();
  }

  /** The quit did not go ahead (bughunt S3-2): closing with changes not saved waits for its page's question again. */
  cancelQuitting(): void {
    this.goingAway = false;
  }

  /** Closed at once, without asking (quitting). */
  close(): void {
    const win = this.win;
    if (win && !win.isDestroyed()) win.destroy();
  }
}

/**
 * The editor's own channels: open it (the operator window), whether it has changes not saved, and close once its
 * question is answered (the editor's page).
 */
export function handleSlideEditor(o: {
  editor: SlideEditorWindow;
  fromOperator: (e: IpcMainInvokeEvent) => boolean;
  /** Whether a presentation is in the library (and so can be edited). */
  exists: (presentationId: string) => boolean;
  /** One of the show's F-keys, for the operator window to act on as if pressed there. */
  showKey: (key: string) => void;
  pictures: {
    allowed(presentationId: string): boolean;
    choose(event: IpcMainInvokeEvent): Promise<string | null>;
    importFile(path: string): Promise<SlidePictureResult>;
  };
}): void {
  handle(IPC.slideEditor.open, (e, presentationId, slideId) => {
    if (!o.fromOperator(e))
      return { ok: false as const, message: 'Only the operator window can open the slide editor.' };
    const id = idSchema.safeParse(presentationId);
    const slide = idSchema.nullable().safeParse(slideId ?? null);
    if (!id.success || !slide.success || !o.exists(id.data))
      return { ok: false as const, message: 'That presentation is no longer in the library.' };
    o.editor.open({ presentationId: id.data, slideId: slide.data });
    return { ok: true as const };
  });
  handle(IPC.slideEditor.dirty, (e, raw) => {
    if (o.editor.isPage(e.sender)) o.editor.setDirty(raw === true);
    return null;
  });
  handle(IPC.slideEditor.close, (e) => {
    if (o.editor.isPage(e.sender)) o.editor.closeAsked();
    return null;
  });
  // What the editor copied, kept while Drashti runs: it pastes into the next presentation's slides, in a window made
  // for them (as it did between presentations when the editor was in the operator window).
  let copied: CopiedElements | null = null;
  handle(IPC.slideEditor.copy, (e, raw) => {
    if (!o.editor.isPage(e.sender)) return null;
    const parsed = copiedElementsSchema.safeParse(raw);
    if (parsed.success) copied = parsed.data;
    return null;
  });
  handle(IPC.slideEditor.copied, (e) => (o.editor.isPage(e.sender) ? copied : null));
  handle(IPC.slideEditor.addPicture, async (e, rawId, rawPath) => {
    const id = idSchema.safeParse(rawId);
    const allowed = () => id.success && o.editor.isPage(e.sender) && o.pictures.allowed(id.data);
    const refused = {
      ok: false as const,
      message: 'Open a presentation you can edit, then add it again.',
    };
    if (!id.success || !allowed() || !o.exists(id.data)) return refused;
    if (rawPath !== null && typeof rawPath !== 'string')
      return { ok: false, message: 'Choose a picture or video from this computer.' };
    const file = rawPath ?? (await o.pictures.choose(e));
    if (!allowed()) return refused;
    if (file === null) return { ok: true, mediaId: null };
    if (file.length > 4096 || file.includes('\0') || !isAbsolute(file))
      return { ok: false, message: 'Choose a picture or video from this computer.' };
    const kind = mediaKindOf(file);
    if (kind !== 'image' && kind !== 'video')
      return {
        ok: false,
        message:
          unreadPictureWords(extOf(file)) ?? 'Choose a picture such as JPEG or PNG, or a video such as MP4.',
      };
    if (!(await stat(file).catch(() => null))?.isFile())
      return { ok: false, message: 'Drashti couldn’t open that file. Choose a picture or video file.' };
    if (!allowed() || !o.exists(id.data)) return refused;
    const result = await o.pictures.importFile(file);
    if (!allowed()) return refused;
    return result.ok && result.mediaId && kind === 'video' ? { ...result, kind } : result;
  });
  // The show's F-keys pressed in the editor (Clear all, Oops, the Wallpaper...): the operator window acts on them.
  handle(IPC.slideEditor.showKey, (e, key) => {
    if (o.editor.isPage(e.sender) && typeof key === 'string' && SHOW_F_KEYS.includes(key)) o.showKey(key);
    return null;
  });
}
