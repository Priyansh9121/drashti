import { BrowserWindow, type IpcMainInvokeEvent, type Rectangle, type WebContents } from 'electron';
import { z } from 'zod';
import type { CommandResult, EngineCommand } from '../../shared/engine/commands';
import type { EngineState } from '../../shared/engine/state';
import { IPC } from '../../shared/bridge/ipc';
import {
  type LowerThird,
  type StudioCloseReason,
  type StudioClosing,
  type StudioOpen,
  STUDIO_TITLE,
} from '../../shared/lower-thirds/lower-thirds';
import { STUDIO_CLOSED_SIMPLE, STUDIO_KEPT_SIMPLE } from '../../shared/lower-thirds/lower-third-words';
import { idSchema } from '../../shared/slides/model-schema';
import type { StudioLiveMessage } from '../../shared/lower-thirds/studio-live';
import { ownWindowKey } from '../access/access-list-window';
import { handle } from '../ipc/handle';
import type { RendererWatchdog } from '../app/selftest/watchdog';
import { windowIcon } from '../windows/app-icon';
import { QuitQuestion } from '../windows/quit-question';
import { loadPage } from '../windows/renderer';
import { pageAlive, sendToPage, stillOpen } from '../windows/send';
import { secureWebPreferences } from '../windows/web-preferences';

/*
 * The Lower Thirds studio's window (Session 55, Part 16): a normal window of its own, opened from the Lower Thirds
 * panel (its Studio button, New… and Edit), brought forward when it is open and told which lower third to open. It
 * opens as large as 1280 × 800 on the controls' display (as large as the work area where that is smaller: CI's is
 * 1024 wide), in the appearance's own colours, and never takes over (never full screen, never kept on top). Its page
 * makes and changes lower thirds, and shows and hides them, through the lower thirds' own channels: never the
 * engine's commands, which only the operator window sends.
 *
 * Keys, as the Access List's window has them (access-list-window.ts): ⌘Z and ⌘⇧Z undo and redo the typing here,
 * ⌘1 and ⌘2 stop here, and ⌘W closes it on a Mac. Closing it while its page says it has changes not saved, the
 * window stays and its page asks first (then closes it); as Drashti quits it closes without asking. As the practice
 * show begins, and as the operator window or the menu switches to Simple Mode, it closes too (its Show and Hide work
 * the hall), its page asking first with changes not saved (review 10: before, they went without a word); kept open,
 * the practice show stops or Pro Mode stays. Simple Mode the access puts this computer in closes it without asking.
 */

/** The window's size and place: up to 1280 × 800, in the middle of the work area it opens in. */
export function studioBounds(area: Rectangle): Rectangle {
  const width = Math.min(1280, area.width);
  const height = Math.min(800, area.height);
  return {
    x: area.x + Math.round((area.width - width) / 2),
    y: area.y + Math.round((area.height - height) / 2),
    width,
    height,
  };
}

export interface StudioDeps {
  /** The work area of the display the operator's controls are on. */
  workArea(): Rectangle;
  /** The appearance's window colour, to open on. */
  background(): string;
  /** One of Drashti's own windows: told of each change of appearance until it closes. */
  track(win: BrowserWindow): void;
  /** Its window closed, or its page went (alpha.22: Live's stills stop with it). */
  closed?(): void;
  /** Its window minimized (true) or back (false): Live's stills pause meanwhile (alpha.22). */
  minimized?(on: boolean): void;
  /** A quit waited for its question about changes not saved, and it closed: that quit goes on. */
  quitAgain?(): void;
  /** Loads its page again when that went down, as every window of Drashti's. */
  watchdog?: Pick<RendererWatchdog, 'watch'>;
  /** Its page went down with changes not saved; `closes`: as it asked about them, so its window closes. */
  lost?(closes: boolean): void;
  log(line: string): void;
}

export class LowerThirdsStudio {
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
  /** Its page asked, for the practice show or Simple Mode: answered as it closes, or is kept open. */
  private asked: { answer: Promise<StudioClosing>; settle: (how: StudioClosing) => void } | null = null;

  constructor(private readonly deps: StudioDeps) {}

