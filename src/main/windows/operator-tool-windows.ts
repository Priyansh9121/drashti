import { BrowserWindow, type Rectangle, type WebContents } from 'electron';
import { IPC, type EventChannel, type EventContract } from '../../shared/bridge/ipc';
import { windowIcon } from './app-icon';
import { loadPage } from './renderer';
import { pageAlive, sendToPage, stillOpen } from './send';
import { secureWebPreferences } from './web-preferences';
import { ownWindowKey } from '../access/access-list-window';
import type { RendererWatchdog } from '../app/selftest/watchdog';
import { toolCommandAllowed, type ToolWindowKind, toolWindowPage } from '../../shared/controls/tool-windows';

/**
 * Each window's size (Picture in Picture's, alpha.28 P8: about the mockup's 600 × 640; Messages' and Timers', alpha.28
 * P11: the small window to write one message or timer in).
 */
const LOOKS: Readonly<Record<ToolWindowKind, { width: number; height: number; min: [number, number] }>> = {
  messages: { width: 600, height: 700, min: [400, 360] },
  timers: { width: 440, height: 400, min: [400, 360] },
  pip: { width: 600, height: 640, min: [480, 520] },
};

/** Each window's title: Picture in Picture's own, or what Messages' and Timers' small window writes. */
function windowTitle(kind: ToolWindowKind, edit: string | null): string {
  if (kind === 'pip') return 'Drashti Picture in Picture';
  return `${edit === null ? 'New' : 'Edit'} ${kind === 'messages' ? 'message' : 'timer'}`;
}

/** Each window as the watchdog names it, in the log and in diagnostics. */
const WATCHED_AS: Readonly<Record<ToolWindowKind, string>> = {
  messages: 'Messages window',
  timers: 'Timers window',
  pip: 'Picture in Picture window',
};

/**
 * One independent control window per tool; closing it never stops its messages, timers or the box on the screens.
 * Since alpha.28 (P11) Messages and Timers are on the side, as Lower Thirds is, and their window is a small one to
 * write a message or make a timer in: a new one (edit null), or the one being edited (its id). Picture in Picture's
 * (alpha.28 P8) loads a page of its own (toolWindowPage), the others the Tools page.
 */
export class OperatorToolWindows {
  private readonly windows = new Map<ToolWindowKind, BrowserWindow>();
  /** What each open window is writing: the id it edits, or null for a new one. */
  private readonly editing = new Map<ToolWindowKind, string | null>();
  constructor(
    private readonly deps: {
      workArea(): Rectangle;
      background(): string;
      track(win: BrowserWindow): void;
      /** Loads one whose process died again, as every window of Drashti's (alpha.31). */
      watchdog: Pick<RendererWatchdog, 'watch'>;
      /**
       * The kind last put in Picture in Picture's box while Drashti runs (main/pip/pip-places.ts lastKind): its window
       * opens on it, told in its page's address, as Messages and Timers are told which.
       */
      pipLast?: () => 'input' | 'media' | 'slides' | null;
    },
  ) {}

  /**
   * Open, or bring forward; another one while it is open waits for it, so nothing written there is lost. `byKeyboard`:
   * Picture in Picture's page is told so, and puts the keyboard on the chosen kind (alpha.31).
   */
  open(
    kind: ToolWindowKind,
    edit: string | null = null,
    byKeyboard = false,
  ): { ok: true } | { ok: false; message: string } {
    const existing = this.windows.get(kind);
    if (stillOpen(existing)) {
      // Told first, so that no key there is the show's before the page knows.
      if (byKeyboard) sendToPage(existing, IPC.tools.byKeyboard, null);
      if (existing.isMinimized()) existing.restore();
      existing.show();
      existing.focus();
      if (this.editing.get(kind) === edit) return { ok: true };
      return {
        ok: false,
        message: `Finish the ${kind === 'messages' ? 'message' : 'timer'} open in its window first: save it or cancel it.`,
      };
    }
    const area = this.deps.workArea();
    const look = LOOKS[kind];
    const width = Math.min(look.width, area.width);
    const height = Math.min(look.height, area.height);
    const win = new BrowserWindow({
      x: area.x + Math.round((area.width - width) / 2),
      y: area.y + Math.round((area.height - height) / 2),
      width,
      height,
      minWidth: Math.min(look.min[0], width),
      minHeight: Math.min(look.min[1], height),
      show: false,
      title: windowTitle(kind, edit),
      backgroundColor: this.deps.background(),
      fullscreenable: false,
      autoHideMenuBar: true,
      ...windowIcon(),
      webPreferences: secureWebPreferences(),
    });
    this.windows.set(kind, win);
    this.editing.set(kind, edit);
    this.deps.track(win);
    // One that only hangs is left: ending it has Main write its crash file, and every slide change would wait for that.
    this.deps.watchdog.watch(win.webContents, WATCHED_AS[kind], { hangMs: null });
    win.once('ready-to-show', () => win.show());
    win.on('closed', () => {
      if (this.windows.get(kind) === win) this.windows.delete(kind);
    });
    let altWithKey = false;
    win.webContents.on('before-input-event', (event, input) => {
      // Alt let go after another key came with it (Alt+↓ on a list) opens no menu bar on Windows, as in the operator
      // window (help-store.ts); Alt alone still does.
      if (input.type === 'keyDown') altWithKey = input.alt && input.key !== 'Alt';
      else if (altWithKey && input.key === 'Alt') event.preventDefault();
      const key = ownWindowKey(input, process.platform);
      if (key === null) return;
      event.preventDefault();
      if (key === 'close') win.close();
      else if (key === 'undo') win.webContents.undo();
      else if (key === 'redo') win.webContents.redo();
    });
    const page = toolWindowPage(kind);
    // Picture in Picture's page is its own, told only the kind last put in, if any (it opens on it), and whether the
    // keyboard asked for it. Messages and Timers share the Tools page, told which and, editing one, which.
    const last = kind === 'pip' ? (this.deps.pipLast?.() ?? null) : null;
    if (page === 'tools') void loadPage(win, page, edit === null ? { tool: kind } : { tool: kind, edit });
    else if (last !== null || byKeyboard)
      void loadPage(win, page, { ...(last !== null && { last }), ...(byKeyboard && { by: 'keyboard' }) });
    else void loadPage(win, page);
    return { ok: true };
  }

  isPage(sender: WebContents | null, kind?: ToolWindowKind): boolean {
    return (
      sender !== null &&
      [...this.windows].some(
        ([id, win]) => (kind === undefined || kind === id) && pageAlive(win) && win.webContents === sender,
      )
    );
  }

  allows(sender: WebContents, command: unknown): boolean {
    return [...this.windows].some(
      ([kind, win]) => pageAlive(win) && win.webContents === sender && toolCommandAllowed(kind, command),
    );
  }

  send<C extends EventChannel>(channel: C, payload: EventContract[C]): void {
    for (const win of this.windows.values()) sendToPage(win, channel, payload);
  }

  /** To one kind's window alone (the cameras' list to Picture in Picture's, which no other tool window reads). */
  sendTo<C extends EventChannel>(kind: ToolWindowKind, channel: C, payload: EventContract[C]): void {
    sendToPage(this.windows.get(kind), channel, payload);
  }

  /** Every tool window, or one kind's alone (Picture in Picture's, as Simple Mode comes without it). */
  close(only?: ToolWindowKind): void {
    for (const [kind, win] of this.windows) {
      if (only !== undefined && only !== kind) continue;
      if (!win.isDestroyed()) win.destroy();
      this.windows.delete(kind);
    }
  }
}