  /** Open it on a lower third (or a new one, or as it was), or bring it forward and tell it which. */
  open(what: StudioOpen): void {
    const open = this.win;
    if (stillOpen(open)) {
      this.quitQuestion.over();
      if (open.isMinimized()) open.restore();
      open.focus();
      if (what) sendToPage(open, IPC.lowerThirds.edit, what);
      return;
    }
    const bounds = studioBounds(this.deps.workArea());
    const win = new BrowserWindow({
      show: false,
      ...bounds,
      // Never more than the desktop has (alpha.31), as the slide editor's: Save is at its foot.
      minWidth: Math.min(900, bounds.width),
      minHeight: Math.min(560, bounds.height),
      title: STUDIO_TITLE,
      backgroundColor: this.deps.background(),
      fullscreenable: false,
      autoHideMenuBar: true,
      ...windowIcon(),
      webPreferences: secureWebPreferences(),
    });
    win.webContents.on('before-input-event', (event, input) => {
      const own = ownWindowKey(input, process.platform);
      // Undo and Redo go on to its page and the menu, which asks the window with the keyboard (ui/panels/edit-undo.ts).
      if (own === null || own === 'undo' || own === 'redo') return;
      event.preventDefault();
      if (own === 'close') win.close();
    });
    // With changes not saved, closing waits for its page's question (as Drashti quits, it closes all the same).
    win.on('close', (event) => {
      if (this.goingAway || this.mayClose || !this.dirty) return;
      event.preventDefault();
      this.quitQuestion.over();
      sendToPage(win, IPC.lowerThirds.askClose, null);
    });
    this.win = win;
    this.quitQuestion.opened(win);
    this.deps.track(win);
    this.deps.log('The Lower Thirds studio opens');
    win.once('ready-to-show', () => {
      win.show();
    });
    win.on('closed', () => {
      if (this.win !== win) return;
      this.win = null;
      this.dirty = false;
      this.mayClose = false;
      this.asked?.settle('closed');
      this.deps.closed?.();
      this.deps.log('The Lower Thirds studio closed');
      this.quitQuestion.closed();
    });
    // Its page gone (a crash): Live's stills stop until a new page asks again. Gone while it asked for the practice
    // show or Simple Mode, nothing is left to save: it closes.
    // Loaded again by the watchdog (alpha.31), else: it stood there blank, and with changes not saved not even its X
    // closed it, as that waits for the page's answer. One that only hangs is left (operator-tool-windows.ts).
    this.deps.watchdog?.watch(win.webContents, 'Lower Thirds studio', { hangMs: null });
    win.webContents.on('render-process-gone', (_event, { reason }) => {
      if (this.win !== win || win.isDestroyed() || (reason === 'clean-exit' && !this.asked)) return;
      if (this.dirty && !this.mayClose) this.deps.lost?.(this.asked !== null);
      this.dirty = false;
      this.mayClose = false;
      this.deps.closed?.();
      if (this.asked) win.destroy();
    });
    // Out of sight in the Dock or the taskbar: Live's stills pause until it is back.
    win.on('minimize', () => {
      if (this.win === win) this.deps.minimized?.(true);
    });
    win.on('restore', () => {
      if (this.win === win) this.deps.minimized?.(false);
    });
    const query: Record<string, string> =
      what === null ? {} : 'id' in what ? { open: what.id } : { open: 'new' };
    void loadPage(win, 'lower-thirds', query);
  }

  /** True for the studio's own page. */
  isPage(contents: WebContents | null): boolean {
    return contents !== null && pageAlive(this.win) && contents.id === this.win.webContents.id;
  }

  /** Its window, when it is open and has the keyboard (the application menu's Undo and Redo go to it then). */
  focused(): BrowserWindow | null {
    return pageAlive(this.win) && this.win.isFocused() ? this.win : null;
  }

  /** Tell its page the lower thirds as they are now. */
  send(list: LowerThird[]): void {
    sendToPage(this.win, IPC.lowerThirds.changed, list);
  }

  /** Give its page Live's still (alpha.22). */
  sendLive(picture: StudioLiveMessage): void {
    sendToPage(this.win, IPC.lowerThirds.live, picture);
  }

  /** Its page says whether it has changes not saved. */
  setDirty(dirty: boolean): void {
    this.dirty = dirty;
    // Changed, or the question answered with the window kept open.
    if (dirty) this.quitQuestion.over();
  }

  /** Its page answered its question: close it now. */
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
        // It may be asking already, as the practice show or Simple Mode begins.
        if (!this.asked) sendToPage(win, IPC.lowerThirds.askClose, null);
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

  /**
   * Closed for the practice show or Simple Mode (review 10): at once with nothing unsaved; with changes not saved,
   * brought forward and its page asks first (Save changes, Throw them away, or keep it), and the answer waits for it.
   * 'none': it was not open. Asked again while it asks: the same answer.
   */
  closeFor(why: StudioCloseReason): Promise<StudioClosing> {
    const win = this.win;
    if (!win || win.isDestroyed()) return Promise.resolve('none');
    if (this.asked) return this.asked.answer;
    if (!this.dirty) {
      win.destroy();
      return Promise.resolve('closed');
    }
    let settle: (how: StudioClosing) => void = () => undefined;
    const answer = new Promise<StudioClosing>((resolve) => {
      settle = resolve;
    });
    const asked = {
      answer,
      settle: (how: StudioClosing) => {
        if (this.asked === asked) this.asked = null;
        settle(how);
      },
    };
    this.asked = asked;
    if (win.isMinimized()) win.restore();
    win.focus();
    sendToPage(win, IPC.lowerThirds.askClose, why);
    return answer;
  }

  /** Its page, asked for the practice show or Simple Mode, kept it open. */
  keptOpen(): void {
    this.quitQuestion.over();
    this.asked?.settle('kept');
  }

  /**
   * Closed at once, without asking (Simple Mode by the access, and quitting): whether one was open. A question it
   * was asking for the practice show or Simple Mode is answered 'none': this close says why itself (review 11, L1:
   * Simple Mode by the access while it asked for the operator's switch said "closed" twice).
   */
  close(): boolean {
    const win = this.win;
    if (!win || win.isDestroyed()) return false;
    this.asked?.settle('none');
    // Closed for something else: a quit that waited for its question does not go on by it.
    this.quitQuestion.over();
    win.destroy();
    return true;
  }
}

/**
 * Before Simple Mode (the operator window's switch or the menu's): the studio closes, its page asking first with
 * changes not saved (Simple Mode refuses saving them). Whether Simple Mode may go ahead; one line says why it closed
 * or why Pro Mode stays.
 */
export async function studioLetsSimpleMode(
  studio: Pick<LowerThirdsStudio, 'closeFor'>,
  notice: (text: string) => void,
): Promise<boolean> {
  const how = await studio.closeFor('simple');
  if (how === 'closed') notice(STUDIO_CLOSED_SIMPLE);
  if (how === 'kept') notice(STUDIO_KEPT_SIMPLE);
  return how !== 'kept';
}

const openSchema = z.union([
  z.null(),
  z.object({ id: idSchema }).strict(),
  z.object({ make: z.literal(true) }).strict(),
]);

/**
 * The studio's own channels: open it (the operator window), and show or hide a lower third as the library has it
 * (the operator window or the studio; Simple Mode refuses them: main/modes/simple-mode.ts).
 */
export function handleStudio(o: {
  studio: LowerThirdsStudio;
  fromOperator: (e: IpcMainInvokeEvent) => boolean;
  get: (id: string) => LowerThird | null;
  engine: { readonly current: EngineState; dispatch(command: EngineCommand): CommandResult };
  /** Live behind its preview (alpha.22, studio-live.ts): its stills only while its page asks. */
  live: { watch(on: boolean): void };
  log: (line: string) => void;
}): void {
  const notHere = {
    ok: false as const,
    message: 'Only the operator window and the Lower Thirds studio can do that.',
  };
  const mayShow = (e: IpcMainInvokeEvent) => o.fromOperator(e) || o.studio.isPage(e.sender);
  handle(IPC.lowerThirds.studio, (e, raw) => {
    if (!o.fromOperator(e)) return notHere;
    const what = openSchema.safeParse(raw ?? null);
    if (!what.success) return { ok: false as const, message: 'That lower third cannot be opened.' };
    o.studio.open(what.data);
    return { ok: true as const };
  });
  // The practice show begins (rc4 review 9): the studio's Show and Hide work the hall's screens and it never hears of
  // the practice show, so the operator window has it closed; with changes not saved, its page asks first (review 10).
  handle(IPC.lowerThirds.closeStudio, (e, raw) => {
    if (!o.fromOperator(e)) return 'none' as const;
    return o.studio.closeFor(raw === 'simple' ? 'simple' : 'practice');
  });
  handle(IPC.lowerThirds.show, (e, raw) => {
    if (!mayShow(e)) return notHere;
    const id = idSchema.safeParse(raw);
    const lowerThird = id.success ? o.get(id.data) : null;
    if (!lowerThird) return { ok: false as const, message: 'That lower third no longer exists.' };
    const done = o.engine.dispatch({ type: 'showLowerThird', lowerThird });
    if (!done.ok) return { ok: false as const, message: done.message };
    o.log('Lower thirds: one shown from the studio or the panel');
    return { ok: true as const };
  });
  // The studio's own: whether it has changes not saved, and close once its question is answered.
  handle(IPC.lowerThirds.dirty, (e, raw) => {
    if (o.studio.isPage(e.sender)) o.studio.setDirty(raw === true);
    return null;
  });
  handle(IPC.lowerThirds.close, (e) => {
    if (o.studio.isPage(e.sender)) o.studio.closeAsked();
    return null;
  });
  handle(IPC.lowerThirds.keepOpen, (e) => {
    if (o.studio.isPage(e.sender)) o.studio.keptOpen();
    return null;
  });
  // Live behind the preview: only the studio's own page asks (it changes nothing on the screens).
  handle(IPC.lowerThirds.watchLive, (e, raw) => {
    if (o.studio.isPage(e.sender)) o.live.watch(raw === true);
    return null;
  });
  handle(IPC.lowerThirds.hide, (e) => {
    if (!mayShow(e)) return notHere;
    if (o.engine.current.layers.lowerThird) {
      const done = o.engine.dispatch({ type: 'hideLowerThird' });
      if (!done.ok) return { ok: false as const, message: done.message };
    }
    return { ok: true as const };
  });
}
